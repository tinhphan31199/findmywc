using System.Globalization;
using StackExchange.Redis;
using WcFinderAdmin.Api.Configuration;

namespace WcFinderAdmin.Api.Services;

public interface IRedisInvalidator
{
    Task BumpNearbyAsync(CancellationToken cancellationToken = default);
    Task InvalidateProvincesAsync(CancellationToken cancellationToken = default);
}

public sealed class RedisInvalidator : IRedisInvalidator, IDisposable
{
    private const string NearbyVersionKey = "nearby:ver";
    private const int CacheCooldownSeconds = 15;
    private const int ScanBatchSize = 500;

    private static readonly string[] ProvinceCachePatterns = ["provinces:*", "wards:*"];

    private readonly string? _url;
    private readonly ILogger<RedisInvalidator> _logger;
    private readonly TimeProvider _timeProvider;
    private readonly SemaphoreSlim _connectLock = new(1, 1);
    private IConnectionMultiplexer? _multiplexer;
    private long _downUntilTicks;

    public RedisInvalidator(AdminSettings settings, ILogger<RedisInvalidator> logger, TimeProvider timeProvider)
    {
        _url = settings.RedisUrl;
        _logger = logger;
        _timeProvider = timeProvider;
    }

    public async Task BumpNearbyAsync(CancellationToken cancellationToken = default)
    {
        var db = await GetDatabaseAsync(cancellationToken);
        if (db is null)
        {
            return;
        }

        try
        {
            await db.StringIncrementAsync(NearbyVersionKey);
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("Redis nearby invalidation failed (fail-soft): {Message}", ex.Message);
        }
    }

    public async Task InvalidateProvincesAsync(CancellationToken cancellationToken = default)
    {
        var db = await GetDatabaseAsync(cancellationToken);
        if (db is null)
        {
            return;
        }

        try
        {
            var multiplexer = db.Multiplexer;
            foreach (var endpoint in multiplexer.GetEndPoints())
            {
                var server = multiplexer.GetServer(endpoint);
                if (!server.IsConnected || server.IsReplica)
                {
                    continue;
                }

                foreach (var pattern in ProvinceCachePatterns)
                {
                    var batch = new List<RedisKey>(ScanBatchSize);
                    foreach (var key in server.Keys(database: db.Database, pattern: pattern, pageSize: ScanBatchSize))
                    {
                        batch.Add(key);
                        if (batch.Count >= ScanBatchSize)
                        {
                            await db.KeyDeleteAsync(batch.ToArray());
                            batch.Clear();
                        }
                    }

                    if (batch.Count > 0)
                    {
                        await db.KeyDeleteAsync(batch.ToArray());
                    }
                }
            }
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("Redis province cache invalidation failed (fail-soft): {Message}", ex.Message);
        }
    }

    public void Dispose()
    {
        Interlocked.Exchange(ref _multiplexer, null)?.Dispose();
        _connectLock.Dispose();
    }

    private async Task<IDatabase?> GetDatabaseAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_url) || IsDown())
        {
            return null;
        }

        var current = _multiplexer;
        if (current is { IsConnected: true })
        {
            return current.GetDatabase();
        }

        await _connectLock.WaitAsync(cancellationToken);
        try
        {
            if (IsDown())
            {
                return null;
            }

            if (_multiplexer is { IsConnected: true })
            {
                return _multiplexer.GetDatabase();
            }

            if (_multiplexer is not null)
            {
                _multiplexer.Dispose();
                _multiplexer = null;
            }

            var options = ParseOptions(_url);
            var created = await ConnectionMultiplexer.ConnectAsync(options);
            if (!created.IsConnected)
            {
                created.Dispose();
                MarkDown();
                _logger.LogWarning(
                    "Redis unavailable; skipping cache invalidation for {Seconds}s (fail-soft).",
                    CacheCooldownSeconds);
                return null;
            }

            _multiplexer = created;
            return created.GetDatabase();
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("Redis connection failed (fail-soft): {Message}", ex.Message);
            return null;
        }
        finally
        {
            _connectLock.Release();
        }
    }

    private static ConfigurationOptions ParseOptions(string raw)
    {
        var trimmed = raw.Trim();
        ConfigurationOptions options;
        if (trimmed.StartsWith("redis://", StringComparison.OrdinalIgnoreCase)
            || trimmed.StartsWith("rediss://", StringComparison.OrdinalIgnoreCase))
        {
            var uri = new Uri(trimmed);
            var secure = uri.Scheme.Equals("rediss", StringComparison.OrdinalIgnoreCase);
            options = new ConfigurationOptions
            {
                AbortOnConnectFail = false,
                ConnectTimeout = 500,
                SyncTimeout = 500,
                AsyncTimeout = 500,
                ConnectRetry = 0,
                Ssl = secure,
            };
            options.EndPoints.Add(uri.Host, uri.IsDefaultPort ? (secure ? 6380 : 6379) : uri.Port);

            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var parts = uri.UserInfo.Split(':', 2);
                if (parts.Length == 2)
                {
                    if (parts[0].Length > 0)
                    {
                        options.User = Uri.UnescapeDataString(parts[0]);
                    }
                    options.Password = Uri.UnescapeDataString(parts[1]);
                }
                else if (parts[0].Length > 0)
                {
                    options.Password = Uri.UnescapeDataString(parts[0]);
                }
            }

            if (int.TryParse(uri.AbsolutePath.Trim('/'), NumberStyles.Integer, CultureInfo.InvariantCulture, out var database)
                && database >= 0)
            {
                options.DefaultDatabase = database;
            }

            if (uri.Query.Contains("ssl=true", StringComparison.OrdinalIgnoreCase))
            {
                options.Ssl = true;
            }
        }
        else
        {
            options = ConfigurationOptions.Parse(trimmed);
            options.AbortOnConnectFail = false;
            options.ConnectTimeout = 500;
            options.SyncTimeout = 500;
            options.AsyncTimeout = 500;
            options.ConnectRetry = 0;
        }

        return options;
    }

    private void MarkDown()
    {
        Interlocked.Exchange(
            ref _downUntilTicks,
            _timeProvider.GetUtcNow().AddSeconds(CacheCooldownSeconds).UtcTicks);
    }

    private bool IsDown()
    {
        return _timeProvider.GetUtcNow().UtcTicks < Interlocked.Read(ref _downUntilTicks);
    }
}
