namespace WcFinderAdmin.Api.Auth;

public sealed record AdminAccount(
    Guid Id,
    string Email,
    string Name,
    string Role,
    bool IsActive,
    DateTime CreatedAt,
    DateTime? LastLoginAt);

public sealed record AccessTokenResult(string Token, DateTimeOffset ExpiresAt);
