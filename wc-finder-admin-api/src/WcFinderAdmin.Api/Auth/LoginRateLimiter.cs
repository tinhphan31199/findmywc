using System.Collections.Concurrent;

namespace WcFinderAdmin.Api.Auth;

public sealed class LoginRateLimiter
{
    private const int MaxFailures = 5;
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(5);

    private readonly ConcurrentDictionary<string, Queue<DateTimeOffset>> _failures = new(StringComparer.Ordinal);

    public string BuildKey(string? ip, string? email)
    {
        return $"{Normalize(ip)}:{Normalize(email)}";
    }

    public bool IsBlocked(string key, DateTimeOffset now)
    {
        if (!_failures.TryGetValue(key, out var failures))
        {
            return false;
        }
        lock (failures)
        {
            Prune(failures, now);
            return failures.Count >= MaxFailures;
        }
    }

    public void RecordFailure(string key, DateTimeOffset now)
    {
        var failures = _failures.GetOrAdd(key, _ => new Queue<DateTimeOffset>());
        lock (failures)
        {
            Prune(failures, now);
            failures.Enqueue(now);
        }
    }

    public void Reset(string key)
    {
        _failures.TryRemove(key, out _);
    }

    private static void Prune(Queue<DateTimeOffset> failures, DateTimeOffset now)
    {
        while (failures.Count > 0 && now - failures.Peek() >= Window)
        {
            failures.Dequeue();
        }
    }

    private static string Normalize(string? value)
    {
        return (value ?? string.Empty).Trim().ToLowerInvariant();
    }
}
