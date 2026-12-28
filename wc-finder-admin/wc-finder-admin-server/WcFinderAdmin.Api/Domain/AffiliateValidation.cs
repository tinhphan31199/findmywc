using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace WcFinderAdmin.Api.Domain;

public sealed record ExistingAffiliateCategoryState(string Slug, string Status);

public sealed record ExistingAffiliateProviderState(string Slug, string Status);

public sealed record ExistingAffiliateProductState(string Slug, string Status);

public static class AffiliateRules
{
    public const string DefaultStatus = "ACTIVE";
    public const string DefaultCtaLabel = "Xem ưu đãi";
    public const int MaxImageKeyLength = 100;
    public const int MaxUrlLength = 2000;
    public const int MaxWebsiteUrlLength = 500;
    public const int MaxDomainLength = 253;
    public const long MaxPrice = 1_000_000_000_000L;
    public const int MaxDisplayOrder = 1_000_000;

    public static readonly string[] Statuses = ["ACTIVE", "HIDDEN"];

    public static readonly string[] ImageKeys =
    [
        "AFFILIATE_HERO",
        "AFFILIATE_COLLECTION_WC",
        "AFFILIATE_COLLECTION_TRAVEL",
        "AFFILIATE_COLLECTION_MOTO",
        "AFFILIATE_EMPTY",
    ];
}

public sealed record NormalizedAffiliateCategoryInput
{
    public string Name { get; init; } = string.Empty;
    public string Slug { get; init; } = string.Empty;
    public string? Description { get; init; }
    public string? ImageKey { get; init; }
    public int DisplayOrder { get; init; }
    public string Status { get; init; } = AffiliateRules.DefaultStatus;
}

public sealed record NormalizedAffiliateProviderInput
{
    public string Name { get; init; } = string.Empty;
    public string Slug { get; init; } = string.Empty;
    public string WebsiteUrl { get; init; } = string.Empty;
    public string AllowedDomains { get; init; } = string.Empty;
    public string Status { get; init; } = AffiliateRules.DefaultStatus;
}

public sealed record NormalizedAffiliateProductInput
{
    public Guid CategoryId { get; init; }
    public Guid ProviderId { get; init; }
    public string Name { get; init; } = string.Empty;
    public string Slug { get; init; } = string.Empty;
    public string ShortDescription { get; init; } = string.Empty;
    public string? Description { get; init; }
    public string? ImageKey { get; init; }
    public string? ImageUrl { get; init; }
    public string AffiliateUrl { get; init; } = string.Empty;
    public long? PriceOriginal { get; init; }
    public long? PriceSale { get; init; }
    public decimal? CommissionRate { get; init; }
    public string Reason { get; init; } = string.Empty;
    public string CtaLabel { get; init; } = AffiliateRules.DefaultCtaLabel;
    public bool Featured { get; init; }
    public int DisplayOrder { get; init; }
    public string Status { get; init; } = AffiliateRules.DefaultStatus;
    public DateTime? StartsAt { get; init; }
    public DateTime? EndsAt { get; init; }
}

public static class AffiliateValidation
{
    private static readonly HashSet<string> StatusSet = new(AffiliateRules.Statuses, StringComparer.Ordinal);
    private static readonly HashSet<string> ImageKeySet = new(AffiliateRules.ImageKeys, StringComparer.Ordinal);
    private static readonly Regex UnsafeUrlChars = new(@"[\x00-\x20\x7f\\]", RegexOptions.CultureInvariant);
    private static readonly Regex DomainLabel = new(@"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$", RegexOptions.CultureInvariant);
    private static readonly Regex DomainSplit = new(@"[\s,;]+", RegexOptions.CultureInvariant);

    public static Guid RequireId(Guid? value, string fieldName)
    {
        if (value is null || value == Guid.Empty)
        {
            throw ApiException.Unprocessable($"{fieldName} không được để trống.");
        }
        return value.Value;
    }

    public static NormalizedAffiliateCategoryInput NormalizeCreate(AffiliateCategoryWriteRequest request) =>
        NormalizeCategory(request, existing: null);

    public static NormalizedAffiliateCategoryInput NormalizeUpdate(
        AffiliateCategoryWriteRequest request,
        ExistingAffiliateCategoryState existing) =>
        NormalizeCategory(request, existing);

