using WcFinderAdmin.Api.Auth;

namespace WcFinderAdmin.Api.Tests;

public class LoginRateLimiterTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 27, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Blocks_after_five_failures_within_five_minutes()
    {
        var limiter = new LoginRateLimiter();
        var key = limiter.BuildKey("127.0.0.1", "Admin@Example.com");

        for (var i = 0; i < 4; i++)
        {
            Assert.False(limiter.IsBlocked(key, Now.AddSeconds(i)));
            limiter.RecordFailure(key, Now.AddSeconds(i));
        }

        Assert.False(limiter.IsBlocked(key, Now.AddSeconds(4)));
        limiter.RecordFailure(key, Now.AddSeconds(4));
        Assert.True(limiter.IsBlocked(key, Now.AddSeconds(5)));
    }

    [Fact]
    public void Block_expires_after_five_minutes_from_oldest_failure()
    {
        var limiter = new LoginRateLimiter();
        var key = "127.0.0.1:admin@example.com";
        for (var i = 0; i < 5; i++)
        {
            limiter.RecordFailure(key, Now);
        }

        Assert.True(limiter.IsBlocked(key, Now.AddMinutes(4).AddSeconds(59)));
        Assert.False(limiter.IsBlocked(key, Now.AddMinutes(5).AddSeconds(1)));
    }

    [Fact]
    public void Failure_windows_are_isolated_per_key()
    {
        var limiter = new LoginRateLimiter();
        var keyA = limiter.BuildKey("10.0.0.1", "a@example.com");
        var keyB = limiter.BuildKey("10.0.0.2", "a@example.com");
        var keyC = limiter.BuildKey("10.0.0.1", "b@example.com");

        for (var i = 0; i < 5; i++)
        {
            limiter.RecordFailure(keyA, Now);
        }

        Assert.True(limiter.IsBlocked(keyA, Now));
        Assert.False(limiter.IsBlocked(keyB, Now));
        Assert.False(limiter.IsBlocked(keyC, Now));
    }

    [Fact]
    public void Reset_clears_failures_and_build_key_normalizes_email()
    {
        var limiter = new LoginRateLimiter();
        var key = limiter.BuildKey("  127.0.0.1 ", " Admin@Example.COM ");
        Assert.Equal("127.0.0.1:admin@example.com", key);

        for (var i = 0; i < 5; i++)
        {
            limiter.RecordFailure(key, Now);
        }
        Assert.True(limiter.IsBlocked(key, Now));

        limiter.Reset(key);
        Assert.False(limiter.IsBlocked(key, Now));
    }
}
