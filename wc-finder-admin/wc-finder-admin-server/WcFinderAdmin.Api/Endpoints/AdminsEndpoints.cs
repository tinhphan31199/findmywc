using System.Net.Mail;
using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public sealed record CreateAdminRequest(string? Email, string? Name, string? Password, string? Role);

public sealed record UpdateAdminRequest(string? Name, string? Role, bool? IsActive);

public sealed record ResetAdminPasswordRequest(string? NewPassword);

public sealed class AdminListItemDto
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? LastLoginAt { get; set; }
}

public static class AdminsEndpoints
{
    public static void MapAdminsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/admins").RequireAuthorization(Permissions.AdminsManage);

        group.MapGet("", List);
        group.MapPost("", Create);
        group.MapPatch("/{id:guid}", Update);
        group.MapPost("/{id:guid}/reset-password", ResetPassword);
    }

    private static async Task<IResult> List(
        string? q,
        Database database,
        CancellationToken ct)
    {
        var query = EndpointHelpers.Optional(q);
        await using var connection = await database.OpenAsync(ct);
        var items = await connection.QueryAsync<AdminListItemDto>(new CommandDefinition(
            """
            SELECT id AS Id, email AS Email, name AS Name, role AS Role, is_active AS IsActive,
                   created_at AS CreatedAt, updated_at AS UpdatedAt, last_login_at AS LastLoginAt
            FROM admin_users
            WHERE (@Q IS NULL OR email ILIKE '%' || @Q || '%' OR name ILIKE '%' || @Q || '%')
            ORDER BY created_at ASC, email ASC
            """,
            new { Q = query },
            cancellationToken: ct));
        return Results.Ok(items.ToList());
    }

    private static async Task<IResult> Create(
        HttpContext http,
        CreateAdminRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var email = NormalizeEmail(request.Email);
        var name = EndpointHelpers.RequireText(request.Name, "Họ tên", 255);
        var password = PasswordPolicy.RequireValid(request.Password);
        var role = ValidateRole(request.Role);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var id = Guid.NewGuid();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var exists = await connection.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS(SELECT 1 FROM admin_users WHERE lower(email) = @Email)",
            new { Email = email },
            transaction,
            cancellationToken: ct));
        if (exists)
        {
            throw ApiException.Conflict("Email đã được sử dụng.");
        }

        await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO admin_users (id, email, name, password_hash, role, is_active, created_at, updated_at)
            VALUES (@Id, @Email, @Name, @PasswordHash, @Role, true, @Now, @Now)
            """,
            new
            {
                Id = id,
                Email = email,
                Name = name,
                PasswordHash = AdminPasswordHasher.Hash(password),
                Role = role,
                Now = now,
            },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "admin.create",
            "admin",
            id.ToString(),
            $"Tạo tài khoản admin {email}",
            new { email, name, role },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var created = new AdminListItemDto
        {
            Id = id,
            Email = email,
            Name = name,
            Role = role,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now,
            LastLoginAt = null,
        };
        return Results.Created($"/api/admin/admins/{id}", created);
    }

    private static async Task<IResult> Update(
        HttpContext http,
        Guid id,
        UpdateAdminRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(new CommandDefinition(
            "SELECT pg_advisory_xact_lock(hashtext('wc_finder_admin_super_guard'))",
            transaction: transaction,
            cancellationToken: ct));

        var target = await AdminAccountSql.FindByIdAsync(connection, id, transaction, forUpdate: true, ct)
            ?? throw ApiException.NotFound("Không tìm thấy tài khoản admin.");
        var newName = request.Name is null ? target.Name : EndpointHelpers.RequireText(request.Name, "Họ tên", 255);
        var newRole = request.Role is null ? target.Role : ValidateRole(request.Role);
        var newIsActive = request.IsActive ?? target.IsActive;

        if (target.Id == actor.Id)
        {
            if (!newIsActive)
            {
                throw ApiException.Conflict("Không thể tự vô hiệu hoá tài khoản của chính mình.");
            }
            if (newRole != target.Role)
            {
                throw ApiException.Conflict("Không thể tự thay đổi vai trò của chính mình.");
            }
        }

        if (target.Role == Roles.SuperAdmin && target.IsActive
            && (newRole != Roles.SuperAdmin || !newIsActive))
        {
            var otherActiveSupers = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
                """
                SELECT count(*)
                FROM admin_users
                WHERE role = @Role AND is_active = true AND id <> @Id
                """,
                new { Role = Roles.SuperAdmin, Id = target.Id },
                transaction,
                cancellationToken: ct));
            if (otherActiveSupers == 0)
            {
                throw ApiException.Conflict("Không thể vô hiệu hoá hoặc hạ quyền SUPER_ADMIN cuối cùng.");
            }
        }

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE admin_users
            SET name = @Name, role = @Role, is_active = @IsActive, updated_at = @Now
            WHERE id = @Id
            """,
            new { Name = newName, Role = newRole, IsActive = newIsActive, Now = now, Id = target.Id },
            transaction,
            cancellationToken: ct));
        if (!newIsActive)
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                UPDATE admin_refresh_tokens
                SET revoked_at = @Now
                WHERE admin_user_id = @AdminUserId AND revoked_at IS NULL
                """,
                new { Now = now, AdminUserId = target.Id },
                transaction,
                cancellationToken: ct));
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "admin.update",
            "admin",
            target.Id.ToString(),
            $"Cập nhật tài khoản admin {target.Email}",
            new
            {
                before = new { name = target.Name, role = target.Role, isActive = target.IsActive },
                after = new { name = newName, role = newRole, isActive = newIsActive },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(new AdminListItemDto
        {
            Id = target.Id,
            Email = target.Email,
            Name = newName,
            Role = newRole,
            IsActive = newIsActive,
            CreatedAt = target.CreatedAt,
            UpdatedAt = now,
            LastLoginAt = target.LastLoginAt,
        });
    }

    private static async Task<IResult> ResetPassword(
        HttpContext http,
        Guid id,
        ResetAdminPasswordRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var newPassword = PasswordPolicy.RequireValid(request.NewPassword);
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var target = await AdminAccountSql.FindByIdAsync(connection, id, transaction, forUpdate: true, ct)
            ?? throw ApiException.NotFound("Không tìm thấy tài khoản admin.");

        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE admin_users SET password_hash = @PasswordHash, updated_at = @Now WHERE id = @Id",
            new { PasswordHash = AdminPasswordHasher.Hash(newPassword), Now = now, target.Id },
            transaction,
            cancellationToken: ct));
        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE admin_refresh_tokens
            SET revoked_at = @Now
            WHERE admin_user_id = @AdminUserId AND revoked_at IS NULL
            """,
            new { Now = now, AdminUserId = target.Id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "admin.reset_password",
            "admin",
            target.Id.ToString(),
            $"Đặt lại mật khẩu cho {target.Email}",
            null,
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private static string NormalizeEmail(string? raw)
    {
        var email = (raw ?? string.Empty).Trim().ToLowerInvariant();
        if (email.Length == 0 || email.Length > 255)
        {
            throw ApiException.Unprocessable("Email không hợp lệ.");
        }
        if (!MailAddress.TryCreate(email, out var parsed)
            || !string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase))
        {
            throw ApiException.Unprocessable("Email không hợp lệ.");
        }
        return email;
    }

    private static string ValidateRole(string? raw)
    {
        var role = (raw ?? string.Empty).Trim().ToUpperInvariant();
        if (!Roles.IsValid(role))
        {
            throw ApiException.Unprocessable("Vai trò không hợp lệ.");
        }
        return role;
    }
}
