using System.Text.Json;

namespace WcFinderAdmin.Api.Domain;

public sealed class ToiletWriteRequest
{
    public string? Name { get; set; }
    public string? Address { get; set; }
    public string? Ward { get; set; }
    public string? Landmarks { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public string? Content { get; set; }
    public string? ToiletType { get; set; }
    public string? Gender { get; set; }
    public bool? IsFree { get; set; }
    public bool? IsOpen24h { get; set; }
    public string? OpeningHours { get; set; }
    public string? OpeningTime { get; set; }
    public string? ClosingTime { get; set; }
    public bool? Wheelchair { get; set; }
    public bool? BabyChanging { get; set; }
    public bool? Bidet { get; set; }
    public bool? Shower { get; set; }
    public bool? HasParking { get; set; }
    public string? Source { get; set; }
    public string? SourceId { get; set; }
    public string? Status { get; set; }
    public string? VerificationStatus { get; set; }
    public decimal? Rating { get; set; }
    public decimal? CleanlinessScore { get; set; }
    public int? ReviewCount { get; set; }
}

public sealed class ToiletStatusRequest
{
    public string? Status { get; set; }
    public string? VerificationStatus { get; set; }
}

public sealed class PhotoStatusRequest
{
    public string? Status { get; set; }
}

public sealed class ToiletListItemDto
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public string? Address { get; set; }
    public string? Ward { get; set; }
    public string? Landmarks { get; set; }
    public string? ToiletType { get; set; }
    public string? Gender { get; set; }
    public bool? IsFree { get; set; }
    public bool? IsOpen24h { get; set; }
    public string? OpeningHours { get; set; }
    public string? OpeningTime { get; set; }
    public string? ClosingTime { get; set; }
    public decimal? Rating { get; set; }
    public decimal? CleanlinessScore { get; set; }
    public int ReviewCount { get; set; }
    public string? Source { get; set; }
    public string? SourceId { get; set; }
    public string? Status { get; set; }
    public string? VerificationStatus { get; set; }
    public int ActivePhotoCount { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public DateTime? LastVerifiedAt { get; set; }
}

public sealed class ToiletDetailDto
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public string? Address { get; set; }
    public string? Ward { get; set; }
    public string? Landmarks { get; set; }
    public string? Content { get; set; }
    public string? ToiletType { get; set; }
    public string? Gender { get; set; }
    public bool? IsFree { get; set; }
    public bool? IsOpen24h { get; set; }
    public string? OpeningHours { get; set; }
    public string? OpeningTime { get; set; }
    public string? ClosingTime { get; set; }
    public bool? Wheelchair { get; set; }
    public bool? BabyChanging { get; set; }
    public bool? Bidet { get; set; }
    public bool? Shower { get; set; }
    public bool? HasParking { get; set; }
    public string? Source { get; set; }
    public string? SourceId { get; set; }
    public string? Status { get; set; }
    public string? VerificationStatus { get; set; }
    public decimal? Rating { get; set; }
    public decimal? CleanlinessScore { get; set; }
    public int ReviewCount { get; set; }
    public DateTime? CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public DateTime? LastVerifiedAt { get; set; }
    public string? CreatedBy { get; set; }
    public int ActivePhotoCount { get; set; }
    public IReadOnlyList<ToiletPhotoDto> Photos { get; set; } = [];
    public IReadOnlyList<ReviewDto> Reviews { get; set; } = [];
    public IReadOnlyList<ReportDto> Reports { get; set; } = [];
}

