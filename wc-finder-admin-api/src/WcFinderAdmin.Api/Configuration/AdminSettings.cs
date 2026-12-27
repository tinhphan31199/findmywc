namespace WcFinderAdmin.Api.Configuration;

public sealed record AdminSettings
{
    public const string DevJwtSecret = "dev-only-admin-jwt-secret-change-me-32chars";
    public const string DefaultDatabaseUrl = "postgresql+psycopg2://wc:wc@localhost:5433/wcfinder";
    public const string DefaultRedisUrl = "redis://localhost:6380/0";
    public const int AccessTokenMinutes = 20;
    public const int RefreshTokenDays = 7;

    public required string Environment { get; init; }
    public required bool IsProduction { get; init; }
    public required string DatabaseUrl { get; init; }
    public string? RedisUrl { get; init; }
    public required string JwtSecret { get; init; }
    public string? BootstrapEmail { get; init; }
    public string? BootstrapPassword { get; init; }
    public required string[] CorsOrigins { get; init; }
    public required bool MigrateOnStart { get; init; }
    public string? ElasticsearchUrl { get; init; }
    public string? ElasticsearchUsername { get; init; }
    public string? ElasticsearchPassword { get; init; }
    public required bool ElasticsearchVerify { get; init; }
    public string? S3Endpoint { get; init; }
    public string? S3Bucket { get; init; }
    public string? S3AccessKey { get; init; }
    public string? S3SecretKey { get; init; }
    public string? S3Region { get; init; }

    public static AdminSettings Load(IConfiguration configuration, string environmentName)
    {
        var environment = FirstNonEmpty(configuration["ENVIRONMENT"], environmentName) ?? "development";
        var isProduction = environment.Equals("production", StringComparison.OrdinalIgnoreCase)
            || environment.Equals("prod", StringComparison.OrdinalIgnoreCase)
            || environmentName.Equals("Production", StringComparison.OrdinalIgnoreCase);

        var rawSecret = Trim(configuration["ADMIN_JWT_SECRET"]);
        if (rawSecret is not null && rawSecret.Length < 32)
        {
            throw new InvalidOperationException("ADMIN_JWT_SECRET phải có ít nhất 32 ký tự.");
        }
        if (isProduction && (rawSecret is null || rawSecret == DevJwtSecret))
        {
            throw new InvalidOperationException(
                "ADMIN_JWT_SECRET chưa được cấu hình an toàn cho production (cần >= 32 ký tự, không dùng mặc định dev).");
        }
        var jwtSecret = rawSecret ?? DevJwtSecret;

        var bootstrapEmail = Trim(configuration["ADMIN_BOOTSTRAP_EMAIL"]);
        var bootstrapPassword = Trim(configuration["ADMIN_BOOTSTRAP_PASSWORD"]);
        if ((bootstrapEmail is null) != (bootstrapPassword is null))
        {
            throw new InvalidOperationException(
                "Cần cấu hình đủ cả ADMIN_BOOTSTRAP_EMAIL và ADMIN_BOOTSTRAP_PASSWORD.");
        }
        if (bootstrapPassword is not null && bootstrapPassword.Length < 12)
        {
            throw new InvalidOperationException("ADMIN_BOOTSTRAP_PASSWORD phải có ít nhất 12 ký tự.");
        }
        if (bootstrapEmail is not null)
        {
            bootstrapEmail = bootstrapEmail.ToLowerInvariant();
        }

        var databaseUrl = FirstNonEmpty(configuration["DATABASE_URL"], DefaultDatabaseUrl)!;
        var redisUrl = ReadWithDefault(configuration, "REDIS_URL", DefaultRedisUrl);
        var migrate = ParseBool(configuration["ADMIN_DB_MIGRATE_ON_START"], true);
        var esVerify = ParseBool(configuration["ELASTICSEARCH_VERIFY"], true);
        var cors = (configuration["ADMIN_CORS_ORIGINS"] ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(o => o.TrimEnd('/'))
            .Where(o => o.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        var s3Endpoint = FirstNonEmpty(
            configuration["AWS_ENDPOINT_URL_S3"],
            configuration["AWS_ENDPOINT_URL"],
            configuration["S3_ENDPOINT"]);
        var s3Bucket = FirstNonEmpty(
            configuration["AWS_S3_BUCKET"],
            configuration["S3_BUCKET"])
            ?? (s3Endpoint is null ? null : "wc-finder");

        return new AdminSettings
        {
            Environment = environment,
            IsProduction = isProduction,
            DatabaseUrl = databaseUrl,
            RedisUrl = redisUrl,
            JwtSecret = jwtSecret,
            BootstrapEmail = bootstrapEmail,
            BootstrapPassword = bootstrapPassword,
            CorsOrigins = cors,
            MigrateOnStart = migrate,
            ElasticsearchUrl = Trim(configuration["ELASTICSEARCH_URL"]),
            ElasticsearchUsername = Trim(configuration["ELASTICSEARCH_USERNAME"]),
            ElasticsearchPassword = Trim(configuration["ELASTICSEARCH_PASSWORD"]),
            ElasticsearchVerify = esVerify,
            S3Endpoint = s3Endpoint,
            S3Bucket = s3Bucket,
            S3AccessKey = FirstNonEmpty(
                configuration["AWS_ACCESS_KEY_ID"],
                configuration["S3_ACCESS_KEY"]),
            S3SecretKey = FirstNonEmpty(
                configuration["AWS_SECRET_ACCESS_KEY"],
                configuration["S3_SECRET_KEY"]),
            S3Region = FirstNonEmpty(
                configuration["AWS_REGION"],
                configuration["AWS_DEFAULT_REGION"],
                configuration["S3_REGION"]),
        };
    }

    private static string? ReadWithDefault(IConfiguration configuration, string key, string defaultValue)
    {
        var value = configuration[key];
        if (value is null)
        {
            return defaultValue;
        }
        return Trim(value);
    }

    private static string? FirstNonEmpty(params string?[] values)
    {
        foreach (var value in values)
        {
            var trimmed = Trim(value);
            if (trimmed is not null)
            {
                return trimmed;
            }
        }
        return null;
    }

    private static string? Trim(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    private static bool ParseBool(string? value, bool fallback)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return fallback;
        }
        return value.Trim().ToLowerInvariant() switch
        {
            "true" or "1" or "yes" or "on" => true,
            "false" or "0" or "no" or "off" => false,
            _ => fallback,
        };
    }
}
