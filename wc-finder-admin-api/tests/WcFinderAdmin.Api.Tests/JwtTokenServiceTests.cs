using Microsoft.Extensions.Configuration;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Configuration;

namespace WcFinderAdmin.Api.Tests;

public class JwtTokenServiceTests
{
    private const string Secret = "unit-test-jwt-secret-that-is-long-enough-123456";
    private const string OtherSecret = "another-unit-test-secret-that-is-long-enough-000";

    private static AdminSettings BuildSettings(string secret = Secret)
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ADMIN_JWT_SECRET"] = secret,
            })
            .Build();
        return AdminSettings.Load(config, "Development");
    }

    private static AdminAccount Account(string role = Roles.Admin) => new(
        Guid.Parse("11111111-1111-1111-1111-111111111111"),
        "ops@example.com",
        "Ops Admin",
        role,
        true,
        new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
        null);

    [Fact]
    public void CreateAccessToken_includes_expected_claims_and_twenty_minute_lifetime()
    {
        var now = new DateTimeOffset(2026, 12, 27, 8, 30, 0, TimeSpan.Zero);
        var time = new FixedTimeProvider(now);
        var service = new JwtTokenService(BuildSettings(), time);

        var result = service.CreateAccessToken(Account());

        Assert.False(string.IsNullOrWhiteSpace(result.Token));
        Assert.Equal(now.AddMinutes(20), result.ExpiresAt);

        var principal = service.ValidateAccessToken(result.Token);
        Assert.NotNull(principal);
        Assert.Equal("11111111-1111-1111-1111-111111111111", principal!.FindFirst("sub")?.Value);
        Assert.Equal("ops@example.com", principal.FindFirst("email")?.Value);
        Assert.Equal("Ops Admin", principal.FindFirst("name")?.Value);
        Assert.Equal(Roles.Admin, principal.FindFirst("role")?.Value);
        Assert.False(string.IsNullOrWhiteSpace(principal.FindFirst("jti")?.Value));
        Assert.Equal("wc-finder-admin", principal.FindFirst("iss")?.Value);
        Assert.Contains("wc-finder-admin", principal.FindAll("aud").Select(c => c.Value));
    }

    [Fact]
    public void ValidateParameters_enforce_issuer_audience_lifetime_signature_and_clock_skew()
    {
        var service = new JwtTokenService(BuildSettings());
        var parameters = service.ValidateParameters();

        Assert.True(parameters.ValidateIssuer);
        Assert.True(parameters.ValidateAudience);
        Assert.True(parameters.ValidateLifetime);
        Assert.True(parameters.RequireSignedTokens);
        Assert.True(parameters.ValidateIssuerSigningKey);
        Assert.Equal("wc-finder-admin", parameters.ValidIssuer);
        Assert.Equal(["wc-finder-admin"], parameters.ValidAudiences);
        Assert.Equal(TimeSpan.FromSeconds(30), parameters.ClockSkew);
        Assert.Equal(["HS256"], parameters.ValidAlgorithms);
        Assert.Single(parameters.IssuerSigningKeys);
    }

    [Fact]
    public void ValidateAccessToken_rejects_token_signed_with_another_secret()
    {
        var issuerService = new JwtTokenService(BuildSettings(Secret));
        var verifierService = new JwtTokenService(BuildSettings(OtherSecret));
        var token = issuerService.CreateAccessToken(Account()).Token;

        Assert.ThrowsAny<Exception>(() => verifierService.ValidateAccessToken(token));
    }

    [Fact]
    public void ValidateAccessToken_rejects_tampered_token()
    {
        var service = new JwtTokenService(BuildSettings());
        var token = service.CreateAccessToken(Account()).Token;
        var tampered = token[..^4] + "AAAA";

        Assert.ThrowsAny<Exception>(() => service.ValidateAccessToken(tampered));
    }

    [Fact]
    public void Password_hasher_round_trips_passwords_and_rejects_wrong_password()
    {
        var hash = AdminPasswordHasher.Hash("Correct-Horse-Battery-1");

        Assert.NotEqual("Correct-Horse-Battery-1", hash);
        Assert.True(AdminPasswordHasher.Verify(hash, "Correct-Horse-Battery-1"));
        Assert.False(AdminPasswordHasher.Verify(hash, "wrong-password"));
        Assert.False(AdminPasswordHasher.Verify("not-a-valid-hash", "anything"));
    }
}

internal sealed class FixedTimeProvider : TimeProvider
{
    private readonly DateTimeOffset _now;

    public FixedTimeProvider(DateTimeOffset now) => _now = now;

    public override DateTimeOffset GetUtcNow() => _now;
}