    private static NormalizedAffiliateCategoryInput NormalizeCategory(
        AffiliateCategoryWriteRequest request,
        ExistingAffiliateCategoryState? existing)
    {
        var name = RequireText(request.Name, 150, "Tên danh mục");
        var slug = BuildSlug(request.Slug, name, 80, existing?.Slug);
        var description = OptionalText(request.Description, 2000, "Mô tả danh mục");
        var imageKey = NormalizeImageKey(request.ImageKey);
        var displayOrder = NormalizeDisplayOrder(request.DisplayOrder);
        var status = NormalizeStatus(request.Status, existing?.Status, "Trạng thái danh mục");

        return new NormalizedAffiliateCategoryInput
        {
            Name = name,
            Slug = slug,
            Description = description,
            ImageKey = imageKey,
            DisplayOrder = displayOrder,
            Status = status,
        };
    }

    public static NormalizedAffiliateProviderInput NormalizeCreate(AffiliateProviderWriteRequest request) =>
        NormalizeProvider(request, existing: null);

    public static NormalizedAffiliateProviderInput NormalizeUpdate(
        AffiliateProviderWriteRequest request,
        ExistingAffiliateProviderState existing) =>
        NormalizeProvider(request, existing);

    private static NormalizedAffiliateProviderInput NormalizeProvider(
        AffiliateProviderWriteRequest request,
        ExistingAffiliateProviderState? existing)
    {
        var name = RequireText(request.Name, 150, "Tên nhà cung cấp");
        var slug = BuildSlug(request.Slug, name, 80, existing?.Slug);
        var allowedDomains = NormalizeAllowedDomains(request.AllowedDomains);
        var websiteUrl = ValidateHttpsUrl(
            request.WebsiteUrl,
            AffiliateRules.MaxWebsiteUrlLength,
            "Địa chỉ website",
            allowedDomains: null);
        var status = NormalizeStatus(request.Status, existing?.Status, "Trạng thái nhà cung cấp");

        return new NormalizedAffiliateProviderInput
        {
            Name = name,
            Slug = slug,
            WebsiteUrl = websiteUrl,
            AllowedDomains = string.Join(", ", allowedDomains),
            Status = status,
        };
    }

    public static NormalizedAffiliateProductInput NormalizeCreate(
        AffiliateProductWriteRequest request,
        string providerAllowedDomains) =>
        NormalizeProduct(request, providerAllowedDomains, existing: null);

    public static NormalizedAffiliateProductInput NormalizeUpdate(
        AffiliateProductWriteRequest request,
        string providerAllowedDomains,
        ExistingAffiliateProductState existing) =>
        NormalizeProduct(request, providerAllowedDomains, existing);

    private static NormalizedAffiliateProductInput NormalizeProduct(
        AffiliateProductWriteRequest request,
        string providerAllowedDomains,
        ExistingAffiliateProductState? existing)
    {
        var categoryId = RequireId(request.CategoryId, "Danh mục sản phẩm");
        var providerId = RequireId(request.ProviderId, "Nhà cung cấp");
        var name = RequireText(request.Name, 200, "Tên sản phẩm");
        var slug = BuildSlug(request.Slug, name, 120, existing?.Slug);
        var shortDescription = RequireText(request.ShortDescription, 500, "Mô tả ngắn");
        var description = OptionalText(request.Description, 5000, "Mô tả chi tiết");
        var imageKey = NormalizeImageKey(request.ImageKey);
        var imageUrl = OptionalUrl(request.ImageUrl, AffiliateRules.MaxUrlLength, "Ảnh sản phẩm", allowedDomains: null);
        var allowedDomains = NormalizeDomains(providerAllowedDomains);
        var affiliateUrl = ValidateHttpsUrl(
            request.AffiliateUrl,
            AffiliateRules.MaxUrlLength,
            "Liên kết tiếp thị",
            allowedDomains);
        var priceOriginal = NormalizePrice(request.PriceOriginal, "Giá gốc");
        var priceSale = NormalizePrice(request.PriceSale, "Giá bán");
        if (priceOriginal is not null && priceSale is not null && priceSale > priceOriginal)
        {
            throw ApiException.Unprocessable("Giá bán không được lớn hơn giá gốc.");
        }
        var commissionRate = NormalizeCommission(request.CommissionRate);
        var reason = RequireText(request.Reason, 300, "Lý do gợi ý");
        var ctaLabel = OptionalText(request.CtaLabel, 60, "Nhãn nút") ?? AffiliateRules.DefaultCtaLabel;
        var displayOrder = NormalizeDisplayOrder(request.DisplayOrder);
        var status = NormalizeStatus(request.Status, existing?.Status, "Trạng thái sản phẩm");
        var startsAt = NormalizeUtc(request.StartsAt);
        var endsAt = NormalizeUtc(request.EndsAt);
        if (startsAt is not null && endsAt is not null && endsAt <= startsAt)
        {
            throw ApiException.Unprocessable("Thời gian kết thúc phải sau thời gian bắt đầu.");
        }

        return new NormalizedAffiliateProductInput
        {
            CategoryId = categoryId,
            ProviderId = providerId,
            Name = name,
            Slug = slug,
            ShortDescription = shortDescription,
            Description = description,
            ImageKey = imageKey,
            ImageUrl = imageUrl,
            AffiliateUrl = affiliateUrl,
            PriceOriginal = priceOriginal,
            PriceSale = priceSale,
            CommissionRate = commissionRate,
            Reason = reason,
            CtaLabel = ctaLabel,
            Featured = request.Featured ?? false,
            DisplayOrder = displayOrder,
            Status = status,
            StartsAt = startsAt,
            EndsAt = endsAt,
        };
    }

