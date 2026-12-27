using System.Text.Json;
using Npgsql;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Services;

public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            // Client disconnected; nothing to write.
        }
        catch (ApiException ex)
        {
            await ApiProblems.WriteAsync(context, ex.StatusCode, ex.Title, ex.Message);
        }
        catch (BadHttpRequestException ex)
        {
            _logger.LogDebug(ex, "Bad request for {Path}", context.Request.Path);
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status400BadRequest,
                "Yêu cầu không hợp lệ",
                "Dữ liệu gửi lên không hợp lệ hoặc sai định dạng.");
        }
        catch (JsonException ex)
        {
            _logger.LogDebug(ex, "Malformed JSON for {Path}", context.Request.Path);
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status400BadRequest,
                "JSON không hợp lệ",
                "Dữ liệu JSON gửi lên không hợp lệ.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            _logger.LogWarning(ex, "Unique violation for {Path}", context.Request.Path);
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status409Conflict,
                "Dữ liệu đã tồn tại",
                "Dữ liệu bị trùng với bản ghi đã có.");
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation)
        {
            _logger.LogWarning(ex, "Foreign key violation for {Path}", context.Request.Path);
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status409Conflict,
                "Dữ liệu đang được tham chiếu",
                "Không thể thực hiện thao tác vì dữ liệu đang được bản ghi khác tham chiếu.");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
            await ApiProblems.WriteAsync(
                context,
                StatusCodes.Status500InternalServerError,
                "Lỗi hệ thống",
                "Đã có lỗi xảy ra. Vui lòng thử lại sau.");
        }
    }
}
