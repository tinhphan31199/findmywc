namespace WcFinderAdmin.Api.Domain;

public sealed class AffiliateCategoryWriteRequest
{
    public string? Name { get; set; }
    public string? Slug { get; set; }
    public string? Description { get; set; }
    public string? ImageKey { get; set; }
    public int? DisplayOrder { get; set; }
    public string? Status { get; set; }
}

public sealed class AffiliateProviderWriteRequest
{
    public string? Name { get; set; }
    public string? Slug { get; set; }
    public string? WebsiteUrl { get; set; }
    public string? AllowedDomains { get; set; }
    public string? Status { get; set; }
}

public sealed class AffiliateProductWriteRequest
{
    public Guid? CategoryId { get; set; }
    public Guid? ProviderId { get; set; }
    public string? Name { get; set; }
    public string? Slug { get; set; }
    public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? ImageKey { get; set; }
    public string? ImageUrl { get; set; }
    public string? AffiliateUrl { get; set; }
    public long? PriceOriginal { get; set; }
    public long? PriceSale { get; set; }
    public decimal? CommissionRate { get; set; }
    public string? Reason { get; set; }
    public string? CtaLabel { get; set; }
    public bool? Featured { get; set; }
    public int? DisplayOrder { get; set; }
    public string? Status { get; set; }
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
}

public sealed class AffiliateCategoryDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? ImageKey { get; set; }
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = string.Empty;
    public int ProductCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class AffiliateProviderDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string WebsiteUrl { get; set; } = string.Empty;
    public string AllowedDomains { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int ProductCount { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class AffiliateProductAdminDto
{
    public Guid Id { get; set; }
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; } = string.Empty;
    public string CategorySlug { get; set; } = string.Empty;
    public Guid ProviderId { get; set; }
    public string ProviderName { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string ShortDescription { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? ImageKey { get; set; }
    public string? ImageUrl { get; set; }
    public string AffiliateUrl { get; set; } = string.Empty;
    public long? PriceOriginal { get; set; }
    public long? PriceSale { get; set; }
    public decimal? CommissionRate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string CtaLabel { get; set; } = string.Empty;
    public bool Featured { get; set; }
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
    public string? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public long ViewCount { get; set; }
    public long ClickCount { get; set; }
}

public sealed class AffiliateStatsDto
{
    public int Days { get; set; }
    public long TotalProducts { get; set; }
    public long ActiveProducts { get; set; }
    public long HiddenProducts { get; set; }
    public long FeaturedProducts { get; set; }
    public long TotalCategories { get; set; }
    public long ActiveCategories { get; set; }
    public long TotalProviders { get; set; }
    public long ActiveProviders { get; set; }
    public long TotalViews { get; set; }
    public long TotalClicks { get; set; }
    public long PeriodViews { get; set; }
    public long PeriodClicks { get; set; }
    public decimal PeriodClickThroughRate { get; set; }
    public IReadOnlyList<AffiliateTopProductDto> TopProducts { get; set; } = [];
}

public sealed class AffiliateTopProductDto
{
    public Guid ProductId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public long ViewCount { get; set; }
    public long ClickCount { get; set; }
    public decimal ClickThroughRate { get; set; }
}
