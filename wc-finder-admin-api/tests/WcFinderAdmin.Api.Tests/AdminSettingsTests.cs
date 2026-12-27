using Microsoft.Extensions.Configuration;
using WcFinderAdmin.Api.Configuration;

namespace WcFinderAdmin.Api.Tests;

public class AdminSettingsTests
{
    private static IConfiguration Config(params (string Key, string Value)[] pairs)
    {
        var dict = pairs.ToDictionary(p => p.Key, p => (string?)p.Value);
        return new ConfigurationBuilder().AddInMemoryCollection(dict).Build();
    }

    [Fact]
    public void Load_ProductionWithoutJwtSecret_FailsFast()
    {
        var ex = Assert.Throws<InvalidOperationException>(() =>
            AdminSettings.Load(Config(), "Production"));
        Assert.Contains("ADMIN_JWT_SECRET", ex.Message);
    }

    [Fact]
    public void Load_ProductionWithDevDefaultSecret_FailsFast()
    {
        var cfg = Config(("ADMIN_JWT_SECRET", "dev-only-admin-jwt-secret-change-me-32chars"));
        var ex = Assert.Throws<InvalidOperationException>(() =>
            AdminSettings.Load(cfg, "Production"));
        Assert.Contains("ADMIN_JWT_SECRET", ex.Message);
    }

    [Fact]
    public void Load_DevelopmentUsesDefaultSecretWithMinimumLength()
    {
        var settings = AdminSettings.Load(Config(), "Development");
        Assert.True(settings.JwtSecret.Length >= 32);
        Assert.False(settings.IsProduction);
    }

    [Fact]
    public void Load_ProductionAcceptsStrongSecret()
    {
        var cfg = Config(("ADMIN_JWT_SECRET", "a-very-strong-secret-with-more-than-32-chars"));
        var settings = AdminSettings.Load(cfg, "Production");
        Assert.True(settings.IsProduction);
        Assert.Equal("a-very-strong-secret-with-more-than-32-chars", settings.JwtSecret);
    }

    [Fact]
    public void Load_RejectsPartialBootstrapConfig()
    {
        var cfg = Config(("ADMIN_BOOTSTRAP_EMAIL", "admin@example.com"));
        var ex = Assert.Throws<InvalidOperationException>(() => AdminSettings.Load(cfg, "Development"));
        Assert.Contains("ADMIN_BOOTSTRAP", ex.Message);
    }

    [Fact]
    public void Load_RejectsShortBootstrapPassword()
    {
        var cfg = Config(
            ("ADMIN_BOOTSTRAP_EMAIL", "admin@example.com"),
            ("ADMIN_BOOTSTRAP_PASSWORD", "short"));
        var ex = Assert.Throws<InvalidOperationException>(() => AdminSettings.Load(cfg, "Development"));
        Assert.Contains("12", ex.Message);
    }

    [Fact]
    public void Load_EmptyOptionalValuesBecomeNullAndDefaultsApply()
    {
        var cfg = Config(
            ("REDIS_URL", ""),
            ("ELASTICSEARCH_URL", ""),
            ("AWS_ENDPOINT_URL_S3", ""),
            ("ADMIN_CORS_ORIGINS", "http://localhost:3000, http://localhost:3001/"));
        var settings = AdminSettings.Load(cfg, "Development");

        Assert.Null(settings.RedisUrl);
        Assert.Null(settings.ElasticsearchUrl);
        Assert.Null(settings.S3Endpoint);
        Assert.Equal(2, settings.CorsOrigins.Length);
        Assert.Equal("http://localhost:3000", settings.CorsOrigins[0]);
        Assert.Equal("http://localhost:3001", settings.CorsOrigins[1]);
        Assert.Equal("postgresql+psycopg2://wc:wc@localhost:5433/wcfinder", settings.DatabaseUrl);
    }

    [Fact]
    public void Load_S3AliasesPreferAwsEndpoint()
    {
        var cfg = Config(
            ("AWS_ENDPOINT_URL_S3", "http://localhost:9000"),
            ("S3_ENDPOINT", "http://ignored:9000"),
            ("AWS_ACCESS_KEY_ID", "minio"),
            ("AWS_SECRET_ACCESS_KEY", "minio12345"),
            ("AWS_REGION", "us-east-1"),
            ("S3_BUCKET", "wc-finder"));
        var settings = AdminSettings.Load(cfg, "Development");
        Assert.Equal("http://localhost:9000", settings.S3Endpoint);
        Assert.Equal("minio", settings.S3AccessKey);
        Assert.Equal("minio12345", settings.S3SecretKey);
        Assert.Equal("us-east-1", settings.S3Region);
        Assert.Equal("wc-finder", settings.S3Bucket);
    }
}
