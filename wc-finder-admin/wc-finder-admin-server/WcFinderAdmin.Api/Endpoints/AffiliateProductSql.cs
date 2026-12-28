using Dapper;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Endpoints;

internal static class AffiliateProductSql
{
    internal const string Insert = """
        INSERT INTO affiliate_products (
            id, category_id, provider_id, name, slug, short_description, description,
            image_key, image_url, affiliate_url, price_original, price_sale, commission_rate,
            reason, cta_label, featured, display_order, status, starts_at, ends_at,
            created_by, created_at, updated_at
        )
        VALUES (
            @Id, @CategoryId, @ProviderId, @Name, @Slug, @ShortDescription, @Description,
            @ImageKey, @ImageUrl, @AffiliateUrl, @PriceOriginal, @PriceSale, @CommissionRate,
            @Reason, @CtaLabel, @Featured, @DisplayOrder, @Status, @StartsAt, @EndsAt,
            @CreatedBy, @Now, @Now
        )
        """;

    internal const string Update = """
        UPDATE affiliate_products
        SET category_id = @CategoryId,
            provider_id = @ProviderId,
            name = @Name,
            slug = @Slug,
            short_description = @ShortDescription,
            description = @Description,
            image_key = @ImageKey,
            image_url = @ImageUrl,
            affiliate_url = @AffiliateUrl,
            price_original = @PriceOriginal,
            price_sale = @PriceSale,
            commission_rate = @CommissionRate,
            reason = @Reason,
            cta_label = @CtaLabel,
            featured = @Featured,
            display_order = @DisplayOrder,
            status = @Status,
            starts_at = @StartsAt,
            ends_at = @EndsAt,
            updated_at = @Now
        WHERE id = @Id
        """;

    internal static DynamicParameters Parameters(
        NormalizedAffiliateProductInput input,
        Guid id,
        DateTime now,
        string? createdBy = null)
    {
        var parameters = new DynamicParameters();
        parameters.Add("Id", id);
        parameters.Add("CategoryId", input.CategoryId);
        parameters.Add("ProviderId", input.ProviderId);
        parameters.Add("Name", input.Name);
        parameters.Add("Slug", input.Slug);
        parameters.Add("ShortDescription", input.ShortDescription);
        parameters.Add("Description", input.Description);
        parameters.Add("ImageKey", input.ImageKey);
        parameters.Add("ImageUrl", input.ImageUrl);
        parameters.Add("AffiliateUrl", input.AffiliateUrl);
        parameters.Add("PriceOriginal", input.PriceOriginal);
        parameters.Add("PriceSale", input.PriceSale);
        parameters.Add("CommissionRate", input.CommissionRate);
        parameters.Add("Reason", input.Reason);
        parameters.Add("CtaLabel", input.CtaLabel);
        parameters.Add("Featured", input.Featured);
        parameters.Add("DisplayOrder", input.DisplayOrder);
        parameters.Add("Status", input.Status);
        parameters.Add("StartsAt", input.StartsAt);
        parameters.Add("EndsAt", input.EndsAt);
        parameters.Add("Now", now);
        if (createdBy is not null)
        {
            parameters.Add("CreatedBy", createdBy);
        }
        return parameters;
    }
}
