using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Endpoints;

public static class UsersEndpoints
{
    private const string SelectSql = """
        SELECT u.id AS Id,
               u.email AS Email,
               u.name AS Name,
               u.created_at AS CreatedAt,
               (SELECT count(*) FROM reviews r WHERE lower(r.user_id) = u.id::text)::int AS ReviewCount,
               (SELECT count(*) FROM toilet_photos p WHERE lower(p.user_id) = u.id::text)::int AS PhotoCount,
               (SELECT count(*) FROM reports rp WHERE lower(rp.user_id) = u.id::text)::int AS ReportCount
        FROM users u
        """;

    public static void MapUsersEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/users").RequireAuthorization(Permissions.UsersRead);
        group.MapGet("", List);
        group.MapGet("/{id:guid}", Detail);
    }

    private static async Task<IResult> List(
        string? q,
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
                (u.email ILIKE '%' || @Q || '%'
                 OR u.name ILIKE '%' || @Q || '%'
                 OR u.id::text = lower(@Q))
                """);
            parameters.Add("Q", query);
        }
        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);

        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);
        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM users u" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var items = (await connection.QueryAsync<UserListItemDto>(new CommandDefinition(
            SelectSql + whereSql + " ORDER BY u.created_at DESC NULLS LAST, u.email ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct))).ToList();

        return Results.Ok(new PagedResult<UserListItemDto>(items, total, normalizedPage, normalizedPageSize));
    }

    private static async Task<IResult> Detail(
        Guid id,
        Database database,
        CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var detail = await connection.QuerySingleOrDefaultAsync<UserDetailDto>(new CommandDefinition(
            SelectSql + " WHERE u.id = @Id",
            new { Id = id },
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy người dùng.");

        var activity = (await connection.QueryAsync<UserActivityDto>(new CommandDefinition(
            """
            SELECT Kind, Id, ToiletId, ToiletName, Rating, Comment, Type, Status, Url, CreatedAt
            FROM (
                SELECT 'REVIEW'::text AS Kind,
                       r.id AS Id,
                       r.toilet_id AS ToiletId,
                       t.name AS ToiletName,
                       r.rating AS Rating,
                       r.comment AS Comment,
                       NULL::varchar AS Type,
                       NULL::varchar AS Status,
                       NULL::text AS Url,
                       r.created_at AS CreatedAt
                FROM reviews r
                JOIN toilets t ON t.id = r.toilet_id
                WHERE lower(r.user_id) = @UserIdText

                UNION ALL

                SELECT 'PHOTO'::text AS Kind,
                       p.id AS Id,
                       p.toilet_id AS ToiletId,
                       t.name AS ToiletName,
                       NULL::int AS Rating,
                       NULL::text AS Comment,
                       NULL::varchar AS Type,
                       p.status AS Status,
                       p.url AS Url,
                       p.created_at AS CreatedAt
                FROM toilet_photos p
                JOIN toilets t ON t.id = p.toilet_id
                WHERE lower(p.user_id) = @UserIdText

                UNION ALL

                SELECT 'REPORT'::text AS Kind,
                       rp.id AS Id,
                       rp.toilet_id AS ToiletId,
                       t.name AS ToiletName,
                       NULL::int AS Rating,
                       rp.comment AS Comment,
                       rp.type AS Type,
                       rp.status AS Status,
                       NULL::text AS Url,
                       rp.created_at AS CreatedAt
                FROM reports rp
                JOIN toilets t ON t.id = rp.toilet_id
                WHERE lower(rp.user_id) = @UserIdText
            ) activity
            ORDER BY CreatedAt DESC, Kind ASC, Id ASC
            LIMIT 10
            """,
            new { UserIdText = id.ToString("D") },
            cancellationToken: ct))).ToList();
        detail.RecentActivity = activity;

        return Results.Ok(detail);
    }
}
