using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Auth;

public static class PasswordPolicy
{
    public const int MinLength = 12;

    public static bool IsValid(string? password)
    {
        return !string.IsNullOrWhiteSpace(password) && password.Length >= MinLength;
    }

    public static string RequireValid(string? password)
    {
        if (!IsValid(password))
        {
            throw ApiException.Unprocessable($"Mật khẩu phải có ít nhất {MinLength} ký tự.");
        }
        return password!;
    }
}
