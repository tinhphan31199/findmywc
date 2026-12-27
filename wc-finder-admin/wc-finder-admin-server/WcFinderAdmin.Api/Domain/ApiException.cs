namespace WcFinderAdmin.Api.Domain;

public class ApiException : Exception
{
    public int StatusCode { get; }
    public string Title { get; }

    public ApiException(int statusCode, string title, string detail) : base(detail)
    {
        StatusCode = statusCode;
        Title = title;
    }

    public static ApiException BadRequest(string detail, string title = "Yêu cầu không hợp lệ") =>
        new(StatusCodes.Status400BadRequest, title, detail);

    public static ApiException Unauthorized(string detail = "Bạn cần đăng nhập để thực hiện thao tác này.", string title = "Chưa đăng nhập") =>
        new(StatusCodes.Status401Unauthorized, title, detail);

    public static ApiException Forbidden(string detail = "Bạn không có quyền thực hiện thao tác này.", string title = "Không có quyền truy cập") =>
        new(StatusCodes.Status403Forbidden, title, detail);

    public static ApiException NotFound(string detail, string title = "Không tìm thấy dữ liệu") =>
        new(StatusCodes.Status404NotFound, title, detail);

    public static ApiException Conflict(string detail, string title = "Dữ liệu xung đột") =>
        new(StatusCodes.Status409Conflict, title, detail);

    public static ApiException Unprocessable(string detail, string title = "Dữ liệu không hợp lệ") =>
        new(StatusCodes.Status422UnprocessableEntity, title, detail);
}
