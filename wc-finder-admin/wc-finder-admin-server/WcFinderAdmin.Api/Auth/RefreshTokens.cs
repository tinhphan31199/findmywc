using System.Security.Cryptography;
using System.Text;

namespace WcFinderAdmin.Api.Auth;

public static class RefreshTokens
{
    public static string Generate()
    {
        return Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
    }

    public static string Hash(string token)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
    }

    public static DateTimeOffset Expiry(DateTimeOffset now)
    {
        return now.AddDays(Configuration.AdminSettings.RefreshTokenDays);
    }
}
