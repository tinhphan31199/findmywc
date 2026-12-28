using WcFinderAdmin.Api.Data;

namespace WcFinderAdmin.Api.Tests;

public class MigrationRunnerTests
{
    [Fact]
    public void LoadMigrations_finds_admin_tables_migration()
    {
        var migrations = MigrationRunner.LoadMigrations();

        var migration = Assert.Single(migrations, m => m.Version == "0001_admin_tables");
        Assert.Contains("CREATE TABLE IF NOT EXISTS admin_users", migration.Sql);
        Assert.Contains("CREATE TABLE IF NOT EXISTS admin_refresh_tokens", migration.Sql);
        Assert.Contains("CREATE TABLE IF NOT EXISTS admin_audit_logs", migration.Sql);
    }

    [Fact]
    public void LoadMigrations_finds_user_sessions_migration()
    {
        var migrations = MigrationRunner.LoadMigrations();

        var migration = Assert.Single(migrations, m => m.Version == "0002_user_sessions");
        Assert.Contains("CREATE TABLE IF NOT EXISTS user_sessions", migration.Sql);
        Assert.Contains("revoked_at", migration.Sql);
    }

    [Fact]
    public void LoadMigrations_finds_session_presence_migration()
    {
        var migrations = MigrationRunner.LoadMigrations();

        var migration = Assert.Single(migrations, m => m.Version == "0003_user_session_presence");
        Assert.Contains("ALTER TABLE user_sessions", migration.Sql);
        Assert.Contains("ADD COLUMN IF NOT EXISTS in_app", migration.Sql);
    }
}
