using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class AffiliateValidationTests
{
    private static AffiliateProductWriteRequest ValidProduct(Action<AffiliateProductWriteRequest>? configure = null)
    {
        var request = new AffiliateProductWriteRequest
        {
            CategoryId = Guid.NewGuid(),
            ProviderId = Guid.NewGuid(),
            Name = "  Gói khăn ướt du lịch  ",
            ShortDescription = "  Gọn nhẹ, tiện mang theo  ",
            AffiliateUrl = "https://shopee.vn/product/123",
            Reason = "  Gọn trong túi áo  ",
        };
        configure?.Invoke(request);
        return request;
    }

    [Fact]
    public void NormalizeCategoryCreate_generates_vietnamese_slug_and_defaults()
    {
        var input = AffiliateValidation.NormalizeCreate(new AffiliateCategoryWriteRequest
        {
            Name = "Bộ cứu hộ khi đi WC công cộng",
            Description = "  Mô tả  ",
            ImageKey = " affiliate_collection_wc ",
        });

        Assert.Equal("Bộ cứu hộ khi đi WC công cộng", input.Name);
        Assert.Equal("bo-cuu-ho-khi-di-wc-cong-cong", input.Slug);
        Assert.Equal("Mô tả", input.Description);
        Assert.Equal("AFFILIATE_COLLECTION_WC", input.ImageKey);
        Assert.Equal(0, input.DisplayOrder);
        Assert.Equal("ACTIVE", input.Status);
    }

    [Fact]
    public void NormalizeCategoryUpdate_preserves_slug_and_status_when_blank()
    {
        var input = AffiliateValidation.NormalizeUpdate(
            new AffiliateCategoryWriteRequest
            {
                Name = "Tên mới",
                Slug = " ",
                Status = "",
                ImageKey = "",
            },
            new ExistingAffiliateCategoryState("wc-cuu-ho", "HIDDEN"));

        Assert.Equal("wc-cuu-ho", input.Slug);
        Assert.Equal("HIDDEN", input.Status);
        Assert.Null(input.ImageKey);
    }

    [Fact]
    public void NormalizeCategory_rejects_invalid_image_key_and_overlong_slug()
    {
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateCategoryWriteRequest
        {
            Name = "Danh mục",
            ImageKey = "PRODUCT_WET_WIPES",
        }));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateCategoryWriteRequest
        {
            Name = "Danh mục",
            Slug = new string('a', 81),
        }));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateCategoryWriteRequest
        {
            Name = "!!!",
            Slug = "!!!",
        }));
    }

    [Fact]
    public void NormalizeProvider_normalizes_domains_and_https_website()
    {
        var input = AffiliateValidation.NormalizeCreate(new AffiliateProviderWriteRequest
        {
            Name = "Shopee",
            WebsiteUrl = "https://shopee.vn/",
            AllowedDomains = " Shopee.vn, s.shopee.vn; SHOPEE.VN ",
        });

        Assert.Equal("shopee", input.Slug);
        Assert.Equal("shopee.vn, s.shopee.vn", input.AllowedDomains);
        Assert.Equal("https://shopee.vn/", input.WebsiteUrl);
        Assert.Equal("ACTIVE", input.Status);
    }

    [Fact]
    public void NormalizeProvider_rejects_bad_domains_and_unsafe_website_urls()
    {
        foreach (var domains in new[] { "", " ", "shopee.vn/path", "https://shopee.vn", "*.shopee.vn", "localhost", "shopee.vn:443" })
        {
            AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateProviderWriteRequest
            {
                Name = "Shopee",
                WebsiteUrl = "https://shopee.vn/",
                AllowedDomains = domains,
            }));
        }
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateProviderWriteRequest
        {
            Name = "Shopee",
            WebsiteUrl = "http://shopee.vn/",
            AllowedDomains = "shopee.vn",
        }));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateProviderWriteRequest
        {
            Name = "Shopee",
            WebsiteUrl = "https://user:pass@shopee.vn/",
            AllowedDomains = "shopee.vn",
        }));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(new AffiliateProviderWriteRequest
        {
            Name = "Shopee",
            WebsiteUrl = "https://shopee.vn:8443/",
            AllowedDomains = "shopee.vn",
        }));
    }

    [Fact]
    public void NormalizeProductCreate_applies_defaults_and_trims()
    {
        var categoryId = Guid.NewGuid();
        var providerId = Guid.NewGuid();
        var input = AffiliateValidation.NormalizeCreate(ValidProduct(request =>
        {
            request.CategoryId = categoryId;
            request.ProviderId = providerId;
            request.Description = "  Mô tả dài  ";
            request.PriceOriginal = 25000;
            request.PriceSale = 15000;
            request.CommissionRate = 8.126m;
            request.ImageKey = "affiliate_collection_wc";
            request.ImageUrl = " https://cdn.shopee.vn/a.jpg ";
        }), "shopee.vn, s.shopee.vn");

        Assert.Equal(categoryId, input.CategoryId);
        Assert.Equal(providerId, input.ProviderId);
        Assert.Equal("Gói khăn ướt du lịch", input.Name);
        Assert.Equal("goi-khan-uot-du-lich", input.Slug);
        Assert.Equal("Gọn nhẹ, tiện mang theo", input.ShortDescription);
        Assert.Equal("Mô tả dài", input.Description);
        Assert.Equal("AFFILIATE_COLLECTION_WC", input.ImageKey);
        Assert.Equal("https://cdn.shopee.vn/a.jpg", input.ImageUrl);
        Assert.Equal(25000, input.PriceOriginal);
        Assert.Equal(15000, input.PriceSale);
        Assert.Equal(8.13m, input.CommissionRate);
        Assert.Equal("Gọn trong túi áo", input.Reason);
        Assert.Equal("Xem ưu đãi", input.CtaLabel);
        Assert.False(input.Featured);
        Assert.Equal(0, input.DisplayOrder);
        Assert.Equal("ACTIVE", input.Status);
    }

    [Fact]
    public void NormalizeProduct_accepts_subdomain_and_rejects_disallowed_hosts()
    {
        var sub = AffiliateValidation.NormalizeCreate(ValidProduct(request =>
        {
            request.AffiliateUrl = "https://s.shopee.vn/abc";
        }), "shopee.vn");
        Assert.Equal("https://s.shopee.vn/abc", sub.AffiliateUrl);

        foreach (var url in new[]
        {
            "https://evilshopee.vn/abc",
            "https://shopee.vn.evil.com/abc",
            "https://sub.other.vn/abc",
            "http://shopee.vn/abc",
            "https://shopee.vn:8443/abc",
            "https://user:pass@shopee.vn/abc",
            "https://shopee.vn/abc\\def",
            "https://shopee.vn/abc def",
            "javascript:alert(1)",
            " ",
        })
        {
            AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(ValidProduct(request =>
            {
                request.AffiliateUrl = url;
            }), "shopee.vn"));
        }
    }

    [Fact]
    public void NormalizeProduct_rejects_invalid_prices_commission_window_and_required_fields()
    {
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => { request.PriceOriginal = 100; request.PriceSale = 101; }), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.PriceSale = -1), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.CommissionRate = 100.01m), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.CommissionRate = -0.1m), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request =>
            {
                request.StartsAt = new DateTime(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);
                request.EndsAt = new DateTime(2026, 12, 28, 10, 0, 0, DateTimeKind.Utc);
            }), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.ShortDescription = " "), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.Reason = ""), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.CategoryId = Guid.Empty), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.ProviderId = null), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.Status = "DELETED"), "shopee.vn"));
        AssertUnprocessable(() => AffiliateValidation.NormalizeCreate(
            ValidProduct(request => request.ImageUrl = "http://cdn.shopee.vn/a.jpg"), "shopee.vn"));
    }

    [Fact]
    public void NormalizeProductUpdate_preserves_slug_and_status_when_blank()
    {
        var input = AffiliateValidation.NormalizeUpdate(
            ValidProduct(request =>
            {
                request.Slug = "";
                request.Status = " ";
                request.CtaLabel = " ";
            }),
            "shopee.vn",
            new ExistingAffiliateProductState("khan-uot-du-lich", "HIDDEN"));

        Assert.Equal("khan-uot-du-lich", input.Slug);
        Assert.Equal("HIDDEN", input.Status);
        Assert.Equal("Xem ưu đãi", input.CtaLabel);
    }

    [Fact]
    public void NormalizeProduct_truncates_derived_slug_and_normalizes_utc_window()
    {
        var starts = new DateTime(2026, 12, 28, 8, 0, 0, DateTimeKind.Unspecified);
        var input = AffiliateValidation.NormalizeCreate(
            ValidProduct(request =>
            {
                request.Name = new string('a', 200);
                request.StartsAt = starts;
                request.EndsAt = starts.AddDays(2);
            }),
            "shopee.vn");

        Assert.Equal(120, input.Slug.Length);
        Assert.Equal(DateTimeKind.Utc, input.StartsAt!.Value.Kind);
        Assert.Equal(DateTimeKind.Utc, input.EndsAt!.Value.Kind);
    }

    private static void AssertUnprocessable(Action action)
    {
        var exception = Assert.Throws<ApiException>(action);
        Assert.Equal(422, exception.StatusCode);
    }
}
