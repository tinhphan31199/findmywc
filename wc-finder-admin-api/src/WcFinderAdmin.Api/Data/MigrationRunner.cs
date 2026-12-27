using System.Reflection;
using Dapper;
using Npgsql;

namespace WcFinderAdmin.Api.Data;

public sealed class MigrationRunner
{
    private readonly Database _database;
    private readonly ILogger<MigrationRunner> _logger;

    public MigrationRunner(Database database, ILogger<MigrationRunner> logger)
    {
        _database = database;
        _logger = logger;
    }

    public async Task MigrateAsync(CancellationToken cancellationToken = default)
    {
        await using var connection = await _database.OpenAsync(cancellationToken);
        await using var tx = await connection.BeginTransactionAsync(cancellationToken);

        await connection.ExecuteAsync(new CommandDefinition(
            "SELECT pg_advisory_xact_lock(hashtext('wc_finder_admin_migrations'))",
            transaction: tx,
            cancellationToken: cancellationToken));

        await connection.ExecuteAsync(new CommandDefinition(
            """
            CREATE TABLE IF NOT EXISTS admin_schema_migrations (
                version varchar(100) PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
            """,
            transaction: tx,
            cancellationToken: cancellationToken));

        var applied = (await connection.QueryAsync<string>(new CommandDefinition(
            "SELECT version FROM admin_schema_migrations",
            transaction: tx,
            cancellationToken: cancellationToken))).ToHashSet(StringComparer.Ordinal);

        foreach (var (version, sql) in LoadMigrations())
        {
            if (applied.Contains(version))
            {
                continue;
            }
            _logger.LogInformation("Applying admin migration {Version}", version);
            await connection.ExecuteAsync(new CommandDefinition(sql, transaction: tx, cancellationToken: cancellationToken));
            await connection.ExecuteAsync(new CommandDefinition(
                "INSERT INTO admin_schema_migrations (version) VALUES (@Version)",
                new { Version = version },
                tx,
                cancellationToken: cancellationToken));
        }

        await tx.CommitAsync(cancellationToken);
    }

    public static IReadOnlyList<(string Version, string Sql)> LoadMigrations()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resources = assembly.GetManifestResourceNames()
            .Where(name => name.Contains(".Data.Migrations.", StringComparison.Ordinal)
                && name.EndsWith(".sql", StringComparison.Ordinal))
            .OrderBy(name => name, StringComparer.Ordinal)
            .ToList();

        var result = new List<(string, string)>();
        foreach (var resource in resources)
        {
            var marker = resource.LastIndexOf(".Data.Migrations.", StringComparison.Ordinal);
            var file = resource[(marker + ".Data.Migrations.".Length)..];
            if (!file.EndsWith(".sql", StringComparison.Ordinal))
            {
                continue;
            }
            using var stream = assembly.GetManifestResourceStream(resource)
                ?? throw new InvalidOperationException($"Không đọc được migration {resource}");
            using var reader = new StreamReader(stream);
            result.Add((file[..^4], reader.ReadToEnd()));
        }
        return result;
    }
}
