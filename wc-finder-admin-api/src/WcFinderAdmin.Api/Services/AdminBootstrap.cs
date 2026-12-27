using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Configuration;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Services;

public sealed class AdminBootstrap
{
    private readonly Database _database;
    private readonly AdminSettings _settings;
    private readonly AuditService _audit;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<AdminBootstrap> _logger;

    public AdminBootstrap(
        Database database,
        AdminSettings settings,
        AuditService audit,
        TimeProvider timeProvider,
        ILogger<AdminBootstrap> logger)
    {
        _database = database;
        _settings = settings;
        _audit = audit;
        _timeProvider = timeProvider;
        _logger = logger;
    }

    public async Task RunAsync(CancellationToken cancellationToken = default)
    {
        await using var connection = await _database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);

        await connection.ExecuteAsync(new CommandDefinition(
            "SELECT pg_advisory_xact_lock(hashtext('wc_finder_admin_bootstrap'))",
            transaction: transaction,
            cancellationToken: cancellationToken));

        var count = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM admin_users",
            transaction: transaction,
            cancellationToken: cancellationToken));

        if (count > 0)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        if (_settings.BootstrapEmail is null || _settings.BootstrapPassword is null)
        {
            await transaction.CommitAsync(cancellationToken);
            _logger.LogWarning(
                "Chưa có tài khoản admin. Hãy cấu hình ADMIN_BOOTSTRAP_EMAIL và ADMIN_BOOTSTRAP_PASSWORD để tạo SUPER_ADMIN đầu tiên.");
            return;
        }

        var id = Guid.NewGuid();
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO admin_users (id, email, name, password_hash, role, is_active, created_at, updated_at)
            VALUES (@Id, @Email, @Name, @PasswordHash, @Role, true, @Now, @Now)
            """,
            new
            {
                Id = id,
                Email = _settings.BootstrapEmail,
                Name = "Super Admin",
                PasswordHash = AdminPasswordHasher.Hash(_settings.BootstrapPassword),
                Role = Roles.SuperAdmin,
                Now = now,
            },
            transaction,
            cancellationToken: cancellationToken));

        await _audit.WriteAsync(
            connection,
            transaction,
            new AuditActor(null, _settings.BootstrapEmail),
            "admin.bootstrap",
            "admin",
            id.ToString(),
            "Khởi tạo tài khoản SUPER_ADMIN đầu tiên",
            new { email = _settings.BootstrapEmail, role = Roles.SuperAdmin },
            null,
            null,
            cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        _logger.LogInformation("Đã tạo tài khoản SUPER_ADMIN bootstrap {Email}", _settings.BootstrapEmail);
    }
}
