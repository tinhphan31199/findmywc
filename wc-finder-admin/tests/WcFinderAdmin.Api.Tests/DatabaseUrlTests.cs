using Npgsql;
using WcFinderAdmin.Api.Data;

namespace WcFinderAdmin.Api.Tests;

public class DatabaseUrlTests
{
    [Fact]
    public void Normalize_Psycopg2Url_BuildsNpgsqlConnectionString()
    {
        var result = DatabaseUrl.Normalize("postgresql+psycopg2://wc:wc@localhost:5433/wcfinder");
        var builder = new NpgsqlConnectionStringBuilder(result);

        Assert.Equal("localhost", builder.Host);
        Assert.Equal(5433, builder.Port);
        Assert.Equal("wc", builder.Username);
        Assert.Equal("wc", builder.Password);
        Assert.Equal("wcfinder", builder.Database);
    }

    [Fact]
    public void Normalize_DecodesCredentialsAndAppliesSslMode()
    {
        var result = DatabaseUrl.Normalize(
            "postgresql+psycopg2://user%40x:p%40ss%3A1@db.example.com:6543/app?sslmode=require");
        var builder = new NpgsqlConnectionStringBuilder(result);

        Assert.Equal("user@x", builder.Username);
        Assert.Equal("p@ss:1", builder.Password);
        Assert.Equal("db.example.com", builder.Host);
        Assert.Equal(6543, builder.Port);
        Assert.Equal("app", builder.Database);
        Assert.Equal(SslMode.Require, builder.SslMode);
    }

    [Theory]
    [InlineData("postgres://u:p@h:5432/d")]
    [InlineData("postgresql://u:p@h:5432/d")]
    [InlineData("postgresql+asyncpg://u:p@h:5432/d")]
    public void Normalize_AcceptsPostgresSchemes(string raw)
    {
        var builder = new NpgsqlConnectionStringBuilder(DatabaseUrl.Normalize(raw));
        Assert.Equal("h", builder.Host);
        Assert.Equal(5432, builder.Port);
        Assert.Equal("u", builder.Username);
        Assert.Equal("p", builder.Password);
        Assert.Equal("d", builder.Database);
    }

    [Fact]
    public void Normalize_KeepsKeyValueConnectionString()
    {
        var raw = "Host=localhost;Port=5433;Username=wc;Password=wc;Database=wcfinder";
        var builder = new NpgsqlConnectionStringBuilder(DatabaseUrl.Normalize(raw));
        Assert.Equal("localhost", builder.Host);
        Assert.Equal("wcfinder", builder.Database);
    }

    [Fact]
    public void Normalize_RejectsUnknownScheme()
    {
        Assert.Throws<FormatException>(() => DatabaseUrl.Normalize("mysql://u:p@h/d"));
    }
}
