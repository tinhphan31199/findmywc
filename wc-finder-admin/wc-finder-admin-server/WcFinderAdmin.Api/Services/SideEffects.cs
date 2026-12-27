namespace WcFinderAdmin.Api.Services;

public sealed class SideEffects
{
    private readonly IRedisInvalidator _redis;
    private readonly IOpenSearchClient _openSearch;
    private readonly IS3Storage _s3;
    private readonly ILogger<SideEffects> _logger;

    public SideEffects(
        IRedisInvalidator redis,
        IOpenSearchClient openSearch,
        IS3Storage s3,
        ILogger<SideEffects> logger)
    {
        _redis = redis;
        _openSearch = openSearch;
        _s3 = s3;
        _logger = logger;
    }

    public void ToiletChanged(Guid toiletId)
    {
        FireAndForget(async () =>
        {
            await TryAsync("Redis nearby invalidation", () => _redis.BumpNearbyAsync(), toiletId);
            await TryAsync("OpenSearch reindex", () => _openSearch.ReindexToiletAsync(toiletId), toiletId);
        });
    }

    public void ToiletsChanged(IEnumerable<Guid> toiletIds)
    {
        var ids = toiletIds.Distinct().ToArray();
        if (ids.Length == 0)
        {
            return;
        }

        FireAndForget(async () =>
        {
            await TryAsync("Redis nearby invalidation", () => _redis.BumpNearbyAsync());
            await TryAsync("OpenSearch bulk reindex", () => _openSearch.ReindexToiletsAsync(ids));
        });
    }

    public void ToiletDeleted(Guid toiletId, IEnumerable<string> urls)
    {
        var keys = urls.Where(S3Storage.IsManagedKey).Distinct(StringComparer.Ordinal).ToArray();
        FireAndForget(async () =>
        {
            await TryAsync("Redis nearby invalidation", () => _redis.BumpNearbyAsync(), toiletId);
            await TryAsync("OpenSearch delete", () => _openSearch.DeleteDocAsync(toiletId), toiletId);
            if (keys.Length > 0)
            {
                await TryAsync("S3 delete", () => _s3.DeleteAsync(keys), toiletId);
            }
        });
    }

    public void ProvincesChanged()
    {
        FireAndForget(() => TryAsync("Redis province cache invalidation", () => _redis.InvalidateProvincesAsync()));
    }

    private void FireAndForget(Func<Task> action)
    {
        _ = Task.Run(async () =>
        {
            try
            {
                await action();
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Side effect failed (fail-soft): {Message}", ex.Message);
            }
        });
    }

    private async Task TryAsync(string name, Func<Task> action, Guid? toiletId = null)
    {
        try
        {
            await action();
        }
        catch (Exception ex)
        {
            if (toiletId.HasValue)
            {
                _logger.LogWarning(
                    "{SideEffect} failed for toilet {ToiletId} (fail-soft): {Message}",
                    name,
                    toiletId.Value,
                    ex.Message);
            }
            else
            {
                _logger.LogWarning("{SideEffect} failed (fail-soft): {Message}", name, ex.Message);
            }
        }
    }
}
