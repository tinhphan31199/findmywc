using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/auth");

        group.MapPost("/login", Login);
        group.MapPost("/refresh", Refresh);
        group.MapPost("/logout", Logout);
        group.MapGet("/me", Me).RequireAuthorization();
        group.MapPatch("/me", UpdateMe).RequireAuthorization();
        group.MapPost("/change-password", ChangePassword).RequireAuthorization();
    }

    private static async Task<IResult> Login(
        HttpContext http,
        LoginRequest request,
        Database database,
        JwtTokenService tokens,
        LoginRateLimiter rateLimiter,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var password = request.Password ?? string.Empty;
        var ip = http.ClientIp();
        var key = rateLimiter.BuildKey(ip, email);
        var nowOffset = timeProvider.GetUtcNow();

        if (rateLimiter.IsBlocked(key, nowOffset))
        {
            throw new ApiException(
                StatusCodes.Status429TooManyRequests,
                "Đăng nhập bị tạm khoá",
                "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ít phút.");
        }

        if (email.Length == 0 || password.Length == 0)
        {
            rateLimiter.RecordFailure(key, nowOffset);
            throw ApiException.Unauthorized("Email hoặc mật khẩu không đúng.");
        }

        await using var connection = await database.OpenAsync(ct);
        var row = await connection.QuerySingleOrDefaultAsync<AdminLoginRow>(new CommandDefinition(
            """
            SELECT id AS Id, email AS Email, name AS Name, role AS Role, is_active AS IsActive,
                   password_hash AS PasswordHash, created_at AS CreatedAt, last_login_at AS LastLoginAt
            FROM admin_users
            WHERE lower(email) = @Email
            """,
            new { Email = email },
            cancellationToken: ct));

        if (row is null || !row.IsActive || !AdminPasswordHasher.Verify(row.PasswordHash, password))
        {
            rateLimiter.RecordFailure(key, nowOffset);
            throw ApiException.Unauthorized("Email hoặc mật khẩu không đúng.");
        }

        rateLimiter.Reset(key);
        var nowUtc = nowOffset.UtcDateTime;
        var account = new AdminAccount(
            row.Id,
            row.Email,
            row.Name,
            row.Role,
            row.IsActive,
            row.CreatedAt,
            nowUtc);
        var refreshToken = RefreshTokens.Generate();

        await using var transaction = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE admin_users SET last_login_at = @Now WHERE id = @Id",
            new { Now = nowUtc, row.Id },
            transaction,
            cancellationToken: ct));
        await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO admin_refresh_tokens
                (id, admin_user_id, token_hash, expires_at, created_at, ip, user_agent)
            VALUES
                (@Id, @AdminUserId, @TokenHash, @ExpiresAt, @CreatedAt, @Ip, @UserAgent)
            """,
            new
            {
                Id = Guid.NewGuid(),
                AdminUserId = row.Id,
                TokenHash = RefreshTokens.Hash(refreshToken),
                ExpiresAt = RefreshTokens.Expiry(nowOffset).UtcDateTime,
                CreatedAt = nowUtc,
                Ip = ip,
                UserAgent = http.UserAgent(),
            },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(account),
            "auth.login",
            "admin",
            account.Id.ToString(),
            "Đăng nhập hệ thống",
            null,
            ip,
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var access = tokens.CreateAccessToken(account);
        return Results.Ok(new AuthTokenResponse(access.Token, refreshToken, access.ExpiresAt, AuthMappings.ToProfile(account)));
    }

    private static async Task<IResult> Refresh(
        HttpContext http,
        RefreshRequest request,
        Database database,
        JwtTokenService tokens,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var rawToken = (request.RefreshToken ?? string.Empty).Trim();
        if (rawToken.Length == 0)
        {
            throw ApiException.Unauthorized(
                "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
                "Phiên đăng nhập không hợp lệ");
        }

        var nowOffset = timeProvider.GetUtcNow();
        var nowUtc = nowOffset.UtcDateTime;
        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var adminUserId = await connection.QuerySingleOrDefaultAsync<Guid?>(new CommandDefinition(
            """
            UPDATE admin_refresh_tokens
            SET revoked_at = @Now
            WHERE token_hash = @TokenHash AND revoked_at IS NULL AND expires_at > @Now
            RETURNING admin_user_id
            """,
            new { Now = nowUtc, TokenHash = RefreshTokens.Hash(rawToken) },
            transaction,
            cancellationToken: ct));

        if (adminUserId is null)
        {
            await transaction.RollbackAsync(ct);
            throw ApiException.Unauthorized(
                "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
                "Phiên đăng nhập không hợp lệ");
        }

        var account = await AdminAccountSql.FindByIdAsync(connection, adminUserId.Value, transaction, forUpdate: true, ct);
        if (account is null || !account.IsActive)
        {
            await transaction.CommitAsync(ct);
            throw ApiException.Unauthorized(
                "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
                "Phiên đăng nhập không hợp lệ");
        }

        var newRefreshToken = RefreshTokens.Generate();
        await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO admin_refresh_tokens
                (id, admin_user_id, token_hash, expires_at, created_at, ip, user_agent)
            VALUES
                (@Id, @AdminUserId, @TokenHash, @ExpiresAt, @CreatedAt, @Ip, @UserAgent)
            """,
            new
            {
                Id = Guid.NewGuid(),
                AdminUserId = account.Id,
                TokenHash = RefreshTokens.Hash(newRefreshToken),
                ExpiresAt = RefreshTokens.Expiry(nowOffset).UtcDateTime,
                CreatedAt = nowUtc,
                Ip = http.ClientIp(),
                UserAgent = http.UserAgent(),
            },
            transaction,
            cancellationToken: ct));
        await transaction.CommitAsync(ct);

        var access = tokens.CreateAccessToken(account);
        return Results.Ok(new AuthTokenResponse(access.Token, newRefreshToken, access.ExpiresAt, AuthMappings.ToProfile(account)));
    }

    private static async Task<IResult> Logout(
        HttpContext http,
        LogoutRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var rawToken = (request.RefreshToken ?? string.Empty).Trim();
        if (rawToken.Length == 0)
        {
            return Results.NoContent();
        }

        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var adminUserId = await connection.QuerySingleOrDefaultAsync<Guid?>(new CommandDefinition(
            """
            UPDATE admin_refresh_tokens
            SET revoked_at = @Now
            WHERE token_hash = @TokenHash AND revoked_at IS NULL
            RETURNING admin_user_id
            """,
            new { Now = nowUtc, TokenHash = RefreshTokens.Hash(rawToken) },
            transaction,
            cancellationToken: ct));

        if (adminUserId is not null)
        {
            var email = await connection.ExecuteScalarAsync<string?>(new CommandDefinition(
                "SELECT email FROM admin_users WHERE id = @Id",
                new { Id = adminUserId.Value },
                transaction,
                cancellationToken: ct));
            await audit.WriteAsync(
                connection,
                transaction,
                new AuditActor(email is null ? null : adminUserId.Value, email),
                "auth.logout",
                "admin",
                adminUserId.Value.ToString(),
                "Đăng xuất khỏi hệ thống",
                null,
                http.ClientIp(),
                http.UserAgent(),
                ct);
        }

        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    private static IResult Me(HttpContext http)
    {
        var account = http.RequireAdmin();
        return Results.Ok(AuthMappings.ToProfile(account));
    }

    private static async Task<IResult> UpdateMe(
        HttpContext http,
        UpdateProfileRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var account = http.RequireAdmin();
        var name = EndpointHelpers.RequireText(request.Name, "Họ tên", 255);
        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE admin_users SET name = @Name, updated_at = @Now WHERE id = @Id",
            new { Name = name, Now = nowUtc, account.Id },
            transaction,
            cancellationToken: ct));
        var updated = await AdminAccountSql.FindByIdAsync(connection, account.Id, transaction, cancellationToken: ct)
            ?? throw ApiException.Unauthorized("Tài khoản admin không còn tồn tại.");
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(account),
            "auth.update_profile",
            "admin",
            account.Id.ToString(),
            "Cập nhật họ tên",
            new { before = new { name = account.Name }, after = new { name } },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(AuthMappings.ToProfile(updated));
    }

    private static async Task<IResult> ChangePassword(
        HttpContext http,
        ChangePasswordRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var account = http.RequireAdmin();
        var currentPassword = request.CurrentPassword ?? string.Empty;
        var newPassword = request.NewPassword ?? string.Empty;
        if (currentPassword.Length == 0)
        {
            throw ApiException.Unprocessable("Vui lòng nhập mật khẩu hiện tại.");
        }
        PasswordPolicy.RequireValid(newPassword);
        if (currentPassword == newPassword)
        {
            throw ApiException.Unprocessable("Mật khẩu mới phải khác mật khẩu hiện tại.");
        }

        var nowUtc = timeProvider.GetUtcNow().UtcDateTime;
        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);

        var passwordHash = await connection.QuerySingleOrDefaultAsync<string?>(new CommandDefinition(
            "SELECT password_hash FROM admin_users WHERE id = @Id FOR UPDATE",
            new { account.Id },
            transaction,
            cancellationToken: ct));
        if (passwordHash is null)
        {
            throw ApiException.Unauthorized("Tài khoản admin không còn tồn tại.");
        }
        if (!AdminPasswordHasher.Verify(passwordHash, currentPassword))
        {
            throw ApiException.Unprocessable("Mật khẩu hiện tại không đúng.", "Không thể đổi mật khẩu");
        }

        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE admin_users SET password_hash = @PasswordHash, updated_at = @Now WHERE id = @Id",
            new { PasswordHash = AdminPasswordHasher.Hash(newPassword), Now = nowUtc, account.Id },
            transaction,
            cancellationToken: ct));
        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE admin_refresh_tokens
            SET revoked_at = @Now
            WHERE admin_user_id = @AdminUserId AND revoked_at IS NULL
            """,
            new { Now = nowUtc, AdminUserId = account.Id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(account),
            "auth.change_password",
            "admin",
            account.Id.ToString(),
            "Đổi mật khẩu",
            null,
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(new { message = "Đã đổi mật khẩu. Vui lòng đăng nhập lại." });
    }

    private sealed class AdminLoginRow
    {
        public Guid Id { get; set; }
        public string Email { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Role { get; set; } = string.Empty;
        public bool IsActive { get; set; }
        public string PasswordHash { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? LastLoginAt { get; set; }
    }
}
