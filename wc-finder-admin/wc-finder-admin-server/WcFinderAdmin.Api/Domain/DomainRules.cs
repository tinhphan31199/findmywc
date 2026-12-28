using System.Globalization;
using System.Text.RegularExpressions;

namespace WcFinderAdmin.Api.Domain;

public sealed record RatingRecalcResult(
    decimal? Rating,
    decimal? CleanlinessScore,
    int ReviewCount,
    string VerificationStatus,
    bool PromotedToCommunityVerified);

public static class DomainRules
{
    public const string DefaultSource = "COMMUNITY";
    public const string DefaultStatus = "ACTIVE";
    public const string DefaultVerificationStatus = "UNVERIFIED";
    public const string DefaultParkingKind = "mixed";

    public const int MaxNameLength = 255;
    public const int MaxAddressLength = 2000;
    public const int MaxWardLength = 255;
    public const int MaxLandmarksLength = 2000;
    public const int MaxContentLength = 5000;
    public const int MaxOpeningHoursLength = 100;
    public const int MaxSourceLength = 50;
    public const int MaxSourceIdLength = 255;
    public const int MaxParkingCapacity = 100000;

    public static readonly string[] ToiletTypes =
    [
        "PUBLIC", "MALL", "RESTAURANT", "CAFE", "CONVENIENCE_STORE",
        "GAS_STATION", "TRANSPORT", "PARK", "HOSPITAL", "OTHER",
    ];

    public static readonly string[] Genders = ["MALE", "FEMALE", "UNISEX"];

    public static readonly string[] ToiletStatuses = ["ACTIVE", "HIDDEN"];

    public static readonly string[] VerificationStatuses =
    [
        "UNVERIFIED", "COMMUNITY_VERIFIED", "ADMIN_VERIFIED", "REPORTED", "CLOSED",
    ];

    public static readonly string[] PhotoStatuses = ["ACTIVE", "HIDDEN", "DELETED"];

    public static readonly string[] ReportTypes =
    [
        "CLOSED", "WRONG_LOCATION", "WRONG_INFORMATION", "NO_TOILET",
        "DIRTY", "NOT_ACCESSIBLE", "DUPLICATE", "OTHER",
    ];

    public static readonly string[] ReportStatuses = ["OPEN", "RESOLVED", "DISMISSED"];

    public static readonly string[] ParkingKinds = ["motorbike", "car", "mixed"];

    public static readonly string[] ParkingStatuses = ["ACTIVE", "HIDDEN"];

    private static readonly HashSet<string> ToiletTypeSet = new(ToiletTypes, StringComparer.Ordinal);
    private static readonly HashSet<string> GenderSet = new(Genders, StringComparer.Ordinal);
    private static readonly HashSet<string> ToiletStatusSet = new(ToiletStatuses, StringComparer.Ordinal);
    private static readonly HashSet<string> VerificationStatusSet = new(VerificationStatuses, StringComparer.Ordinal);
    private static readonly HashSet<string> PhotoStatusSet = new(PhotoStatuses, StringComparer.Ordinal);
    private static readonly HashSet<string> ReportTypeSet = new(ReportTypes, StringComparer.Ordinal);
    private static readonly HashSet<string> ReportStatusSet = new(ReportStatuses, StringComparer.Ordinal);
    private static readonly HashSet<string> ParkingKindSet = new(ParkingKinds, StringComparer.Ordinal);
    private static readonly HashSet<string> ParkingStatusSet = new(ParkingStatuses, StringComparer.Ordinal);

    private static readonly Regex TimeRegex = new(
        @"^([01]\d|2[0-3]):[0-5]\d$",
        RegexOptions.CultureInvariant);

    private static readonly Regex OpeningRangeExactRegex = new(
        @"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$",
        RegexOptions.CultureInvariant);

    private static readonly Regex OpeningRangeSearchRegex = new(
        @"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})",
        RegexOptions.CultureInvariant);

