using Dapper;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;

namespace WcFinderAdmin.Api.Auth;

public sealed class AdminContextMiddleware
{
    private readonly RequestDelegate _next;

    public AdminContextMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    public async Task InvokeAsync(HttpContext context, Database database)
    {
        if (context.User.Identity?.IsAuthenticated == true)
        {
            var sub = context.User.FindFirst("sub")?.Value;
            if (!Guid.TryParse(sub, out var adminId))
            {
                await ApiProblems.WriteAsync(
                    context,
                    StatusCodes.Status401Unauthorized,
                    "Phiên đăng nhập không hợp lệ",
                    "Token không chứa định danh admin hợp lệ.");
                return;
            }

            await using var connection = await database.OpenAsync(context.RequestAborted);
            var account = await AdminAccountSql.FindByIdAsync(
                connection,
                adminId,
                cancellationToken: context.RequestAborted);

            if (account is null || !account.IsActive)
            {
                await ApiProblems.WriteAsync(
                    context,
                    StatusCodes.Status401Unauthorized,
                    "Tài khoản không khả dụng",
                    "Tài khoản admin không tồn tại hoặc đã bị vô hiệu hoá.");
                return;
            }

            context.Items[EndpointHelpers.AdminItemKey] = account;
        }

        await _next(context);
    }
}