public sealed class ToiletPhotoDto
{
    public Guid Id { get; set; }
    public Guid ToiletId { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public string? ThumbnailUrl { get; set; }
    public Guid? ReviewId { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public sealed class ReviewDto
{
    public Guid Id { get; set; }
    public Guid ToiletId { get; set; }
    public string? ToiletName { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string? UserName { get; set; }
    public int Rating { get; set; }
    public int? Cleanliness { get; set; }
    public string? Comment { get; set; }
    public DateTime? VisitedAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public IReadOnlyList<ToiletPhotoDto> Photos { get; set; } = [];
}

public sealed class ReportDto
{
    public Guid Id { get; set; }
    public Guid ToiletId { get; set; }
    public string? ToiletName { get; set; }
    public string? ToiletAddress { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string? UserName { get; set; }
    public string Type { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}

public sealed record ToiletStatusResponse(Guid Id, string Status, string VerificationStatus);

public sealed class ParkingWriteRequest
{
    public string? Name { get; set; }
    public string? Address { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public string? Kind { get; set; }
    public bool? Fee { get; set; }
    public bool? Covered { get; set; }
    public int? Capacity { get; set; }
    public string? Source { get; set; }
    public string? SourceId { get; set; }
    public string? Status { get; set; }
}

public sealed class ParkingDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Address { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public string Kind { get; set; } = string.Empty;
    public bool? Fee { get; set; }
    public bool? Covered { get; set; }
    public int? Capacity { get; set; }
    public string Source { get; set; } = string.Empty;
    public string? SourceId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class DashboardStats
{
    public long TotalToilets { get; set; }
    public long ActiveToilets { get; set; }
    public long HiddenToilets { get; set; }
    public long VerifiedToilets { get; set; }
    public long OpenReports { get; set; }
    public long TotalReports { get; set; }
    public long TotalReviews { get; set; }
    public long TotalUsers { get; set; }
    public long ActivePhotos { get; set; }
}

public sealed record DashboardResponse(
    DashboardStats Stats,
    IReadOnlyList<ReportDto> RecentOpenReports,
    IReadOnlyList<ToiletListItemDto> RecentToilets);

public sealed record ImportErrorDto(int Row, string? Field, string Message);

public sealed record ImportResultDto(
    int TotalRows,
    int Creates,
    int Updates,
    IReadOnlyList<ImportErrorDto> Errors);

public sealed class ReportStatusUpdateRequest
{
    public string? Status { get; set; }
    public string? Note { get; set; }
    public string? ToiletStatus { get; set; }
    public string? VerificationStatus { get; set; }
}

public sealed class UserListItemDto
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string? Name { get; set; }
    public DateTime? CreatedAt { get; set; }
    public int ReviewCount { get; set; }
    public int PhotoCount { get; set; }
    public int ReportCount { get; set; }
}

public sealed class UserDetailDto
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string? Name { get; set; }
    public DateTime? CreatedAt { get; set; }
    public int ReviewCount { get; set; }
    public int PhotoCount { get; set; }
    public int ReportCount { get; set; }
    public IReadOnlyList<UserActivityDto> RecentActivity { get; set; } = [];
}

public sealed class UserActivityDto
{
    public string Kind { get; set; } = string.Empty;
    public Guid Id { get; set; }
    public Guid ToiletId { get; set; }
    public string? ToiletName { get; set; }
    public int? Rating { get; set; }
    public string? Comment { get; set; }
    public string? Type { get; set; }
    public string? Status { get; set; }
    public string? Url { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class UserSessionDto
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string? UserName { get; set; }
    public string? DeviceId { get; set; }
    public string? DeviceName { get; set; }
    public string? Platform { get; set; }
    public string? AppVersion { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime LastSeenAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool InApp { get; set; }
}

public sealed record RevokeAllSessionsResultDto(int RevokedSessions, int AffectedUsers);

public sealed class ProvinceCreateRequest
{
    public int? Code { get; set; }
    public string? Name { get; set; }
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public int? PhoneCode { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class ProvinceUpdateRequest
{
    public string? Name { get; set; }
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public int? PhoneCode { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class ProvinceDto
{
    public int Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public int? PhoneCode { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public int WardCount { get; set; }
}

public sealed class WardCreateRequest
{
    public int? Code { get; set; }
    public string? Name { get; set; }
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class WardUpdateRequest
{
    public string? Name { get; set; }
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class WardDto
{
    public int Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Codename { get; set; }
    public string? DivisionType { get; set; }
    public int ProvinceCode { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
}

public sealed class AuditLogDto
{
    public long Id { get; set; }
    public Guid? AdminUserId { get; set; }
    public string? AdminEmail { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string? Summary { get; set; }
    public JsonElement? Metadata { get; set; }
    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
    public DateTime CreatedAt { get; set; }
}
