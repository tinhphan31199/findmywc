using WcFinderAdmin.Api.Auth;

namespace WcFinderAdmin.Api.Tests;

public class RefreshTokensTests
{
    [Fact]
    public void Generate_produces_unique_lowercase_64_char_hex_tokens()
    {
        var first = RefreshTokens.Generate();
        var second = RefreshTokens.Generate();

        Assert.Equal(64, first.Length);
        Assert.Matches("^[0-9a-f]{64}$", first);
        Assert.NotEqual(first, second);
    }

    [Fact]
    public void Hash_is_sha256_lowercase_hex_and_deterministic()
    {
        Assert.Equal(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            RefreshTokens.Hash("abc"));
        Assert.Equal(RefreshTokens.Hash("same-token"), RefreshTokens.Hash("same-token"));
        Assert.NotEqual("same-token", RefreshTokens.Hash("same-token"));
    }

    [Fact]
    public void Expiry_is_seven_days_from_now()
    {
        var now = new DateTimeOffset(2026, 12, 27, 9, 0, 0, TimeSpan.Zero);

        Assert.Equal(now.AddDays(7), RefreshTokens.Expiry(now));
    }

    [Fact]
    public void Password_policy_requires_at_least_twelve_characters()
    {
        Assert.Equal(12, PasswordPolicy.MinLength);
        Assert.True(PasswordPolicy.IsValid("123456789012"));
        Assert.False(PasswordPolicy.IsValid("short"));
        Assert.False(PasswordPolicy.IsValid("          x"));
        Assert.False(PasswordPolicy.IsValid(null));
    }
}
