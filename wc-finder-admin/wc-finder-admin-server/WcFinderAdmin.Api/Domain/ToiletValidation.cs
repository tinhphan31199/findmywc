namespace WcFinderAdmin.Api.Domain;

public sealed record ExistingToiletState(string Source, string Status, string VerificationStatus);

public sealed record NormalizedToiletInput
{
    public string? Name { get; init; }
    public string? Address { get; init; }
    public string? Ward { get; init; }
    public string? Landmarks { get; init; }
    public string? Content { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public string? ToiletType { get; init; }
    public string? Gender { get; init; }
    public bool? IsFree { get; init; }
    public bool? IsOpen24h { get; init; }
    public string? OpeningHours { get; init; }
    public string? OpeningTime { get; init; }
    public string? ClosingTime { get; init; }
    public bool? Wheelchair { get; init; }
    public bool? BabyChanging { get; init; }
    public bool? Bidet { get; init; }
    public bool? Shower { get; init; }
    public bool? HasParking { get; init; }
    public string Source { get; init; } = DomainRules.DefaultSource;
    public string? SourceId { get; init; }
    public string Status { get; init; } = DomainRules.DefaultStatus;
    public string VerificationStatus { get; init; } = DomainRules.DefaultVerificationStatus;
    public decimal? Rating { get; init; }
    public decimal? CleanlinessScore { get; init; }
    public int ReviewCount { get; init; }
}

public static class ToiletValidation
{
    public static NormalizedToiletInput NormalizeCreate(ToiletWriteRequest request) =>
        Normalize(request, existing: null);

    public static NormalizedToiletInput NormalizeUpdate(
        ToiletWriteRequest request,
        ExistingToiletState existing) =>
        Normalize(request, existing);

    public static (string? Status, string? VerificationStatus) ValidateStatusChange(ToiletStatusRequest request)
    {
        var status = DomainRules.NormalizeEnum(request.Status);
        var verification = DomainRules.NormalizeEnum(request.VerificationStatus);
        if (status is null && verification is null)
        {
            throw ApiException.Unprocessable("Cần chọn trạng thái WC hoặc trạng thái kiểm duyệt.");
        }
        if (status is not null && !DomainRules.IsValidToiletStatus(status))
        {
            throw ApiException.Unprocessable("Trạng thái WC không hợp lệ.");
        }
        if (verification is not null && !DomainRules.IsValidVerificationStatus(verification))
        {
            throw ApiException.Unprocessable("Trạng thái kiểm duyệt không hợp lệ.");
        }
        return (status, verification);
    }

    public static string ValidatePhotoStatus(string? raw)
    {
        var status = DomainRules.NormalizeEnum(raw);
        if (status is null || !DomainRules.IsValidPhotoStatus(status))
        {
            throw ApiException.Unprocessable("Trạng thái ảnh không hợp lệ.");
        }
        return status;
    }

