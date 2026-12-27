namespace WcFinderAdmin.Api.Common;

public static class UserDisplay
{
    public static string? Resolve(string? userId, string? userName)
    {
        if (!string.IsNullOrWhiteSpace(userName))
        {
            return userName.Trim();
        }
        if (userId is not null && userId.StartsWith("google:", StringComparison.Ordinal))
        {
            var name = userId["google:".Length..].Trim();
            return name.Length > 0 ? name : null;
        }
        return null;
    }
}
