using System.Globalization;
using System.Text;
using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class ToiletsEndpoints
{
    private const long MaxCsvFileSizeBytes = 5 * 1024 * 1024;
    private const int MaxImportRows = 10000;

    internal const string ListSelectSql = """
        SELECT t.id AS Id,
               t.name AS Name,
               ST_Y(t.location::geometry) AS Latitude,
               ST_X(t.location::geometry) AS Longitude,
               t.address AS Address,
               t.ward AS Ward,
               t.landmarks AS Landmarks,
               t.toilet_type AS ToiletType,
               t.gender AS Gender,
               t.is_free AS IsFree,
               t.is_open_24h AS IsOpen24h,
               t.opening_hours AS OpeningHours,
               t.opening_time AS OpeningTime,
               t.closing_time AS ClosingTime,
               t.rating AS Rating,
               t.cleanliness_score AS CleanlinessScore,
               t.review_count AS ReviewCount,
               t.source AS Source,
               t.source_id AS SourceId,
               t.status AS Status,
               t.verification_status AS VerificationStatus,
               t.created_at AS CreatedAt,
               t.updated_at AS UpdatedAt,
               t.last_verified_at AS LastVerifiedAt,
               (SELECT count(*) FROM toilet_photos p
                WHERE p.toilet_id = t.id AND p.status = 'ACTIVE')::int AS ActivePhotoCount
        FROM toilets t
        """;

    private const string DetailSelectSql = """
        SELECT t.id AS Id,
               t.name AS Name,
               ST_Y(t.location::geometry) AS Latitude,
               ST_X(t.location::geometry) AS Longitude,
               t.address AS Address,
               t.ward AS Ward,
               t.landmarks AS Landmarks,
               t.content AS Content,
               t.toilet_type AS ToiletType,
               t.gender AS Gender,
               t.is_free AS IsFree,
               t.is_open_24h AS IsOpen24h,
               t.opening_hours AS OpeningHours,
               t.opening_time AS OpeningTime,
               t.closing_time AS ClosingTime,
               t.wheelchair AS Wheelchair,
               t.baby_changing AS BabyChanging,
               t.bidet AS Bidet,
               t.shower AS Shower,
               t.has_parking AS HasParking,
               t.source AS Source,
               t.source_id AS SourceId,
               t.status AS Status,
               t.verification_status AS VerificationStatus,
               t.rating AS Rating,
               t.cleanliness_score AS CleanlinessScore,
               t.review_count AS ReviewCount,
               t.created_at AS CreatedAt,
               t.updated_at AS UpdatedAt,
               t.last_verified_at AS LastVerifiedAt,
               t.created_by AS CreatedBy
        FROM toilets t
        WHERE t.id = @Id
        """;

    private const string ExportSelectSql = """
        SELECT t.id AS Id,
               t.name AS Name,
               ST_Y(t.location::geometry) AS Latitude,
               ST_X(t.location::geometry) AS Longitude,
               t.address AS Address,
               t.ward AS Ward,
               t.landmarks AS Landmarks,
               t.content AS Content,
               t.toilet_type AS ToiletType,
               t.gender AS Gender,
               t.is_free AS IsFree,
               t.is_open_24h AS IsOpen24h,
               t.opening_hours AS OpeningHours,
               t.opening_time AS OpeningTime,
               t.closing_time AS ClosingTime,
               t.wheelchair AS Wheelchair,
               t.baby_changing AS BabyChanging,
               t.bidet AS Bidet,
               t.shower AS Shower,
               t.has_parking AS HasParking,
               t.source AS Source,
               t.source_id AS SourceId,
               t.status AS Status,
               t.verification_status AS VerificationStatus,
               t.rating AS Rating,
               t.cleanliness_score AS CleanlinessScore,
               t.review_count AS ReviewCount
        FROM toilets t
        """;

    private const string InsertToiletSql = """
        INSERT INTO toilets (
            id, name, location, address, ward, landmarks, content, toilet_type, gender,
            is_free, is_open_24h, opening_hours, opening_time, closing_time,
            wheelchair, baby_changing, bidet, shower, has_parking, source, source_id,
            status, verification_status, rating, cleanliness_score, review_count,
            created_at, updated_at, created_by
        )
        VALUES (
            @Id, @Name, ST_SetSRID(ST_MakePoint(@Longitude, @Latitude), 4326)::geography,
            @Address, @Ward, @Landmarks, @Content, @ToiletType, @Gender,
            @IsFree, @IsOpen24h, @OpeningHours, @OpeningTime, @ClosingTime,
            @Wheelchair, @BabyChanging, @Bidet, @Shower, @HasParking, @Source, @SourceId,
            @Status, @VerificationStatus, @Rating, @CleanlinessScore, @ReviewCount,
            @Now, @Now, @CreatedBy
        )
        """;

    private const string UpdateToiletSql = """
        UPDATE toilets
        SET name = @Name,
            location = ST_SetSRID(ST_MakePoint(@Longitude, @Latitude), 4326)::geography,
            address = @Address,
            ward = @Ward,
            landmarks = @Landmarks,
            content = @Content,
            toilet_type = @ToiletType,
            gender = @Gender,
            is_free = @IsFree,
            is_open_24h = @IsOpen24h,
            opening_hours = @OpeningHours,
            opening_time = @OpeningTime,
            closing_time = @ClosingTime,
            wheelchair = @Wheelchair,
            baby_changing = @BabyChanging,
            bidet = @Bidet,
            shower = @Shower,
            has_parking = @HasParking,
            source = @Source,
            source_id = @SourceId,
            status = @Status,
            verification_status = @VerificationStatus,
            rating = @Rating,
            cleanliness_score = @CleanlinessScore,
            review_count = @ReviewCount,
            updated_at = @Now
        WHERE id = @Id
        """;

    public static void MapToiletsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/toilets");

        group.MapGet("", List).RequireAuthorization(Permissions.ToiletsRead);
        group.MapGet("/export", Export).RequireAuthorization(Permissions.ExportRun);
        group.MapPost("/import", Import).RequireAuthorization(Permissions.ImportRun).DisableAntiforgery();
        group.MapPost("/reindex", Reindex).RequireAuthorization(Permissions.ImportRun);
        group.MapGet("/{id:guid}", GetDetail).RequireAuthorization(Permissions.ToiletsRead);
        group.MapPost("", Create).RequireAuthorization(Permissions.ToiletsWrite);
        group.MapPut("/{id:guid}", Update).RequireAuthorization(Permissions.ToiletsWrite);
        group.MapDelete("/{id:guid}", Delete).RequireAuthorization(Permissions.ToiletsDelete);
        group.MapPost("/{id:guid}/status", ChangeStatus).RequireAuthorization(Permissions.ToiletsModerate);
    }

    private static async Task<IResult> List(
        string? q,
        string? status,
        string? verificationStatus,
        string? toiletType,
        string? gender,
        string? sort,
        string? order,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var filter = BuildFilter(q, status, verificationStatus, toiletType, gender);
        var (sortColumn, direction) = ResolveSort(sort, order);
        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM toilets t" + filter.WhereSql,
            filter.Parameters(),
            cancellationToken: ct));

        var listParameters = filter.Parameters();
        listParameters.Add("Limit", normalizedPageSize);
        listParameters.Add("Offset", offset);
        var items = await connection.QueryAsync<ToiletListItemDto>(new CommandDefinition(
            ListSelectSql
                + filter.WhereSql
                + $" ORDER BY {sortColumn} {direction} NULLS LAST, t.id ASC LIMIT @Limit OFFSET @Offset",
            listParameters,
            cancellationToken: ct));

        return Results.Ok(new PagedResult<ToiletListItemDto>(
            items.ToList(),
            total,
            normalizedPage,
            normalizedPageSize));
    }

    private static async Task<IResult> Export(
        string? q,
        string? status,
        string? verificationStatus,
        string? toiletType,
        string? gender,
        string? sort,
        string? order,
        Database database,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var filter = BuildFilter(q, status, verificationStatus, toiletType, gender);
        var (sortColumn, direction) = ResolveSort(sort, order);

        await using var connection = await database.OpenAsync(ct);
        var rows = await connection.QueryAsync<ToiletExportRow>(new CommandDefinition(
            ExportSelectSql
                + filter.WhereSql
                + $" ORDER BY {sortColumn} {direction} NULLS LAST, t.id ASC",
            filter.Parameters(),
            cancellationToken: ct));

        var csvRows = rows.Select(row => new WcCsvRow
        {
            Id = row.Id,
            Name = row.Name,
            Latitude = row.Latitude,
            Longitude = row.Longitude,
            Address = row.Address,
            Ward = row.Ward,
            Landmarks = row.Landmarks,
            Content = row.Content,
            ToiletType = row.ToiletType,
            Gender = row.Gender,
            IsFree = row.IsFree,
            IsOpen24h = row.IsOpen24h,
            OpeningHours = row.OpeningHours,
            OpeningTime = row.OpeningTime,
            ClosingTime = row.ClosingTime,
            Wheelchair = row.Wheelchair,
            BabyChanging = row.BabyChanging,
            Bidet = row.Bidet,
            Shower = row.Shower,
            HasParking = row.HasParking,
            Source = row.Source,
            SourceId = row.SourceId,
            Status = row.Status,
            VerificationStatus = row.VerificationStatus,
            Rating = row.Rating,
            CleanlinessScore = row.CleanlinessScore,
            ReviewCount = row.ReviewCount,
        }).ToList();

        var bytes = WcCsv.Export(csvRows);
        var fileName = $"wc-finder-toilets-{timeProvider.GetUtcNow().ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture)}.csv";
        return Results.File(bytes, "text/csv; charset=utf-8", fileName);
    }

    private static async Task<IResult> Import(
        HttpContext http,
        IFormFile? file,
        bool? dryRun,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var apply = dryRun == false;

        if (file is null)
        {
            throw ApiException.Unprocessable("Thiếu tệp CSV.");
        }
        if (file.Length == 0)
        {
            throw ApiException.Unprocessable("Tệp CSV rỗng.");
        }
        if (file.Length > MaxCsvFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Tệp quá lớn",
                "Tệp CSV tối đa 5MB.");
        }

        byte[] bytes;
        await using (var stream = file.OpenReadStream())
        {
            using var memory = new MemoryStream();
            await stream.CopyToAsync(memory, ct);
            bytes = memory.ToArray();
        }
        if (bytes.Length > MaxCsvFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Tệp quá lớn",
                "Tệp CSV tối đa 5MB.");
        }

        string text;
        try
        {
            text = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true)
                .GetString(bytes);
        }
        catch (DecoderFallbackException)
        {
            throw ApiException.Unprocessable("Tệp CSV phải được mã hoá UTF-8.");
        }

        var parsed = WcCsv.ParseFile(text, MaxImportRows);
        if (parsed.Errors.Count > 0)
        {
            if (apply)
            {
                throw ApiException.Unprocessable(BuildImportErrorDetail(parsed.Errors));
            }
            var errorPlan = WcCsv.BuildPlan(parsed, Array.Empty<ExistingWcRecord>());
            return Results.Ok(ToImportResult(errorPlan));
        }

        await using var connection = await database.OpenAsync(ct);
        if (!apply)
        {
            var existing = await LoadExistingWcAsync(connection, null, ct);
            var dryRunPlan = WcCsv.BuildPlan(parsed, existing);
            return Results.Ok(ToImportResult(dryRunPlan));
        }

        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existingApply = await LoadExistingWcAsync(connection, transaction, ct);
        var plan = WcCsv.BuildPlan(parsed, existingApply);
        if (!plan.IsValid)
        {
            throw ApiException.Unprocessable(BuildImportErrorDetail(plan.Errors));
        }

        var createdIds = await ApplyImportPlanAsync(connection, transaction, plan, actor, now, ct);
        var affectedIds = plan.Rows
            .Where(row => row.Operation == ImportOperation.Update && row.TargetId.HasValue)
            .Select(row => row.TargetId!.Value)
            .Concat(createdIds)
            .ToList();

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.import",
            "import",
            null,
            $"Nhập CSV WC: tạo {plan.Creates}, cập nhật {plan.Updates}",
            new { totalRows = plan.TotalRows, creates = plan.Creates, updates = plan.Updates },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletsChanged(affectedIds);
        return Results.Ok(ToImportResult(plan));
    }

    private static async Task<IResult> Reindex(
        HttpContext http,
        Database database,
        IOpenSearchClient openSearch,
        AuditService audit,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        OpenSearchSyncResult result;
        try
        {
            result = await openSearch.ReindexAllAsync(ct);
        }
        catch (OpenSearchSyncException ex) when (ex.Failure == OpenSearchSyncFailure.NotConfigured)
        {
            throw new ApiException(
                StatusCodes.Status503ServiceUnavailable,
                "OpenSearch chưa được cấu hình",
                "Máy chủ quản trị chưa cấu hình OpenSearch nên không thể đồng bộ chỉ mục tìm kiếm.");
        }
        catch (OpenSearchSyncException ex) when (ex.Failure == OpenSearchSyncFailure.Unavailable)
        {
            throw new ApiException(
                StatusCodes.Status502BadGateway,
                "Không thể đồng bộ OpenSearch",
                "OpenSearch không phản hồi hoặc trả về lỗi. Kiểm tra kết nối rồi thử lại.");
        }

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.reindex",
            "search_index",
            "toilets",
            $"Đồng bộ OpenSearch: {result.Indexed} WC trong {result.Batches} lô",
            new
            {
                indexed = result.Indexed,
                batches = result.Batches,
                syncedAt = result.SyncedAt,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(result);
    }

    private static async Task<IResult> GetDetail(Guid id, Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var detail = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy WC.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> Create(
        HttpContext http,
        ToiletWriteRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = ToiletValidation.NormalizeCreate(request);
        var id = Guid.NewGuid();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var createdBy = $"admin:{actor.Id}";

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var duplicates = (await connection.QueryAsync<DuplicateToiletRow>(new CommandDefinition(
            """
            SELECT t.id AS Id,
                   t.name AS Name,
                   t.address AS Address
            FROM toilets t
            WHERE t.status = 'ACTIVE'
              AND ST_DWithin(
                  t.location,
                  ST_SetSRID(ST_MakePoint(@Longitude, @Latitude), 4326)::geography,
                  30)
            ORDER BY ST_Distance(
                  t.location,
                  ST_SetSRID(ST_MakePoint(@Longitude, @Latitude), 4326)::geography) ASC
            LIMIT 5
            """,
            new { input.Longitude, input.Latitude },
            transaction,
            cancellationToken: ct))).ToList();
        if (duplicates.Count > 0)
        {
            var names = string.Join("; ", duplicates.Select(item =>
                string.IsNullOrWhiteSpace(item.Name)
                    ? item.Id.ToString()
                    : string.IsNullOrWhiteSpace(item.Address)
                        ? item.Name
                        : $"{item.Name} ({item.Address})"));
            throw ApiException.Conflict(
                $"Đã có WC đang hoạt động trong bán kính 30m: {names}. Kiểm tra trước khi tạo mới.");
        }
        await connection.ExecuteAsync(new CommandDefinition(
            InsertToiletSql,
            InsertParameters(input, id, now, createdBy),
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.create",
            "toilet",
            id.ToString(),
            $"Tạo WC {Describe(input.Name, id)}",
            new
            {
                id,
                name = input.Name,
                latitude = input.Latitude,
                longitude = input.Longitude,
                source = input.Source,
                sourceId = input.SourceId,
                status = input.Status,
                verificationStatus = input.VerificationStatus,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletChanged(id);
        var detail = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy WC.");
        return Results.Created($"/api/admin/toilets/{id}", detail);
    }

    private static async Task<IResult> Update(
        HttpContext http,
        Guid id,
        ToiletWriteRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ToiletGuardRow>(new CommandDefinition(
            """
            SELECT name AS Name,
                   source AS Source,
                   status AS Status,
                   verification_status AS VerificationStatus
            FROM toilets
            WHERE id = @Id
            FOR UPDATE
            """,
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy WC.");

        var state = new ExistingToiletState(
            existing.Source ?? DomainRules.DefaultSource,
            existing.Status ?? DomainRules.DefaultStatus,
            existing.VerificationStatus ?? DomainRules.DefaultVerificationStatus);
        var input = ToiletValidation.NormalizeUpdate(request, state);
        await connection.ExecuteAsync(new CommandDefinition(
            UpdateToiletSql,
            UpdateParameters(input, id, now),
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.update",
            "toilet",
            id.ToString(),
            $"Cập nhật WC {Describe(input.Name, id)}",
            new
            {
                before = new
                {
                    name = existing.Name,
                    source = existing.Source,
                    status = existing.Status,
                    verificationStatus = existing.VerificationStatus,
                },
                after = new
                {
                    name = input.Name,
                    source = input.Source,
                    status = input.Status,
                    verificationStatus = input.VerificationStatus,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletChanged(id);
        var detail = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy WC.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> Delete(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ToiletGuardRow>(new CommandDefinition(
            "SELECT name AS Name FROM toilets WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy WC.");
        var photoUrls = (await connection.QueryAsync<string>(new CommandDefinition(
            "SELECT url FROM toilet_photos WHERE toilet_id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct))).ToList();

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM toilets WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.delete",
            "toilet",
            id.ToString(),
            $"Xoá WC {Describe(existing.Name, id)}",
            new { id, name = existing.Name, photoCount = photoUrls.Count },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletDeleted(id, photoUrls);
        return Results.NoContent();
    }

    private static async Task<IResult> ChangeStatus(
        HttpContext http,
        Guid id,
        ToiletStatusRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var (requestedStatus, requestedVerification) = ToiletValidation.ValidateStatusChange(request);
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ToiletGuardRow>(new CommandDefinition(
            """
            SELECT name AS Name,
                   status AS Status,
                   verification_status AS VerificationStatus
            FROM toilets
            WHERE id = @Id
            FOR UPDATE
            """,
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy WC.");

        var status = requestedStatus ?? existing.Status ?? DomainRules.DefaultStatus;
        var verification = requestedVerification
            ?? existing.VerificationStatus
            ?? DomainRules.DefaultVerificationStatus;

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE toilets
            SET status = @Status, verification_status = @VerificationStatus, updated_at = @Now
            WHERE id = @Id
            """,
            new { Id = id, Status = status, VerificationStatus = verification, Now = now },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "toilet.status",
            "toilet",
            id.ToString(),
            $"Cập nhật trạng thái WC {Describe(existing.Name, id)}",
            new
            {
                before = new
                {
                    status = existing.Status,
                    verificationStatus = existing.VerificationStatus,
                },
                after = new { status, verificationStatus = verification },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletChanged(id);
        return Results.Ok(new ToiletStatusResponse(id, status, verification));
    }

    private static async Task<ToiletDetailDto?> LoadDetailAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var detail = await connection.QuerySingleOrDefaultAsync<ToiletDetailDto>(new CommandDefinition(
            DetailSelectSql,
            new { Id = id },
            cancellationToken: ct));
        if (detail is null)
        {
            return null;
        }

        var photos = (await connection.QueryAsync<ToiletPhotoDto>(new CommandDefinition(
            """
            SELECT id AS Id,
                   toilet_id AS ToiletId,
                   user_id AS UserId,
                   url AS Url,
                   thumbnail_url AS ThumbnailUrl,
                   review_id AS ReviewId,
                   status AS Status,
                   created_at AS CreatedAt
            FROM toilet_photos
            WHERE toilet_id = @Id
            ORDER BY created_at DESC, id ASC
            """,
            new { Id = id },
            cancellationToken: ct))).ToList();

        var reviews = (await connection.QueryAsync<ReviewDto>(new CommandDefinition(
            """
            SELECT r.id AS Id,
                   r.toilet_id AS ToiletId,
                   r.user_id AS UserId,
                   u.name AS UserName,
                   r.rating AS Rating,
                   r.cleanliness AS Cleanliness,
                   r.comment AS Comment,
                   r.visited_at AS VisitedAt,
                   r.created_at AS CreatedAt
            FROM reviews r
            LEFT JOIN users u ON u.id::text = lower(r.user_id)
            WHERE r.toilet_id = @Id
            ORDER BY r.created_at DESC, r.id ASC
            """,
            new { Id = id },
            cancellationToken: ct))).ToList();
        var reviewPhotos = photos
            .Where(photo => photo.ReviewId.HasValue && photo.Status == "ACTIVE")
            .GroupBy(photo => photo.ReviewId!.Value)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyList<ToiletPhotoDto>)group.ToList());
        foreach (var review in reviews)
        {
            review.ToiletName = detail.Name;
            review.UserName = UserDisplay.Resolve(review.UserId, review.UserName);
            review.Photos = reviewPhotos.TryGetValue(review.Id, out var photosForReview)
                ? photosForReview
                : [];
        }

        var reports = (await connection.QueryAsync<ReportDto>(new CommandDefinition(
            """
            SELECT r.id AS Id,
                   r.toilet_id AS ToiletId,
                   t.name AS ToiletName,
                   t.address AS ToiletAddress,
                   r.user_id AS UserId,
                   u.name AS UserName,
                   r.type AS Type,
                   r.comment AS Comment,
                   r.status AS Status,
                   r.created_at AS CreatedAt
            FROM reports r
            JOIN toilets t ON t.id = r.toilet_id
            LEFT JOIN users u ON u.id::text = lower(r.user_id)
            WHERE r.toilet_id = @Id
            ORDER BY r.created_at DESC, r.id ASC
            """,
            new { Id = id },
            cancellationToken: ct))).ToList();
        foreach (var report in reports)
        {
            report.UserName = UserDisplay.Resolve(report.UserId, report.UserName);
        }

        detail.Photos = photos;
        detail.Reviews = reviews;
        detail.Reports = reports;
        detail.ActivePhotoCount = photos.Count(photo => photo.Status == "ACTIVE");
        return detail;
    }

    private static ToiletFilter BuildFilter(
        string? q,
        string? status,
        string? verificationStatus,
        string? toiletType,
        string? gender)
    {
        var query = EndpointHelpers.Optional(q);
        var statusValue = ValidateOptionalEnum(status, "Trạng thái WC", DomainRules.IsValidToiletStatus);
        var verificationValue = ValidateOptionalEnum(
            verificationStatus,
            "Trạng thái kiểm duyệt",
            DomainRules.IsValidVerificationStatus);
        var toiletTypeValue = ValidateOptionalEnum(toiletType, "Loại WC", DomainRules.IsValidToiletType);
        var genderValue = ValidateOptionalEnum(gender, "Giới tính", DomainRules.IsValidGender);

        var clauses = new List<string>();
        if (query is not null)
        {
            clauses.Add("(t.name ILIKE '%' || @Q || '%' OR t.address ILIKE '%' || @Q || '%' OR t.ward ILIKE '%' || @Q || '%' OR t.landmarks ILIKE '%' || @Q || '%' OR t.source_id ILIKE '%' || @Q || '%')");
        }
        if (statusValue is not null)
        {
            clauses.Add("t.status = @Status");
        }
        if (verificationValue is not null)
        {
            clauses.Add("t.verification_status = @VerificationStatus");
        }
        if (toiletTypeValue is not null)
        {
            clauses.Add("UPPER(t.toilet_type) = @ToiletType");
        }
        if (genderValue is not null)
        {
            clauses.Add("UPPER(t.gender) = @Gender");
        }

        var where = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);
        return new ToiletFilter
        {
            WhereSql = where,
            Query = query,
            Status = statusValue,
            VerificationStatus = verificationValue,
            ToiletType = toiletTypeValue,
            Gender = genderValue,
        };
    }

    private static string? ValidateOptionalEnum(string? raw, string label, Func<string?, bool> validator)
    {
        var value = DomainRules.NormalizeEnum(raw);
        if (value is null)
        {
            return null;
        }
        if (!validator(value))
        {
            throw ApiException.Unprocessable($"{label} không hợp lệ.");
        }
        return value;
    }

    private static (string SortColumn, string Direction) ResolveSort(string? sort, string? order)
    {
        var normalizedSort = (sort ?? "updatedAt").Trim().ToLowerInvariant().Replace("_", string.Empty).Replace("-", string.Empty);
        var sortColumn = normalizedSort switch
        {
            "updatedat" => "COALESCE(t.updated_at, t.created_at)",
            "createdat" => "t.created_at",
            "name" => "t.name",
            "rating" => "t.rating",
            "reviewcount" => "t.review_count",
            _ => throw ApiException.Unprocessable("Trường sắp xếp không hợp lệ."),
        };
        var normalizedOrder = (order ?? "desc").Trim().ToLowerInvariant();
        var direction = normalizedOrder switch
        {
            "asc" or "ascending" => "ASC",
            "desc" or "descending" => "DESC",
            _ => throw ApiException.Unprocessable("Thứ tự sắp xếp không hợp lệ."),
        };
        return (sortColumn, direction);
    }

    private static async Task<List<ExistingWcRecord>> LoadExistingWcAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction? transaction,
        CancellationToken ct)
    {
        var rows = await connection.QueryAsync<ExistingWcRow>(new CommandDefinition(
            """
            SELECT id AS Id,
                   source AS Source,
                   source_id AS SourceId,
                   status AS Status,
                   verification_status AS VerificationStatus
            FROM toilets
            """,
            transaction: transaction,
            cancellationToken: ct));
        return rows
            .Select(row => new ExistingWcRecord(
                row.Id,
                row.Source,
                row.SourceId,
                row.Status,
                row.VerificationStatus))
            .ToList();
    }

    private static async Task<List<Guid>> ApplyImportPlanAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        ImportPlan plan,
        AdminAccount actor,
        DateTime now,
        CancellationToken ct)
    {
        var createdIds = new List<Guid>();
        foreach (var row in plan.Rows)
        {
            var input = ToInput(row.Values);
            if (row.Operation == ImportOperation.Create)
            {
                var id = Guid.NewGuid();
                createdIds.Add(id);
                await connection.ExecuteAsync(new CommandDefinition(
                    InsertToiletSql,
                    InsertParameters(input, id, now, $"admin:{actor.Id}"),
                    transaction,
                    cancellationToken: ct));
            }
            else
            {
                var targetId = row.TargetId
                    ?? throw new InvalidOperationException("Dòng cập nhật thiếu TargetId.");
                var affected = await connection.ExecuteAsync(new CommandDefinition(
                    UpdateToiletSql,
                    UpdateParameters(input, targetId, now),
                    transaction,
                    cancellationToken: ct));
                if (affected == 0)
                {
                    throw ApiException.Conflict("WC cần cập nhật không còn tồn tại.");
                }
            }
        }
        return createdIds;
    }

    private static NormalizedToiletInput ToInput(WcCsvRow row) => new()
    {
        Name = row.Name,
        Address = row.Address,
        Ward = row.Ward,
        Landmarks = row.Landmarks,
        Content = row.Content,
        Latitude = row.Latitude ?? 0,
        Longitude = row.Longitude ?? 0,
        ToiletType = row.ToiletType,
        Gender = row.Gender,
        IsFree = row.IsFree,
        IsOpen24h = row.IsOpen24h,
        OpeningHours = row.OpeningHours,
        OpeningTime = row.OpeningTime,
        ClosingTime = row.ClosingTime,
        Wheelchair = row.Wheelchair,
        BabyChanging = row.BabyChanging,
        Bidet = row.Bidet,
        Shower = row.Shower,
        Source = row.Source ?? DomainRules.DefaultSource,
        SourceId = row.SourceId,
        Status = row.Status ?? DomainRules.DefaultStatus,
        VerificationStatus = row.VerificationStatus ?? DomainRules.DefaultVerificationStatus,
        Rating = row.Rating,
        CleanlinessScore = row.CleanlinessScore,
        ReviewCount = row.ReviewCount ?? 0,
    };

    private static DynamicParameters CoreParameters(NormalizedToiletInput input)
    {
        var parameters = new DynamicParameters();
        parameters.Add("Name", input.Name);
        parameters.Add("Address", input.Address);
        parameters.Add("Ward", input.Ward);
        parameters.Add("Landmarks", input.Landmarks);
        parameters.Add("Content", input.Content);
        parameters.Add("Latitude", input.Latitude);
        parameters.Add("Longitude", input.Longitude);
        parameters.Add("ToiletType", input.ToiletType);
        parameters.Add("Gender", input.Gender);
        parameters.Add("IsFree", input.IsFree);
        parameters.Add("IsOpen24h", input.IsOpen24h);
        parameters.Add("OpeningHours", input.OpeningHours);
        parameters.Add("OpeningTime", input.OpeningTime);
        parameters.Add("ClosingTime", input.ClosingTime);
        parameters.Add("Wheelchair", input.Wheelchair);
        parameters.Add("BabyChanging", input.BabyChanging);
        parameters.Add("Bidet", input.Bidet);
        parameters.Add("Shower", input.Shower);
        parameters.Add("HasParking", input.HasParking);
        parameters.Add("Source", input.Source);
        parameters.Add("SourceId", input.SourceId);
        parameters.Add("Status", input.Status);
        parameters.Add("VerificationStatus", input.VerificationStatus);
        parameters.Add("Rating", input.Rating);
        parameters.Add("CleanlinessScore", input.CleanlinessScore);
        parameters.Add("ReviewCount", input.ReviewCount);
        return parameters;
    }

    private static DynamicParameters InsertParameters(
        NormalizedToiletInput input,
        Guid id,
        DateTime now,
        string createdBy)
    {
        var parameters = CoreParameters(input);
        parameters.Add("Id", id);
        parameters.Add("Now", now);
        parameters.Add("CreatedBy", createdBy);
        return parameters;
    }

    private static DynamicParameters UpdateParameters(NormalizedToiletInput input, Guid id, DateTime now)
    {
        var parameters = CoreParameters(input);
        parameters.Add("Id", id);
        parameters.Add("Now", now);
        return parameters;
    }

    private static ImportResultDto ToImportResult(ImportPlan plan)
    {
        return new ImportResultDto(
            plan.TotalRows,
            plan.Creates,
            plan.Updates,
            plan.Errors.Select(error => new ImportErrorDto(error.Row, error.Field, error.Message)).ToList());
    }

    private static string BuildImportErrorDetail(IReadOnlyList<CsvError> errors)
    {
        var first = errors[0];
        var field = first.Field is null ? string.Empty : $" ({first.Field})";
        return $"Tệp CSV có {errors.Count} lỗi. Dòng {first.Row}{field}: {first.Message}";
    }

    private static string Describe(string? name, Guid id) =>
        string.IsNullOrWhiteSpace(name) ? id.ToString() : $"{name} ({id})";

    private sealed class ToiletFilter
    {
        public string WhereSql { get; init; } = string.Empty;
        public string? Query { get; init; }
        public string? Status { get; init; }
        public string? VerificationStatus { get; init; }
        public string? ToiletType { get; init; }
        public string? Gender { get; init; }

        public DynamicParameters Parameters()
        {
            var parameters = new DynamicParameters();
            if (Query is not null)
            {
                parameters.Add("Q", Query);
            }
            if (Status is not null)
            {
                parameters.Add("Status", Status);
            }
            if (VerificationStatus is not null)
            {
                parameters.Add("VerificationStatus", VerificationStatus);
            }
            if (ToiletType is not null)
            {
                parameters.Add("ToiletType", ToiletType);
            }
            if (Gender is not null)
            {
                parameters.Add("Gender", Gender);
            }
            return parameters;
        }
    }

    private sealed class ToiletGuardRow
    {
        public string? Name { get; set; }
        public string? Source { get; set; }
        public string? Status { get; set; }
        public string? VerificationStatus { get; set; }
    }

    private sealed class ExistingWcRow
    {
        public Guid Id { get; set; }
        public string? Source { get; set; }
        public string? SourceId { get; set; }
        public string? Status { get; set; }
        public string? VerificationStatus { get; set; }
    }

    private sealed class ToiletExportRow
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
    }

internal sealed class DuplicateToiletRow
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public string? Address { get; set; }
}

}
