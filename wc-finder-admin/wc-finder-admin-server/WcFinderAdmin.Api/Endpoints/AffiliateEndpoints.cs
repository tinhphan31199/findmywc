using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class AffiliateEndpoints
{
    private const string CategorySelectSql = """
        SELECT c.id AS Id,
               c.name AS Name,
               c.slug AS Slug,
               c.description AS Description,
               c.image_key AS ImageKey,
               c.display_order AS DisplayOrder,
               c.status AS Status,
               count(p.id)::int AS ProductCount,
               c.created_at AS CreatedAt,
               c.updated_at AS UpdatedAt
        FROM affiliate_categories c
        LEFT JOIN affiliate_products p ON p.category_id = c.id
        """;

    private const string ProviderSelectSql = """
        SELECT pr.id AS Id,
               pr.name AS Name,
               pr.slug AS Slug,
               pr.website_url AS WebsiteUrl,
               pr.allowed_domains AS AllowedDomains,
               pr.status AS Status,
               count(p.id)::int AS ProductCount,
               pr.created_at AS CreatedAt,
               pr.updated_at AS UpdatedAt
        FROM affiliate_providers pr
        LEFT JOIN affiliate_products p ON p.provider_id = pr.id
        """;

    private const string ProductSelectSql = """
        SELECT p.id AS Id,
               p.category_id AS CategoryId,
               c.name AS CategoryName,
               c.slug AS CategorySlug,
               p.provider_id AS ProviderId,
               pr.name AS ProviderName,
               p.name AS Name,
               p.slug AS Slug,
               p.short_description AS ShortDescription,
               p.description AS Description,
               p.image_key AS ImageKey,
               p.image_url AS ImageUrl,
               p.affiliate_url AS AffiliateUrl,
               p.price_original AS PriceOriginal,
               p.price_sale AS PriceSale,
               p.commission_rate AS CommissionRate,
               p.reason AS Reason,
               p.cta_label AS CtaLabel,
               p.featured AS Featured,
               p.display_order AS DisplayOrder,
               p.status AS Status,
               p.starts_at AS StartsAt,
               p.ends_at AS EndsAt,
               p.created_by AS CreatedBy,
               p.created_at AS CreatedAt,
               p.updated_at AS UpdatedAt,
               (SELECT count(*) FROM affiliate_events e
                 WHERE e.product_id = p.id AND e.event_type = 'VIEW') AS ViewCount,
               (SELECT count(*) FROM affiliate_events e
                 WHERE e.product_id = p.id AND e.event_type = 'CLICK') AS ClickCount
        FROM affiliate_products p
        JOIN affiliate_categories c ON c.id = p.category_id
        JOIN affiliate_providers pr ON pr.id = p.provider_id
        """;

    public static void MapAffiliateEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/affiliate");

        group.MapGet("/stats", GetStats).RequireAuthorization(Permissions.AffiliateRead);

        group.MapGet("/categories", ListCategories).RequireAuthorization(Permissions.AffiliateRead);
        group.MapPost("/categories", CreateCategory).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapPut("/categories/{id:guid}", UpdateCategory).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapDelete("/categories/{id:guid}", DeleteCategory).RequireAuthorization(Permissions.AffiliateDelete);

        group.MapGet("/providers", ListProviders).RequireAuthorization(Permissions.AffiliateRead);
        group.MapPost("/providers", CreateProvider).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapPut("/providers/{id:guid}", UpdateProvider).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapDelete("/providers/{id:guid}", DeleteProvider).RequireAuthorization(Permissions.AffiliateDelete);

        group.MapGet("/products", ListProducts).RequireAuthorization(Permissions.AffiliateRead);
        group.MapGet("/products/{id:guid}", GetProduct).RequireAuthorization(Permissions.AffiliateRead);
        group.MapPost("/products", CreateProduct).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapPut("/products/{id:guid}", UpdateProduct).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapDelete("/products/{id:guid}", DeleteProduct).RequireAuthorization(Permissions.AffiliateDelete);
    }

    private static async Task<IResult> GetStats(
        int? days,
        Database database,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var periodDays = days ?? 30;
        if (periodDays is < 1 or > 365)
        {
            throw ApiException.Unprocessable("Số ngày thống kê phải từ 1 đến 365.");
        }
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var since = now.AddDays(-periodDays);

        await using var connection = await database.OpenAsync(ct);
        var counts = await connection.QuerySingleAsync<StatsCountsRow>(new CommandDefinition(
            """
            SELECT
                (SELECT count(*) FROM affiliate_products) AS TotalProducts,
                (SELECT count(*) FROM affiliate_products WHERE status = 'ACTIVE') AS ActiveProducts,
                (SELECT count(*) FROM affiliate_products WHERE status = 'HIDDEN') AS HiddenProducts,
                (SELECT count(*) FROM affiliate_products
                  WHERE featured = true AND status = 'ACTIVE') AS FeaturedProducts,
                (SELECT count(*) FROM affiliate_categories) AS TotalCategories,
                (SELECT count(*) FROM affiliate_categories WHERE status = 'ACTIVE') AS ActiveCategories,
                (SELECT count(*) FROM affiliate_providers) AS TotalProviders,
                (SELECT count(*) FROM affiliate_providers WHERE status = 'ACTIVE') AS ActiveProviders,
                (SELECT count(*) FROM affiliate_events WHERE event_type = 'VIEW') AS TotalViews,
                (SELECT count(*) FROM affiliate_events WHERE event_type = 'CLICK') AS TotalClicks,
                (SELECT count(*) FROM affiliate_events
                  WHERE event_type = 'VIEW' AND created_at >= @Since) AS PeriodViews,
                (SELECT count(*) FROM affiliate_events
                  WHERE event_type = 'CLICK' AND created_at >= @Since) AS PeriodClicks
            """,
            new { Since = since },
            cancellationToken: ct));

        var topProducts = (await connection.QueryAsync<AffiliateTopProductDto>(new CommandDefinition(
            """
            SELECT p.id AS ProductId,
                   p.name AS Name,
                   p.slug AS Slug,
                   count(*) FILTER (WHERE e.event_type = 'VIEW') AS ViewCount,
                   count(*) FILTER (WHERE e.event_type = 'CLICK') AS ClickCount
            FROM affiliate_events e
            JOIN affiliate_products p ON p.id = e.product_id
            WHERE e.created_at >= @Since
            GROUP BY p.id, p.name, p.slug
            ORDER BY count(*) FILTER (WHERE e.event_type = 'CLICK') DESC,
                     count(*) FILTER (WHERE e.event_type = 'VIEW') DESC,
                     p.name ASC
            LIMIT 5
            """,
            new { Since = since },
            cancellationToken: ct))).ToList();
        foreach (var product in topProducts)
        {
            product.ClickThroughRate = ClickThroughRate(product.ViewCount, product.ClickCount);
        }

        return Results.Ok(new AffiliateStatsDto
        {
            Days = periodDays,
            TotalProducts = counts.TotalProducts,
            ActiveProducts = counts.ActiveProducts,
            HiddenProducts = counts.HiddenProducts,
            FeaturedProducts = counts.FeaturedProducts,
            TotalCategories = counts.TotalCategories,
            ActiveCategories = counts.ActiveCategories,
            TotalProviders = counts.TotalProviders,
            ActiveProviders = counts.ActiveProviders,
            TotalViews = counts.TotalViews,
            TotalClicks = counts.TotalClicks,
            PeriodViews = counts.PeriodViews,
            PeriodClicks = counts.PeriodClicks,
            PeriodClickThroughRate = ClickThroughRate(counts.PeriodViews, counts.PeriodClicks),
            TopProducts = topProducts,
        });
    }

    private static async Task<IResult> ListCategories(Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var items = await connection.QueryAsync<AffiliateCategoryDto>(new CommandDefinition(
            CategorySelectSql
                + " GROUP BY c.id ORDER BY c.display_order ASC, c.created_at ASC, c.id ASC",
            cancellationToken: ct));
        return Results.Ok(new { items = items.ToList() });
    }

    private static async Task<IResult> CreateCategory(
        HttpContext http,
        AffiliateCategoryWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = AffiliateValidation.NormalizeCreate(request);
        var id = Guid.NewGuid();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                INSERT INTO affiliate_categories (
                    id, slug, name, description, image_key, display_order, status,
                    created_at, updated_at
                )
                VALUES (
                    @Id, @Slug, @Name, @Description, @ImageKey, @DisplayOrder, @Status,
                    @Now, @Now
                )
                """,
                new
                {
                    Id = id,
                    input.Slug,
                    input.Name,
                    input.Description,
                    input.ImageKey,
                    input.DisplayOrder,
                    input.Status,
                    Now = now,
                },
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug danh mục đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.category.create",
            "affiliate_category",
            id.ToString(),
            $"Tạo danh mục tiếp thị {Describe(input.Name, id)}",
            new
            {
                id,
                input.Name,
                input.Slug,
                input.ImageKey,
                input.DisplayOrder,
                input.Status,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadCategoryAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy danh mục.");
        return Results.Created($"/api/admin/affiliate/categories/{id}", detail);
    }

    private static async Task<IResult> UpdateCategory(
        HttpContext http,
        Guid id,
        AffiliateCategoryWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_categories WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy danh mục.");
        var input = AffiliateValidation.NormalizeUpdate(
            request,
            new ExistingAffiliateCategoryState(existing.Slug ?? string.Empty, existing.Status ?? AffiliateRules.DefaultStatus));
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                UPDATE affiliate_categories
                SET slug = @Slug,
                    name = @Name,
                    description = @Description,
                    image_key = @ImageKey,
                    display_order = @DisplayOrder,
                    status = @Status,
                    updated_at = @Now
                WHERE id = @Id
                """,
                new
                {
                    Id = id,
                    input.Slug,
                    input.Name,
                    input.Description,
                    input.ImageKey,
                    input.DisplayOrder,
                    input.Status,
                    Now = now,
                },
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug danh mục đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.category.update",
            "affiliate_category",
            id.ToString(),
            $"Cập nhật danh mục tiếp thị {Describe(input.Name, id)}",
            new
            {
                before = new { existing.Name, existing.Slug, existing.Status },
                after = new
                {
                    input.Name,
                    input.Slug,
                    input.ImageKey,
                    input.DisplayOrder,
                    input.Status,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadCategoryAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy danh mục.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> DeleteCategory(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_categories WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy danh mục.");
        var productCount = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM affiliate_products WHERE category_id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        if (productCount > 0)
        {
            throw ApiException.Conflict("Danh mục còn sản phẩm, hãy chuyển hoặc xoá sản phẩm trước.");
        }
        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM affiliate_categories WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.category.delete",
            "affiliate_category",
            id.ToString(),
            $"Xoá danh mục tiếp thị {Describe(existing.Name, id)}",
            new { id, name = existing.Name, slug = existing.Slug },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private static async Task<IResult> ListProviders(Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var items = await connection.QueryAsync<AffiliateProviderDto>(new CommandDefinition(
            ProviderSelectSql
                + " GROUP BY pr.id ORDER BY pr.name ASC, pr.created_at ASC, pr.id ASC",
            cancellationToken: ct));
        return Results.Ok(new { items = items.ToList() });
    }

    private static async Task<IResult> CreateProvider(
        HttpContext http,
        AffiliateProviderWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = AffiliateValidation.NormalizeCreate(request);
        var id = Guid.NewGuid();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                INSERT INTO affiliate_providers (
                    id, slug, name, website_url, allowed_domains, status, created_at, updated_at
                )
                VALUES (
                    @Id, @Slug, @Name, @WebsiteUrl, @AllowedDomains, @Status, @Now, @Now
                )
                """,
                new
                {
                    Id = id,
                    input.Slug,
                    input.Name,
                    input.WebsiteUrl,
                    input.AllowedDomains,
                    input.Status,
                    Now = now,
                },
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug nhà cung cấp đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.provider.create",
            "affiliate_provider",
            id.ToString(),
            $"Tạo nhà cung cấp tiếp thị {Describe(input.Name, id)}",
            new
            {
                id,
                input.Name,
                input.Slug,
                input.WebsiteUrl,
                input.AllowedDomains,
                input.Status,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadProviderAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy nhà cung cấp.");
        return Results.Created($"/api/admin/affiliate/providers/{id}", detail);
    }

    private static async Task<IResult> UpdateProvider(
        HttpContext http,
        Guid id,
        AffiliateProviderWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_providers WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy nhà cung cấp.");
        var input = AffiliateValidation.NormalizeUpdate(
            request,
            new ExistingAffiliateProviderState(existing.Slug ?? string.Empty, existing.Status ?? AffiliateRules.DefaultStatus));
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                UPDATE affiliate_providers
                SET slug = @Slug,
                    name = @Name,
                    website_url = @WebsiteUrl,
                    allowed_domains = @AllowedDomains,
                    status = @Status,
                    updated_at = @Now
                WHERE id = @Id
                """,
                new
                {
                    Id = id,
                    input.Slug,
                    input.Name,
                    input.WebsiteUrl,
                    input.AllowedDomains,
                    input.Status,
                    Now = now,
                },
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug nhà cung cấp đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.provider.update",
            "affiliate_provider",
            id.ToString(),
            $"Cập nhật nhà cung cấp tiếp thị {Describe(input.Name, id)}",
            new
            {
                before = new { existing.Name, existing.Slug, existing.Status },
                after = new
                {
                    input.Name,
                    input.Slug,
                    input.WebsiteUrl,
                    input.AllowedDomains,
                    input.Status,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadProviderAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy nhà cung cấp.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> DeleteProvider(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_providers WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy nhà cung cấp.");
        var productCount = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM affiliate_products WHERE provider_id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        if (productCount > 0)
        {
            throw ApiException.Conflict("Nhà cung cấp còn sản phẩm, hãy chuyển hoặc xoá sản phẩm trước.");
        }
        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM affiliate_providers WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.provider.delete",
            "affiliate_provider",
            id.ToString(),
            $"Xoá nhà cung cấp tiếp thị {Describe(existing.Name, id)}",
            new { id, name = existing.Name, slug = existing.Slug },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private static async Task<IResult> ListProducts(
        string? q,
        string? status,
        Guid? categoryId,
        Guid? providerId,
        bool? featured,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var query = EndpointHelpers.Optional(q);
        var statusValue = ValidateOptionalStatus(status);
        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);

        var clauses = new List<string>();
        var parameters = new DynamicParameters();
        if (query is not null)
        {
            clauses.Add("(p.name ILIKE '%' || @Q || '%' OR p.slug ILIKE '%' || @Q || '%' OR p.short_description ILIKE '%' || @Q || '%' OR p.reason ILIKE '%' || @Q || '%')");
            parameters.Add("Q", query);
        }
        if (statusValue is not null)
        {
            clauses.Add("p.status = @Status");
            parameters.Add("Status", statusValue);
        }
        if (categoryId is not null && categoryId != Guid.Empty)
        {
            clauses.Add("p.category_id = @CategoryId");
            parameters.Add("CategoryId", categoryId.Value);
        }
        if (providerId is not null && providerId != Guid.Empty)
        {
            clauses.Add("p.provider_id = @ProviderId");
            parameters.Add("ProviderId", providerId.Value);
        }
        if (featured is not null)
        {
            clauses.Add("p.featured = @Featured");
            parameters.Add("Featured", featured.Value);
        }
        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM affiliate_products p" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var items = await connection.QueryAsync<AffiliateProductAdminDto>(new CommandDefinition(
            ProductSelectSql
                + whereSql
                + " ORDER BY p.updated_at DESC, p.created_at DESC, p.id ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct));

        return Results.Ok(new PagedResult<AffiliateProductAdminDto>(
            items.ToList(),
            total,
            normalizedPage,
            normalizedPageSize));
    }

    private static async Task<IResult> GetProduct(Guid id, Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var product = await LoadProductAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy sản phẩm tiếp thị.");
        return Results.Ok(product);
    }

    private static async Task<IResult> CreateProduct(
        HttpContext http,
        AffiliateProductWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var categoryId = AffiliateValidation.RequireId(request.CategoryId, "Danh mục sản phẩm");
        var providerId = AffiliateValidation.RequireId(request.ProviderId, "Nhà cung cấp");
        var id = Guid.NewGuid();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var createdBy = $"admin:{actor.Id}";

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await EnsureCategoryExistsAsync(connection, transaction, categoryId, ct);
        var allowedDomains = await LoadProviderDomainsAsync(connection, transaction, providerId, ct);
        var input = AffiliateValidation.NormalizeCreate(request, allowedDomains);
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                InsertProductSql,
                ProductParameters(input, id, now, createdBy),
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug sản phẩm đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.product.create",
            "affiliate_product",
            id.ToString(),
            $"Tạo sản phẩm tiếp thị {Describe(input.Name, id)}",
            new
            {
                id,
                input.Name,
                input.Slug,
                categoryId = input.CategoryId,
                providerId = input.ProviderId,
                input.Status,
                input.Featured,
                input.DisplayOrder,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadProductAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy sản phẩm tiếp thị.");
        return Results.Created($"/api/admin/affiliate/products/{id}", detail);
    }

    private static async Task<IResult> UpdateProduct(
        HttpContext http,
        Guid id,
        AffiliateProductWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var categoryId = AffiliateValidation.RequireId(request.CategoryId, "Danh mục sản phẩm");
        var providerId = AffiliateValidation.RequireId(request.ProviderId, "Nhà cung cấp");

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_products WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy sản phẩm tiếp thị.");
        await EnsureCategoryExistsAsync(connection, transaction, categoryId, ct);
        var allowedDomains = await LoadProviderDomainsAsync(connection, transaction, providerId, ct);
        var input = AffiliateValidation.NormalizeUpdate(
            request,
            allowedDomains,
            new ExistingAffiliateProductState(existing.Slug ?? string.Empty, existing.Status ?? AffiliateRules.DefaultStatus));
        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                UpdateProductSql,
                ProductParameters(input, id, now),
                transaction,
                cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug sản phẩm đã tồn tại.");
        }
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.product.update",
            "affiliate_product",
            id.ToString(),
            $"Cập nhật sản phẩm tiếp thị {Describe(input.Name, id)}",
            new
            {
                before = new { existing.Name, existing.Slug, existing.Status },
                after = new
                {
                    input.Name,
                    input.Slug,
                    categoryId = input.CategoryId,
                    providerId = input.ProviderId,
                    input.Status,
                    input.Featured,
                    input.DisplayOrder,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadProductAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy sản phẩm tiếp thị.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> DeleteProduct(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<SlugStatusRow>(new CommandDefinition(
            "SELECT name AS Name, slug AS Slug, status AS Status FROM affiliate_products WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy sản phẩm tiếp thị.");
        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM affiliate_products WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.product.delete",
            "affiliate_product",
            id.ToString(),
            $"Xoá sản phẩm tiếp thị {Describe(existing.Name, id)}",
            new { id, name = existing.Name, slug = existing.Slug },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private const string InsertProductSql = """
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

    private const string UpdateProductSql = """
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

    private static DynamicParameters ProductParameters(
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

    private static async Task EnsureCategoryExistsAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid categoryId,
        CancellationToken ct)
    {
        var exists = await connection.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM affiliate_categories WHERE id = @Id)",
            new { Id = categoryId },
            transaction,
            cancellationToken: ct));
        if (!exists)
        {
            throw ApiException.Unprocessable("Danh mục sản phẩm không tồn tại.");
        }
    }

    private static async Task<string> LoadProviderDomainsAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        Guid providerId,
        CancellationToken ct)
    {
        var domains = await connection.QuerySingleOrDefaultAsync<string?>(new CommandDefinition(
            "SELECT allowed_domains FROM affiliate_providers WHERE id = @Id",
            new { Id = providerId },
            transaction,
            cancellationToken: ct));
        if (domains is null)
        {
            throw ApiException.Unprocessable("Nhà cung cấp không tồn tại.");
        }
        return domains;
    }

    private static async Task<AffiliateCategoryDto?> LoadCategoryAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        return await connection.QuerySingleOrDefaultAsync<AffiliateCategoryDto>(new CommandDefinition(
            CategorySelectSql + " WHERE c.id = @Id GROUP BY c.id",
            new { Id = id },
            cancellationToken: ct));
    }

    private static async Task<AffiliateProviderDto?> LoadProviderAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        return await connection.QuerySingleOrDefaultAsync<AffiliateProviderDto>(new CommandDefinition(
            ProviderSelectSql + " WHERE pr.id = @Id GROUP BY pr.id",
            new { Id = id },
            cancellationToken: ct));
    }

    private static async Task<AffiliateProductAdminDto?> LoadProductAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        return await connection.QuerySingleOrDefaultAsync<AffiliateProductAdminDto>(new CommandDefinition(
            ProductSelectSql + " WHERE p.id = @Id",
            new { Id = id },
            cancellationToken: ct));
    }

    private static string? ValidateOptionalStatus(string? raw)
    {
        var value = DomainRules.NormalizeEnum(raw);
        if (value is null)
        {
            return null;
        }
        if (!AffiliateRules.Statuses.Contains(value, StringComparer.Ordinal))
        {
            throw ApiException.Unprocessable("Trạng thái sản phẩm không hợp lệ.");
        }
        return value;
    }

    private static decimal ClickThroughRate(long views, long clicks) =>
        views <= 0 ? 0m : decimal.Round(clicks * 100m / views, 2, MidpointRounding.AwayFromZero);

    private static string Describe(string? name, Guid id) =>
        string.IsNullOrWhiteSpace(name) ? id.ToString() : $"{name} ({id})";

    private sealed class SlugStatusRow
    {
        public string? Name { get; set; }
        public string? Slug { get; set; }
        public string? Status { get; set; }
    }

    private sealed class StatsCountsRow
    {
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
    }
}
