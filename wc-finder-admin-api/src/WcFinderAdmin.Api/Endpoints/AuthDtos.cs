using WcFinderAdmin.Api.Auth;

namespace WcFinderAdmin.Api.Endpoints;

public sealed record LoginRequest(string? Email, string? Password);

public sealed record RefreshRequest(string? RefreshToken);

public sealed record LogoutRequest(string? RefreshToken);

public sealed record UpdateProfileRequest(string? Name);

public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);

public sealed record AdminProfile(
    Guid Id,
    string Email,
    string Name,
    string Role,
    bool IsActive,
    IReadOnlyList<string> Permissions,
    DateTime CreatedAt,
    DateTime? LastLoginAt);

public sealed record AuthTokenResponse(
    string AccessToken,
    string RefreshToken,
    DateTimeOffset ExpiresAt,
    AdminProfile Admin);

public static class AuthMappings
{
    public static AdminProfile ToProfile(AdminAccount account)
    {
        return new AdminProfile(
            account.Id,
            account.Email,
            account.Name,
            account.Role,
            account.IsActive,
            Permissions.For(account.Role),
            account.CreatedAt,
            account.LastLoginAt);
    }
}
