using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class ReportsEndpoints
{
    private const string SelectSql = """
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
        """;

    public static void MapReportsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/reports");
        group.MapGet("", List).RequireAuthorization(Permissions.ReportsRead);
        group.MapPatch("/{id:guid}", Update).RequireAuthorization(Permissions.ReportsWrite);
    }

    private static async Task<IResult> List(
        string? status,
        string? type,
        string? toiletId,
        string? q,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var parameters = new DynamicParameters();
        var clauses = new List<string>();

        var statusValue = ValidateOptionalEnum(status, "Trạng thái báo cáo", DomainRules.IsValidReportStatus);
        if (statusValue is not null)
        {
            clauses.Add("r.status = @Status");
            parameters.Add("Status", statusValue);
        }

        var typeValue = ValidateOptionalEnum(type, "Loại báo cáo", DomainRules.IsValidReportType);
        if (typeValue is not null)
        {
            clauses.Add("r.type = @Type");
            parameters.Add("Type", typeValue);
        }

        if (EndpointHelpers.Optional(toiletId) is { } rawToiletId)
        {
            if (!Guid.TryParse(rawToiletId, out var parsedToiletId))
            {
                throw ApiException.Unprocessable("WC không hợp lệ.");
            }
            clauses.Add("r.toilet_id = @ToiletId");
            parameters.Add("ToiletId", parsedToiletId);
        }

        if (EndpointHelpers.Optional(q) is { } query)
        {
            clauses.Add("""
                (t.name ILIKE '%' || @Q || '%'
                 OR t.address ILIKE '%' || @Q || '%'
                 OR r.comment ILIKE '%' || @Q || '%'
                 OR r.user_id ILIKE '%' || @Q || '%'
                 OR u.name ILIKE '%' || @Q || '%')
                """);
            parameters.Add("Q", query);
        }

        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);
        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM reports r JOIN toilets t ON t.id = r.toilet_id LEFT JOIN users u ON u.id::text = lower(r.user_id)" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var items = (await connection.QueryAsync<ReportDto>(new CommandDefinition(
            SelectSql + whereSql + " ORDER BY r.created_at DESC, r.id ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct))).ToList();
        foreach (var item in items)
        {
            item.UserName = UserDisplay.Resolve(item.UserId, item.UserName);
        }

        return Results.Ok(new PagedResult<ReportDto>(items, total, normalizedPage, normalizedPageSize));
    }

    private static async Task<IResult> Update(
        HttpContext http,
        Guid id,
        ReportStatusUpdateRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var status = ValidateOptionalEnum(request.Status, "Trạng thái báo cáo", DomainRules.IsValidReportStatus);
        var toiletStatus = ValidateOptionalEnum(
            request.ToiletStatus,
            "Trạng thái WC",
            DomainRules.IsValidToiletStatus);
        var verificationStatus = ValidateOptionalEnum(
            request.VerificationStatus,
            "Trạng thái kiểm duyệt",
            DomainRules.IsValidVerificationStatus);
        var note = EndpointHelpers.Optional(request.Note);
        if (note is { Length: > 2000 })
        {
            throw ApiException.Unprocessable("Ghi chú tối đa 2000 ký tự.");
        }
        if (status is null && toiletStatus is null && verificationStatus is null && note is null)
        {
            throw ApiException.Unprocessable("Cần chọn trạng thái báo cáo hoặc trạng thái WC để cập nhật.");
        }

        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ReportGuardRow>(new CommandDefinition(
            """
            SELECT r.id AS Id,
                   r.toilet_id AS ToiletId,
                   r.type AS Type,
                   r.status AS Status,
                   t.name AS ToiletName,
                   t.status AS ToiletStatus,
                   t.verification_status AS ToiletVerificationStatus
            FROM reports r
            JOIN toilets t ON t.id = r.toilet_id
            WHERE r.id = @Id
            FOR UPDATE OF r, t
            """,
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy báo cáo.");

        var newReportStatus = status ?? existing.Status;
        var newToiletStatus = toiletStatus ?? existing.ToiletStatus ?? DomainRules.DefaultStatus;
        var newVerificationStatus = verificationStatus
            ?? existing.ToiletVerificationStatus
            ?? DomainRules.DefaultVerificationStatus;
        var reportChanged = !string.Equals(newReportStatus, existing.Status, StringComparison.Ordinal);
        var toiletChanged = !string.Equals(newToiletStatus, existing.ToiletStatus, StringComparison.Ordinal)
            || !string.Equals(newVerificationStatus, existing.ToiletVerificationStatus, StringComparison.Ordinal);

        if (reportChanged)
        {
            await connection.ExecuteAsync(new CommandDefinition(
                "UPDATE reports SET status = @Status WHERE id = @Id",
                new { Id = id, Status = newReportStatus },
                transaction,
                cancellationToken: ct));
        }
        if (toiletChanged)
        {
            await connection.ExecuteAsync(new CommandDefinition(
                """
                UPDATE toilets
                SET status = @Status,
                    verification_status = @VerificationStatus,
                    updated_at = @Now
                WHERE id = @Id
                """,
                new
                {
                    Id = existing.ToiletId,
                    Status = newToiletStatus,
                    VerificationStatus = newVerificationStatus,
                    Now = now,
                },
                transaction,
                cancellationToken: ct));
        }

        var toiletSummary = toiletChanged
            ? $", WC {existing.ToiletStatus}/{existing.ToiletVerificationStatus} → {newToiletStatus}/{newVerificationStatus}"
            : string.Empty;
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "report.status",
            "report",
            id.ToString(),
            $"Cập nhật báo cáo {existing.Type} của WC {existing.ToiletName ?? existing.ToiletId.ToString()}: {existing.Status} → {newReportStatus}{toiletSummary}",
            new
            {
                toiletId = existing.ToiletId,
                type = existing.Type,
                before = existing.Status,
                after = newReportStatus,
                note,
                toilet = new
                {
                    before = new
                    {
                        status = existing.ToiletStatus,
                        verificationStatus = existing.ToiletVerificationStatus,
                    },
                    after = new
                    {
                        status = newToiletStatus,
                        verificationStatus = newVerificationStatus,
                    },
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        if (toiletChanged)
        {
            sideEffects.ToiletChanged(existing.ToiletId);
        }
        var updated = await LoadAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy báo cáo.");
        return Results.Ok(updated);
    }

    private static async Task<ReportDto?> LoadAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        var report = await connection.QuerySingleOrDefaultAsync<ReportDto>(new CommandDefinition(
            SelectSql + " WHERE r.id = @Id",
            new { Id = id },
            cancellationToken: ct));
        if (report is not null)
        {
            report.UserName = UserDisplay.Resolve(report.UserId, report.UserName);
        }
        return report;
    }

    private static string? ValidateOptionalEnum(
        string? raw,
        string label,
        Func<string?, bool> validator)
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

    private sealed class ReportGuardRow
    {
        public Guid Id { get; set; }
        public Guid ToiletId { get; set; }
        public string Type { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string? ToiletName { get; set; }
        public string? ToiletStatus { get; set; }
        public string? ToiletVerificationStatus { get; set; }
    }
}
