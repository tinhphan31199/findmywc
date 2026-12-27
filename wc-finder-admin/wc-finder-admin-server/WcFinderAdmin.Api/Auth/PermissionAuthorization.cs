using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using WcFinderAdmin.Api.Common;

namespace WcFinderAdmin.Api.Auth;

public sealed record PermissionRequirement(string Permission) : IAuthorizationRequirement;

public sealed class PermissionRequirementHandler : AuthorizationHandler<PermissionRequirement>
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public PermissionRequirementHandler(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        PermissionRequirement requirement)
    {
        var httpContext = _httpContextAccessor.HttpContext;
        if (httpContext is not null
            && httpContext.Items.TryGetValue(EndpointHelpers.AdminItemKey, out var value)
            && value is AdminAccount account
            && account.IsActive
            && Permissions.Has(account.Role, requirement.Permission))
        {
            context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}

public sealed class AdminAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    public async Task HandleAsync(
        RequestDelegate next,
        HttpContext context,
        AuthorizationPolicy policy,
        PolicyAuthorizationResult authorizeResult)
    {
        if (authorizeResult.Challenged)
        {
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status401Unauthorized,
                "Chưa đăng nhập",
                "Bạn cần đăng nhập để thực hiện thao tác này.");
            return;
        }
        if (authorizeResult.Forbidden)
        {
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status403Forbidden,
                "Không có quyền truy cập",
                "Bạn không có quyền thực hiện thao tác này.");
            return;
        }
        await next(context);
    }
}

public static class AdminAuthorizationExtensions
{
    public static IServiceCollection AddAdminAuthorization(this IServiceCollection services)
    {
        services.AddHttpContextAccessor();
        services.AddSingleton<IAuthorizationHandler, PermissionRequirementHandler>();
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, AdminAuthorizationResultHandler>();
        services.AddAuthorization(options =>
        {
            foreach (var permission in Permissions.All)
            {
                options.AddPolicy(permission, policy =>
                {
                    policy.RequireAuthenticatedUser();
                    policy.AddRequirements(new PermissionRequirement(permission));
                });
            }
        });
        return services;
    }
}
