using Npgsql;

namespace WcFinderAdmin.Api.Data;

public static class DatabaseUrl
{
    private static readonly HashSet<string> AllowedSchemes = new(StringComparer.OrdinalIgnoreCase)
    {
        "postgres",
        "postgresql",
        "postgresql+psycopg2",
        "postgresql+asyncpg",
    };

    public static string Normalize(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            throw new FormatException("DATABASE_URL không được rỗng.");
        }
        var trimmed = raw.Trim();
        if (!trimmed.Contains("://", StringComparison.Ordinal))
        {
            return trimmed;
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            throw new FormatException("DATABASE_URL không hợp lệ.");
        }
        if (!AllowedSchemes.Contains(uri.Scheme))
        {
            throw new FormatException($"DATABASE_URL dùng scheme không hỗ trợ: {uri.Scheme}");
        }

        var database = Uri.UnescapeDataString(uri.AbsolutePath.Trim('/'));
        if (string.IsNullOrEmpty(uri.Host) || string.IsNullOrEmpty(database))
        {
            throw new FormatException("DATABASE_URL cần có host và tên database.");
        }

        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = database,
            Pooling = true,
            MaxPoolSize = 20,
            Timeout = 10,
            CommandTimeout = 60,
            ApplicationName = "wc-finder-admin-api",
        };

        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            var parts = uri.UserInfo.Split(':', 2);
            builder.Username = Uri.UnescapeDataString(parts[0]);
            if (parts.Length > 1)
            {
                builder.Password = Uri.UnescapeDataString(parts[1]);
            }
        }

        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(kv[0].Replace("+", " ")).ToLowerInvariant();
            var value = kv.Length > 1 ? Uri.UnescapeDataString(kv[1].Replace("+", " ")) : string.Empty;
            switch (key)
            {
                case "sslmode":
                    builder.SslMode = value.ToLowerInvariant() switch
                    {
                        "disable" => SslMode.Disable,
                        "allow" => SslMode.Allow,
                        "prefer" => SslMode.Prefer,
                        "require" => SslMode.Require,
                        "verify-ca" => SslMode.VerifyCA,
                        "verify-full" => SslMode.VerifyFull,
                        _ => throw new FormatException($"sslmode không hợp lệ: {value}"),
                    };
                    break;
                case "application_name" when value.Length > 0:
                    builder.ApplicationName = value;
                    break;
            }
        }

        return builder.ConnectionString;
    }
}
