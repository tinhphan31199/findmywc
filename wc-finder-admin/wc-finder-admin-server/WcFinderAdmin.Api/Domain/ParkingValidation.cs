namespace WcFinderAdmin.Api.Domain;

public sealed record ExistingParkingState(string Source, string Kind, string Status);

public sealed record NormalizedParkingInput
{
    public string Name { get; init; } = string.Empty;
    public string? Address { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public string Kind { get; init; } = DomainRules.DefaultParkingKind;
    public bool? Fee { get; init; }
    public bool? Covered { get; init; }
    public int? Capacity { get; init; }
    public string Source { get; init; } = DomainRules.DefaultSource;
    public string? SourceId { get; init; }
    public string Status { get; init; } = DomainRules.DefaultStatus;
}

public static class ParkingValidation
{
    public static NormalizedParkingInput NormalizeCreate(ParkingWriteRequest request) =>
        Normalize(request, existing: null);

    public static NormalizedParkingInput NormalizeUpdate(
        ParkingWriteRequest request,
        ExistingParkingState existing) =>
        Normalize(request, existing);

    private static NormalizedParkingInput Normalize(ParkingWriteRequest request, ExistingParkingState? existing)
    {
        if (request.Latitude is null || !DomainRules.IsValidLatitude(request.Latitude.Value))
        {
            throw ApiException.Unprocessable("Vĩ độ không hợp lệ (khoảng -90..90).");
        }
        if (request.Longitude is null || !DomainRules.IsValidLongitude(request.Longitude.Value))
        {
            throw ApiException.Unprocessable("Kinh độ không hợp lệ (khoảng -180..180).");
        }

        var name = RequiredText(request.Name, DomainRules.MaxNameLength, "Tên bãi đỗ xe");
        var address = OptionalText(request.Address, DomainRules.MaxAddressLength, "Địa chỉ");

        var kindInput = DomainRules.NormalizeParkingKind(request.Kind);
        if (kindInput is not null && !DomainRules.IsValidParkingKind(kindInput))
        {
            throw ApiException.Unprocessable("Loại bãi đỗ xe không hợp lệ.");
        }
        var kind = kindInput ?? existing?.Kind ?? DomainRules.DefaultParkingKind;

        if (!DomainRules.IsValidParkingCapacity(request.Capacity))
        {
            throw ApiException.Unprocessable("Sức chứa phải là số nguyên từ 1 đến 100000.");
        }

        var sourceInput = OptionalText(request.Source, DomainRules.MaxSourceLength, "Nguồn");
        var source = sourceInput ?? existing?.Source ?? DomainRules.DefaultSource;
        var sourceId = OptionalText(request.SourceId, DomainRules.MaxSourceIdLength, "Mã nguồn");

        var statusInput = DomainRules.NormalizeEnum(request.Status);
        if (statusInput is not null && !DomainRules.IsValidParkingStatus(statusInput))
        {
            throw ApiException.Unprocessable("Trạng thái bãi đỗ xe không hợp lệ.");
        }
        var status = statusInput ?? existing?.Status ?? DomainRules.DefaultStatus;

        return new NormalizedParkingInput
        {
            Name = name,
            Address = address,
            Latitude = request.Latitude.Value,
            Longitude = request.Longitude.Value,
            Kind = kind,
            Fee = request.Fee,
            Covered = request.Covered,
            Capacity = request.Capacity,
            Source = source,
            SourceId = sourceId,
            Status = status,
        };
    }

    private static string RequiredText(string? value, int maxLength, string fieldName)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            throw ApiException.Unprocessable($"{fieldName} không được để trống.");
        }
        if (trimmed.Length > maxLength)
        {
            throw ApiException.Unprocessable($"{fieldName} tối đa {maxLength} ký tự.");
        }
        return trimmed;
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
