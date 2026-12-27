using Microsoft.AspNetCore.Identity;

namespace WcFinderAdmin.Api.Auth;

public static class AdminPasswordHasher
{
    private static readonly PasswordHasher<object> Hasher = new();
    private static readonly object User = new();

    public static string Hash(string password)
    {
        return Hasher.HashPassword(User, password);
    }

    public static bool Verify(string hash, string password)
    {
        if (string.IsNullOrEmpty(hash) || password is null)
        {
            return false;
        }
        try
        {
            var result = Hasher.VerifyHashedPassword(User, hash, password);
            return result is PasswordVerificationResult.Success or PasswordVerificationResult.SuccessRehashNeeded;
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