    public static string? NormalizeEnum(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }
        return value.Trim().ToUpperInvariant();
    }

    public static string? NormalizeParkingKind(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }
        return value.Trim().ToLowerInvariant();
    }

    public static bool IsValidParkingKind(string? value)
    {
        var normalized = NormalizeParkingKind(value);
        return normalized is not null && ParkingKindSet.Contains(normalized);
    }

    public static bool IsValidParkingStatus(string? value) => IsIn(ParkingStatusSet, value);

    public static bool IsValidParkingCapacity(int? value) =>
        value is null || (value >= 1 && value <= MaxParkingCapacity);

    public static bool IsValidToiletType(string? value) => IsIn(ToiletTypeSet, value);

    public static bool IsValidGender(string? value) => IsIn(GenderSet, value);

    public static bool IsValidToiletStatus(string? value) => IsIn(ToiletStatusSet, value);

    public static bool IsValidVerificationStatus(string? value) => IsIn(VerificationStatusSet, value);

    public static bool IsValidPhotoStatus(string? value) => IsIn(PhotoStatusSet, value);

    public static bool IsValidReportType(string? value) => IsIn(ReportTypeSet, value);

    public static bool IsValidReportStatus(string? value) => IsIn(ReportStatusSet, value);

    public static bool IsValidLatitude(double value) =>
        double.IsFinite(value) && value >= -90d && value <= 90d;

    public static bool IsValidLongitude(double value) =>
        double.IsFinite(value) && value >= -180d && value <= 180d;

    public static bool IsValidTime(string? value) =>
        !string.IsNullOrEmpty(value) && TimeRegex.IsMatch(value);

    public static bool IsValidRating(decimal? value) =>
        value is null || (value >= 0m && value <= 5m);

    public static bool IsValidReviewCount(int? value) =>
        value is null || value >= 0;

    public static (string? OpeningTime, string? ClosingTime) ParseOpeningHours(string? openingHours)
    {
        if (string.IsNullOrWhiteSpace(openingHours))
        {
            return (null, null);
        }

        var low = openingHours.Trim().ToLowerInvariant();
        if (low is "24/7" or "24h" or "24 hours" or "open")
        {
            return ("00:00", "23:59");
        }
        if (low is "closed" or "off" or "no")
        {
            return (null, null);
        }

        var match = OpeningRangeExactRegex.Match(low);
        if (!match.Success && !low.Contains(';'))
        {
            match = OpeningRangeSearchRegex.Match(low);
        }
        if (!match.Success)
        {
            return (null, null);
        }

        var h1 = int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture);
        var m1 = int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture);
        var h2 = int.Parse(match.Groups[3].Value, CultureInfo.InvariantCulture);
        var m2 = int.Parse(match.Groups[4].Value, CultureInfo.InvariantCulture);
        if (h1 is < 0 or > 23 || h2 is < 0 or > 23 || m1 is < 0 or > 59 || m2 is < 0 or > 59)
        {
            return (null, null);
        }

        return ($"{h1:00}:{m1:00}", $"{h2:00}:{m2:00}");
    }

    public static (string? OpeningTime, string? ClosingTime) ResolveOpeningTimes(
        string? openingHours,
        string? openingTime,
        string? closingTime)
    {
        var open = string.IsNullOrWhiteSpace(openingTime) ? null : openingTime.Trim();
        var close = string.IsNullOrWhiteSpace(closingTime) ? null : closingTime.Trim();
        if ((open is null || close is null) && !string.IsNullOrWhiteSpace(openingHours))
        {
            var (parsedOpen, parsedClose) = ParseOpeningHours(openingHours);
            open ??= parsedOpen;
            close ??= parsedClose;
        }
        return (open, close);
    }

    public static RatingRecalcResult ApplyRatingAggregate(
        decimal? averageRating,
        int reviewCount,
        decimal? averageCleanliness,
        int distinctUsers,
        string? currentVerificationStatus)
    {
        var rating = averageRating.HasValue
            ? Math.Round(averageRating.Value, 2, MidpointRounding.AwayFromZero)
            : (decimal?)null;
        var cleanliness = averageCleanliness.HasValue
            ? Math.Round(averageCleanliness.Value, 2, MidpointRounding.AwayFromZero)
            : (decimal?)null;
        var count = Math.Max(0, reviewCount);
        var status = NormalizeEnum(currentVerificationStatus) ?? DefaultVerificationStatus;
        var promoted = status == "UNVERIFIED"
            && distinctUsers >= 3
            && (rating ?? 0m) >= 3.0m;
        if (promoted)
        {
            status = "COMMUNITY_VERIFIED";
        }

        return new RatingRecalcResult(rating, cleanliness, count, status, promoted);
    }

    private static bool IsIn(HashSet<string> set, string? value)
    {
        var normalized = NormalizeEnum(value);
        return normalized is not null && set.Contains(normalized);
    }
}
