using Dapper;
using Npgsql;

namespace WcFinderAdmin.Api.Auth;

public static class AdminAccountSql
{
    public const string Columns =
        "id AS Id, email AS Email, name AS Name, role AS Role, is_active AS IsActive, created_at AS CreatedAt, last_login_at AS LastLoginAt";

    public static Task<AdminAccount?> FindByIdAsync(
        NpgsqlConnection connection,
        Guid id,
        NpgsqlTransaction? transaction = null,
        bool forUpdate = false,
        CancellationToken cancellationToken = default)
    {
        var sql = $"SELECT {Columns} FROM admin_users WHERE id = @Id"
            + (forUpdate ? " FOR UPDATE" : string.Empty);
        return connection.QuerySingleOrDefaultAsync<AdminAccount>(new CommandDefinition(
            sql,
            new { Id = id },
            transaction,
            cancellationToken: cancellationToken));
    }

    public static Task<AdminAccount?> FindByEmailLowerAsync(
        NpgsqlConnection connection,
        string normalizedEmail,
        NpgsqlTransaction? transaction = null,
        CancellationToken cancellationToken = default)
    {
        return connection.QuerySingleOrDefaultAsync<AdminAccount>(new CommandDefinition(
            $"SELECT {Columns} FROM admin_users WHERE lower(email) = @Email",
            new { Email = normalizedEmail },
            transaction,
            cancellationToken: cancellationToken));
    }
}
