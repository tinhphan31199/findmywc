using System.Text.Json;
using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Endpoints;

public static class AuditEndpoints
{
    private const string SelectSql = """
        SELECT id AS Id,
               admin_user_id AS AdminUserId,
               admin_email AS AdminEmail,
               action AS Action,
               entity_type AS EntityType,
               entity_id AS EntityId,
               summary AS Summary,
               metadata::text AS MetadataText,
               ip AS Ip,
               user_agent AS UserAgent,
               created_at AS CreatedAt
        FROM admin_audit_logs
        """;

    public static void MapAuditEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/audit-logs").RequireAuthorization(Permissions.AuditRead);
        group.MapGet("", List);
        group.MapGet("/entities/{entityType}/{entityId}", EntityHistory);
    }

    private static async Task<IResult> List(
        string? q,
        string? action,
        string? entityType,
        string? entityId,
        string? adminUserId,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var parameters = new DynamicParameters();
        var clauses = new List<string>();

        if (EndpointHelpers.Optional(q) is { } query)
        {
            clauses.Add("""
                (summary ILIKE '%' || @Q || '%'
                 OR admin_email ILIKE '%' || @Q || '%'
                 OR action ILIKE '%' || @Q || '%'
                 OR entity_id ILIKE '%' || @Q || '%')
                """);
            parameters.Add("Q", query);
        }
        if (EndpointHelpers.Optional(action) is { } actionFilter)
        {
            clauses.Add("action ILIKE '%' || @Action || '%'");
            parameters.Add("Action", actionFilter);
        }
        if (EndpointHelpers.Optional(entityType) is { } typeFilter)
        {
            clauses.Add("lower(entity_type) = lower(@EntityType)");
            parameters.Add("EntityType", typeFilter);
        }
        if (EndpointHelpers.Optional(entityId) is { } idFilter)
        {
            clauses.Add("entity_id = @EntityId");
            parameters.Add("EntityId", idFilter);
        }
        if (EndpointHelpers.Optional(adminUserId) is { } rawAdminId)
        {
            if (!Guid.TryParse(rawAdminId, out var parsedAdminId))
            {
                throw ApiException.Unprocessable("Admin không hợp lệ.");
            }
            clauses.Add("admin_user_id = @AdminUserId");
            parameters.Add("AdminUserId", parsedAdminId);
        }

        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);
        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM admin_audit_logs" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var rows = await connection.QueryAsync<AuditLogRow>(new CommandDefinition(
            SelectSql + whereSql + " ORDER BY created_at DESC, id DESC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct));
        var items = rows.Select(ToDto).ToList();

        return Results.Ok(new PagedResult<AuditLogDto>(items, total, normalizedPage, normalizedPageSize));
    }

    private static async Task<IResult> EntityHistory(
        string entityType,
        string entityId,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var normalizedType = EndpointHelpers.Optional(entityType);
        if (normalizedType is null || normalizedType.Length > 50)
        {
            throw ApiException.Unprocessable("Loại đối tượng không hợp lệ.");
        }
        var normalizedId = EndpointHelpers.Optional(entityId);
        if (normalizedId is null || normalizedId.Length > 64)
        {
            throw ApiException.Unprocessable("Mã đối tượng không hợp lệ.");
        }

        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);
        var parameters = new DynamicParameters();
        parameters.Add("EntityType", normalizedType);
        parameters.Add("EntityId", normalizedId);
        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        const string whereSql = " WHERE lower(entity_type) = lower(@EntityType) AND entity_id = @EntityId";

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM admin_audit_logs" + whereSql,
            parameters,
            cancellationToken: ct));
        var rows = await connection.QueryAsync<AuditLogRow>(new CommandDefinition(
            SelectSql + whereSql + " ORDER BY created_at DESC, id DESC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct));
        var items = rows.Select(ToDto).ToList();

        return Results.Ok(new PagedResult<AuditLogDto>(items, total, normalizedPage, normalizedPageSize));
    }

    private static AuditLogDto ToDto(AuditLogRow row)
    {
        return new AuditLogDto
        {
            Id = row.Id,
            AdminUserId = row.AdminUserId,
            AdminEmail = row.AdminEmail,
            Action = row.Action,
            EntityType = row.EntityType,
            EntityId = row.EntityId,
            Summary = row.Summary,
            Metadata = ParseMetadata(row.MetadataText),
            Ip = row.Ip,
            UserAgent = row.UserAgent,
            CreatedAt = row.CreatedAt,
        };
    }

    private static JsonElement? ParseMetadata(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return null;
        }
        using var document = JsonDocument.Parse(raw);
        return document.RootElement.Clone();
    }

    private sealed class AuditLogRow
    {
        public long Id { get; set; }
        public Guid? AdminUserId { get; set; }
        public string? AdminEmail { get; set; }
        public string Action { get; set; } = string.Empty;
        public string EntityType { get; set; } = string.Empty;
        public string? EntityId { get; set; }
        public string? Summary { get; set; }
        public string? MetadataText { get; set; }
        public string? Ip { get; set; }
        public string? UserAgent { get; set; }
        public DateTime CreatedAt { get; set; }
    }
}