    private static NormalizedToiletInput Normalize(ToiletWriteRequest request, ExistingToiletState? existing)
    {
        if (request.Latitude is null || !DomainRules.IsValidLatitude(request.Latitude.Value))
        {
            throw ApiException.Unprocessable("Vĩ độ không hợp lệ (khoảng -90..90).");
        }
        if (request.Longitude is null || !DomainRules.IsValidLongitude(request.Longitude.Value))
        {
            throw ApiException.Unprocessable("Kinh độ không hợp lệ (khoảng -180..180).");
        }

        var name = OptionalText(request.Name, DomainRules.MaxNameLength, "Tên WC");
        var address = OptionalText(request.Address, DomainRules.MaxAddressLength, "Địa chỉ");
        var ward = OptionalText(request.Ward, DomainRules.MaxWardLength, "Phường / xã");
        var landmarks = OptionalText(request.Landmarks, DomainRules.MaxLandmarksLength, "Địa danh nổi tiếng");
        var content = OptionalText(request.Content, DomainRules.MaxContentLength, "Mô tả");

        var toiletType = DomainRules.NormalizeEnum(request.ToiletType);
        if (toiletType is not null && !DomainRules.IsValidToiletType(toiletType))
        {
            throw ApiException.Unprocessable("Loại WC không hợp lệ.");
        }

        var gender = DomainRules.NormalizeEnum(request.Gender);
        if (gender is not null && !DomainRules.IsValidGender(gender))
        {
            throw ApiException.Unprocessable("Giới tính không hợp lệ.");
        }

        var openingHours = OptionalText(request.OpeningHours, DomainRules.MaxOpeningHoursLength, "Giờ mở cửa");
        var openingTime = OptionalText(request.OpeningTime, 5, "Giờ mở cửa");
        var closingTime = OptionalText(request.ClosingTime, 5, "Giờ đóng cửa");
        if (openingTime is not null && !DomainRules.IsValidTime(openingTime))
        {
            throw ApiException.Unprocessable("Giờ mở cửa phải theo định dạng HH:MM.");
        }
        if (closingTime is not null && !DomainRules.IsValidTime(closingTime))
        {
            throw ApiException.Unprocessable("Giờ đóng cửa phải theo định dạng HH:MM.");
        }
        var (resolvedOpeningTime, resolvedClosingTime) =
            DomainRules.ResolveOpeningTimes(openingHours, openingTime, closingTime);

        var sourceInput = OptionalText(request.Source, DomainRules.MaxSourceLength, "Nguồn");
        var source = sourceInput ?? existing?.Source ?? DomainRules.DefaultSource;
        var sourceId = OptionalText(request.SourceId, DomainRules.MaxSourceIdLength, "Mã nguồn");

        var statusInput = DomainRules.NormalizeEnum(request.Status);
        if (statusInput is not null && !DomainRules.IsValidToiletStatus(statusInput))
        {
            throw ApiException.Unprocessable("Trạng thái WC không hợp lệ.");
        }
        var status = statusInput ?? existing?.Status ?? DomainRules.DefaultStatus;

        var verificationInput = DomainRules.NormalizeEnum(request.VerificationStatus);
        if (verificationInput is not null && !DomainRules.IsValidVerificationStatus(verificationInput))
        {
            throw ApiException.Unprocessable("Trạng thái kiểm duyệt không hợp lệ.");
        }
        var verification = verificationInput ?? existing?.VerificationStatus ?? DomainRules.DefaultVerificationStatus;

        decimal? rating = null;
        if (request.Rating is not null)
        {
            if (!DomainRules.IsValidRating(request.Rating))
            {
                throw ApiException.Unprocessable("Điểm đánh giá phải nằm trong khoảng 0..5.");
            }
            rating = Math.Round(request.Rating.Value, 2, MidpointRounding.AwayFromZero);
        }

        decimal? cleanliness = null;
        if (request.CleanlinessScore is not null)
        {
            if (!DomainRules.IsValidRating(request.CleanlinessScore))
            {
                throw ApiException.Unprocessable("Điểm sạch sẽ phải nằm trong khoảng 0..5.");
            }
            cleanliness = Math.Round(request.CleanlinessScore.Value, 2, MidpointRounding.AwayFromZero);
        }

        if (!DomainRules.IsValidReviewCount(request.ReviewCount))
        {
            throw ApiException.Unprocessable("Số lượng đánh giá phải là số nguyên không âm.");
        }
        var reviewCount = request.ReviewCount ?? 0;

        return new NormalizedToiletInput
        {
            Name = name,
            Address = address,
            Ward = ward,
            Landmarks = landmarks,
            Content = content,
            Latitude = request.Latitude.Value,
            Longitude = request.Longitude.Value,
            ToiletType = toiletType,
            Gender = gender,
            IsFree = request.IsFree,
            IsOpen24h = request.IsOpen24h,
            OpeningHours = openingHours,
            OpeningTime = resolvedOpeningTime,
            ClosingTime = resolvedClosingTime,
            Wheelchair = request.Wheelchair,
            BabyChanging = request.BabyChanging,
            Bidet = request.Bidet,
            Shower = request.Shower,
            HasParking = request.HasParking,
            Source = source,
            SourceId = sourceId,
            Status = status,
            VerificationStatus = verification,
            Rating = rating,
            CleanlinessScore = cleanliness,
            ReviewCount = reviewCount,
        };
    }

    private static string? OptionalText(string? value, int maxLength, string fieldName)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }
        if (trimmed.Length > maxLength)
        {
            throw ApiException.Unprocessable($"{fieldName} tối đa {maxLength} ký tự.");
        }
        return trimmed;
    }
}
