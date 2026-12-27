using System.Net;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Common;

public static class EndpointHelpers
{
    public const string AdminItemKey = "WcFinderAdmin.AdminAccount";
    public const int DefaultPageSize = 20;
    public const int MaxPageSize = 100;

    public static AdminAccount RequireAdmin(this HttpContext context)
    {
        if (context.Items.TryGetValue(AdminItemKey, out var value) && value is AdminAccount account)
        {
            return account;
        }
        throw ApiException.Unauthorized();
    }

    public static string ClientIp(this HttpContext context)
    {
        var ip = context.Connection.RemoteIpAddress;
        if (ip is null)
        {
            return "unknown";
        }
        if (ip.IsIPv4MappedToIPv6)
        {
            ip = ip.MapToIPv4();
        }
        var text = ip.ToString();
        return text.Length > 100 ? text[..100] : text;
    }

    public static string? UserAgent(this HttpContext context)
    {
        var ua = context.Request.Headers.UserAgent.ToString();
        if (string.IsNullOrWhiteSpace(ua))
        {
            return null;
        }
        return ua.Length > 1000 ? ua[..1000] : ua;
    }

    public static (int Page, int PageSize, int Offset) NormalizePaging(int? page, int? pageSize)
    {
        var normalizedPage = page is null or < 1 ? 1 : page.Value;
        var normalizedSize = pageSize is null or < 1 ? DefaultPageSize : Math.Min(pageSize.Value, MaxPageSize);
        var offset = (normalizedPage - 1) * normalizedSize;
        return (normalizedPage, normalizedSize, offset);
    }

    public static string? Optional(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    public static string RequireText(string? value, string fieldName, int maxLength)
    {
        var trimmed = Optional(value);
        if (trimmed is null)
        {
            throw ApiException.Unprocessable($"{fieldName} không được để trống.");
        }
        if (trimmed.Length > maxLength)
        {
            throw ApiException.Unprocessable($"{fieldName} tối đa {maxLength} ký tự.");
        }
        return trimmed;
    }
}

public sealed record PagedResult<T>(IReadOnlyList<T> Items, long Total, int Page, int PageSize);
