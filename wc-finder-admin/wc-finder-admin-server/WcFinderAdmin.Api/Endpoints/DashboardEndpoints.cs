using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Endpoints;

public static class DashboardEndpoints
{
    public static void MapDashboardEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/dashboard", Get)
            .RequireAuthorization(Permissions.DashboardRead);
    }

    private static async Task<IResult> Get(Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var stats = await connection.QuerySingleAsync<DashboardStats>(new CommandDefinition(
            """
            SELECT
                (SELECT count(*) FROM toilets) AS TotalToilets,
                (SELECT count(*) FROM toilets WHERE status = 'ACTIVE') AS ActiveToilets,
                (SELECT count(*) FROM toilets WHERE status = 'HIDDEN') AS HiddenToilets,
                (SELECT count(*) FROM toilets
                 WHERE verification_status IN ('ADMIN_VERIFIED', 'COMMUNITY_VERIFIED')) AS VerifiedToilets,
                (SELECT count(*) FROM reports WHERE status = 'OPEN') AS OpenReports,
                (SELECT count(*) FROM reports) AS TotalReports,
                (SELECT count(*) FROM reviews) AS TotalReviews,
                (SELECT count(*) FROM users) AS TotalUsers,
                (SELECT count(*) FROM toilet_photos
                 WHERE status = 'ACTIVE' AND user_id IS DISTINCT FROM 'AI') AS ActivePhotos
            """,
            cancellationToken: ct));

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
            WHERE r.status = 'OPEN'
            ORDER BY r.created_at DESC, r.id ASC
            LIMIT 5
            """,
            cancellationToken: ct))).ToList();
        foreach (var report in reports)
        {
            report.UserName = UserDisplay.Resolve(report.UserId, report.UserName);
        }

        var toilets = (await connection.QueryAsync<ToiletListItemDto>(new CommandDefinition(
            ToiletsEndpoints.ListSelectSql
                + " ORDER BY COALESCE(t.updated_at, t.created_at) DESC NULLS LAST, t.id ASC LIMIT 5",
            cancellationToken: ct))).ToList();

        return Results.Ok(new DashboardResponse(stats, reports, toilets));
    }
}