    public static string NormalizeAllowedDomains(string? raw)
    {
        return string.Join(", ", NormalizeDomains(raw));
    }

    public static IReadOnlyList<string> NormalizeDomains(string? raw)
    {
        var text = raw?.Trim();
        if (string.IsNullOrEmpty(text))
        {
            throw ApiException.Unprocessable("Cần ít nhất một tên miền được phép.");
        }
        var domains = new List<string>();
        foreach (var part in DomainSplit.Split(text))
        {
            if (string.IsNullOrEmpty(part))
            {
                continue;
            }
            var domain = NormalizeDomain(part);
            if (!domains.Contains(domain, StringComparer.Ordinal))
            {
                domains.Add(domain);
            }
        }
        if (domains.Count == 0)
        {
            throw ApiException.Unprocessable("Cần ít nhất một tên miền được phép.");
        }
        return domains;
    }

    public static string NormalizeSlugText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }
        var decomposed = value.Trim().Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        foreach (var character in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }
            var lowered = character is 'đ' or 'Đ' ? 'd' : char.ToLowerInvariant(character);
            if (lowered is >= 'a' and <= 'z' or >= '0' and <= '9')
            {
                builder.Append(lowered);
            }
            else if (builder.Length > 0 && builder[^1] != '-')
            {
                builder.Append('-');
            }
        }
        return builder.ToString().Trim('-');
    }

    private static string BuildSlug(string? raw, string fallback, int maxLength, string? existingSlug)
    {
        var explicitSlug = raw?.Trim();
        if (string.IsNullOrEmpty(explicitSlug))
        {
            if (!string.IsNullOrEmpty(existingSlug))
            {
                return existingSlug;
            }
            var derived = NormalizeSlugText(fallback);
            if (derived.Length == 0)
            {
                throw ApiException.Unprocessable("Không thể tạo slug từ tên. Hãy nhập slug thủ công.");
            }
            if (derived.Length > maxLength)
            {
                derived = derived[..maxLength].TrimEnd('-');
            }
            return derived;
        }

        var slug = NormalizeSlugText(explicitSlug);
        if (slug.Length == 0)
        {
            throw ApiException.Unprocessable("Slug không hợp lệ.");
        }
        if (slug.Length > maxLength)
        {
            throw ApiException.Unprocessable($"Slug tối đa {maxLength} ký tự.");
        }
        return slug;
    }

    private static string? NormalizeImageKey(string? raw)
    {
        var value = raw?.Trim().ToUpperInvariant();
        if (string.IsNullOrEmpty(value))
        {
            return null;
        }
        if (value.Length > AffiliateRules.MaxImageKeyLength || !ImageKeySet.Contains(value))
        {
            throw ApiException.Unprocessable("Ảnh minh hoạ không hợp lệ.");
        }
        return value;
    }

    private static int NormalizeDisplayOrder(int? value)
    {
        var order = value ?? 0;
        if (order < 0 || order > AffiliateRules.MaxDisplayOrder)
        {
            throw ApiException.Unprocessable($"Thứ tự hiển thị phải từ 0 đến {AffiliateRules.MaxDisplayOrder}.");
        }
        return order;
    }

    private static string NormalizeStatus(string? raw, string? existing, string label)
    {
        var value = DomainRules.NormalizeEnum(raw) ?? existing ?? AffiliateRules.DefaultStatus;
        if (!StatusSet.Contains(value))
        {
            throw ApiException.Unprocessable($"{label} không hợp lệ.");
        }
        return value;
    }

    private static long? NormalizePrice(long? value, string label)
    {
        if (value is null)
        {
            return null;
        }
        if (value < 0 || value > AffiliateRules.MaxPrice)
        {
            throw ApiException.Unprocessable($"{label} phải nằm trong khoảng 0 đến {AffiliateRules.MaxPrice.ToString("N0", CultureInfo.InvariantCulture)}.");
        }
        return value;
    }

    private static decimal? NormalizeCommission(decimal? value)
    {
        if (value is null)
        {
            return null;
        }
        if (value < 0m || value > 100m)
        {
            throw ApiException.Unprocessable("Hoa hồng phải nằm trong khoảng 0 đến 100%.");
        }
        return decimal.Round(value.Value, 2, MidpointRounding.AwayFromZero);
    }

    private static string? OptionalUrl(string? raw, int maxLength, string label, IReadOnlyList<string>? allowedDomains)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }
        return ValidateHttpsUrl(raw, maxLength, label, allowedDomains);
    }

    public static string ValidateHttpsUrl(
        string? raw,
        int maxLength,
        string label,
        IReadOnlyList<string>? allowedDomains)
    {
        var url = raw?.Trim() ?? string.Empty;
        if (url.Length == 0)
        {
            throw ApiException.Unprocessable($"{label} không được để trống.");
        }
        if (url.Length > maxLength)
        {
            throw ApiException.Unprocessable($"{label} quá dài.");
        }
        if (UnsafeUrlChars.IsMatch(url))
        {
            throw ApiException.Unprocessable($"{label} chứa ký tự không hợp lệ.");
        }
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase))
        {
            throw ApiException.Unprocessable($"{label} phải dùng HTTPS.");
        }
        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            throw ApiException.Unprocessable($"{label} không được chứa thông tin đăng nhập.");
        }
        if (uri.Port != 443)
        {
            throw ApiException.Unprocessable($"{label} chỉ được dùng cổng HTTPS mặc định.");
        }

        var host = NormalizeDomainOrNull(uri.Host);
        if (host is null)
        {
            throw ApiException.Unprocessable($"{label} có tên miền không hợp lệ.");
        }
        if (allowedDomains is not null && !HostMatchesAllowlist(host, allowedDomains))
        {
            throw ApiException.Unprocessable("Tên miền của liên kết không nằm trong danh sách cho phép.");
        }
        return url;
    }

    private static string NormalizeDomain(string raw)
    {
        var domain = raw.Trim().ToLowerInvariant().TrimEnd('.');
        if (NormalizeDomainOrNull(domain) is null)
        {
            throw ApiException.Unprocessable("Tên miền không hợp lệ.");
        }
        return domain;
    }

    private static string? NormalizeDomainOrNull(string? raw)
    {
        var domain = raw?.Trim().ToLowerInvariant().TrimEnd('.') ?? string.Empty;
        if (domain.Length == 0 || domain.Length > AffiliateRules.MaxDomainLength)
        {
            return null;
        }
        if (domain.Contains("://", StringComparison.Ordinal)
            || domain.Contains('/')
            || domain.Contains(':')
            || domain.Contains('*'))
        {
            return null;
        }
        var labels = domain.Split('.');
        if (labels.Length < 2)
        {
            return null;
        }
        foreach (var label in labels)
        {
            if (!DomainLabel.IsMatch(label))
            {
                return null;
            }
        }
        var tld = labels[^1];
        if (!tld.Any(char.IsLetter))
        {
            return null;
        }
        return domain;
    }

    private static bool HostMatchesAllowlist(string host, IReadOnlyList<string> allowedDomains)
    {
        var normalizedHost = host.Trim().ToLowerInvariant().TrimEnd('.');
        foreach (var allowed in allowedDomains)
        {
            if (normalizedHost == allowed || normalizedHost.EndsWith("." + allowed, StringComparison.Ordinal))
            {
                return true;
            }
        }
        return false;
    }

    private static DateTime? NormalizeUtc(DateTime? value)
    {
        if (value is null)
        {
            return null;
        }
        return value.Value.Kind switch
        {
            DateTimeKind.Utc => value.Value,
            DateTimeKind.Local => value.Value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value.Value, DateTimeKind.Utc),
        };
    }

    private static string RequireText(string? value, int maxLength, string fieldName)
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
