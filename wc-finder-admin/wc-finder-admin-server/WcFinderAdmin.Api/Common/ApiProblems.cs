using Microsoft.AspNetCore.Mvc;
using System.Text.Json;

namespace WcFinderAdmin.Api.Common;

public static class ApiProblems
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static async Task WriteAsync(HttpContext context, int statusCode, string title, string detail)
    {
        if (context.Response.HasStarted)
        {
            return;
        }
        context.Response.Clear();
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/problem+json; charset=utf-8";
        await context.Response.WriteAsJsonAsync(
            new ProblemDetails { Title = title, Status = statusCode, Detail = detail },
            JsonOptions,
            context.RequestAborted);
    }
}
