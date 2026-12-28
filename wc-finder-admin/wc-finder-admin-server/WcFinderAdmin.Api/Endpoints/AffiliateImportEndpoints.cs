using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class AffiliateImportEndpoints
{
    private const long MaxImportFileSizeBytes = AffiliateProductExcel.MaxFileSizeBytes;
    private const string TemplateFileName = "wc-finder-affiliate-products-template.xlsx";
    private const string ExcelContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private const string CategoriesSql = """
        SELECT id AS Id, slug AS Slug, name AS Name, status AS Status
        FROM affiliate_categories
        ORDER BY display_order ASC, created_at ASC, id ASC
        """;

    private const string ProvidersSql = """
        SELECT id AS Id, slug AS Slug, name AS Name, allowed_domains AS AllowedDomains, status AS Status
        FROM affiliate_providers
        ORDER BY name ASC, created_at ASC, id ASC
        """;

    private const string ExistingProductsSql = """
        SELECT id AS Id, slug AS Slug, status AS Status
        FROM affiliate_products
        ORDER BY id ASC
        """;

    private const string TemplateProductsSql = """
        SELECT p.id AS Id,
               c.slug AS CategorySlug,
               pr.slug AS ProviderSlug,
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
               p.ends_at AS EndsAt
        FROM affiliate_products p
        JOIN affiliate_categories c ON c.id = p.category_id
        JOIN affiliate_providers pr ON pr.id = p.provider_id
        ORDER BY p.name ASC, p.id ASC
        """;

    public static void MapAffiliateImportEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/affiliate/products");
        group.MapGet("/import-template", DownloadTemplate).RequireAuthorization(Permissions.AffiliateWrite);
        group.MapPost("/import", Import).RequireAuthorization(Permissions.AffiliateWrite).DisableAntiforgery();
    }

    private static async Task<IResult> DownloadTemplate(Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var categories = (await connection.QueryAsync<AffiliateImportCategory>(new CommandDefinition(
            CategoriesSql,
            cancellationToken: ct))).ToList();
        var providers = (await connection.QueryAsync<AffiliateImportProvider>(new CommandDefinition(
            ProvidersSql,
            cancellationToken: ct))).ToList();
        var products = (await connection.QueryAsync<AffiliateTemplateProduct>(new CommandDefinition(
            TemplateProductsSql,
            cancellationToken: ct))).ToList();
        var bytes = AffiliateProductExcel.BuildTemplate(categories, providers, products);
        return Results.File(bytes, ExcelContentType, TemplateFileName);
    }

    private static async Task<IResult> Import(
        HttpContext http,
        IFormFile? file,
        bool? dryRun,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var apply = dryRun == false;

        if (file is null)
        {
            throw ApiException.Unprocessable("Thiếu tệp Excel.");
        }
        if (file.Length == 0)
        {
            throw ApiException.Unprocessable("Tệp Excel rỗng.");
        }
        if (file.Length > MaxImportFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Tệp quá lớn",
                "Tệp Excel tối đa 5MB.");
        }
        if (!file.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
        {
            throw ApiException.Unprocessable("Chỉ hỗ trợ tệp Excel định dạng .xlsx.");
        }

        byte[] bytes;
        await using (var stream = file.OpenReadStream())
        {
            using var memory = new MemoryStream();
            await stream.CopyToAsync(memory, ct);
            bytes = memory.ToArray();
        }
        if (bytes.Length > MaxImportFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Tệp quá lớn",
                "Tệp Excel tối đa 5MB.");
        }

        var parsed = AffiliateProductExcel.ParseFile(bytes, AffiliateProductExcel.MaxRows);
        if (parsed.Errors.Count > 0)
        {
            if (apply)
            {
                throw ApiException.Unprocessable(BuildImportErrorDetail(parsed.Errors));
            }
            var errorPlan = AffiliateProductExcel.BuildPlan(
                parsed,
                Array.Empty<AffiliateImportCategory>(),
                Array.Empty<AffiliateImportProvider>(),
                Array.Empty<ExistingAffiliateProductRecord>());
            return Results.Ok(ToImportResult(errorPlan));
        }

        await using var connection = await database.OpenAsync(ct);
        if (!apply)
        {
            var categories = await LoadCategoriesAsync(connection, null, ct);
            var providers = await LoadProvidersAsync(connection, null, ct);
            var existing = await LoadExistingProductsAsync(connection, null, lockRows: false, ct);
            var dryRunPlan = AffiliateProductExcel.BuildPlan(parsed, categories, providers, existing);
            return Results.Ok(ToImportResult(dryRunPlan));
        }

        await using var transaction = await connection.BeginTransactionAsync(ct);
        var applyCategories = await LoadCategoriesAsync(connection, transaction, ct);
        var applyProviders = await LoadProvidersAsync(connection, transaction, ct);
        var applyExisting = await LoadExistingProductsAsync(connection, transaction, lockRows: true, ct);
        var plan = AffiliateProductExcel.BuildPlan(parsed, applyCategories, applyProviders, applyExisting);
        if (!plan.IsValid)
        {
            throw ApiException.Unprocessable(BuildImportErrorDetail(plan.Errors));
        }

        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var createdBy = $"admin:{actor.Id}";
        try
        {
            foreach (var row in plan.Rows)
            {
                if (row.Operation == AffiliateProductImportOperation.Create)
                {
                    await connection.ExecuteAsync(new CommandDefinition(
                        AffiliateProductSql.Insert,
                        AffiliateProductSql.Parameters(row.Input, row.TargetId, now, createdBy),
                        transaction,
                        cancellationToken: ct));
                }
                else
                {
                    await connection.ExecuteAsync(new CommandDefinition(
                        AffiliateProductSql.Update,
                        AffiliateProductSql.Parameters(row.Input, row.TargetId, now),
                        transaction,
                        cancellationToken: ct));
                }
            }
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw ApiException.Conflict("Slug sản phẩm đã tồn tại.");
        }

        var fileName = Path.GetFileName(file.FileName);
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "affiliate.product.import",
            "import",
            null,
            $"Nhập Excel sản phẩm tiếp thị: tạo {plan.Creates}, cập nhật {plan.Updates}",
            new
            {
                totalRows = plan.TotalRows,
                creates = plan.Creates,
                updates = plan.Updates,
                fileName,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(ToImportResult(plan));
    }

    private static async Task<List<AffiliateImportCategory>> LoadCategoriesAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction? transaction,
        CancellationToken ct) =>
        (await connection.QueryAsync<AffiliateImportCategory>(new CommandDefinition(
            CategoriesSql,
            transaction: transaction,
            cancellationToken: ct))).ToList();

    private static async Task<List<AffiliateImportProvider>> LoadProvidersAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction? transaction,
        CancellationToken ct) =>
        (await connection.QueryAsync<AffiliateImportProvider>(new CommandDefinition(
            ProvidersSql,
            transaction: transaction,
            cancellationToken: ct))).ToList();

    private static async Task<List<ExistingAffiliateProductRecord>> LoadExistingProductsAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction? transaction,
        bool lockRows,
        CancellationToken ct)
    {
        var sql = lockRows ? ExistingProductsSql + " FOR UPDATE" : ExistingProductsSql;
        return (await connection.QueryAsync<ExistingAffiliateProductRecord>(new CommandDefinition(
            sql,
            transaction: transaction,
            cancellationToken: ct))).ToList();
    }

    private static ImportResultDto ToImportResult(AffiliateProductImportPlan plan) =>
        new(
            plan.TotalRows,
            plan.Creates,
            plan.Updates,
            plan.Errors.Select(error => new ImportErrorDto(error.Row, error.Field, error.Message)).ToList());

    private static string BuildImportErrorDetail(IReadOnlyList<AffiliateProductImportError> errors)
    {
        var first = errors[0];
        var field = string.IsNullOrEmpty(first.Field) ? string.Empty : $" ({first.Field})";
        return $"Tệp Excel có {errors.Count} lỗi. Dòng {first.Row}{field}: {first.Message}";
    }
}
