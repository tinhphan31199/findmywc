using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class SessionsEndpoints
{
    private const int PresenceFreshSeconds = 120;

    private const string SelectSql = """
        SELECT s.id AS Id,
               s.user_id AS UserId,
               u.email AS Email,
               u.name AS UserName,
               s.device_id AS DeviceId,
               s.device_name AS DeviceName,
               s.platform AS Platform,
               s.app_version AS AppVersion,
               s.ip AS Ip,
               s.user_agent AS UserAgent,
               s.created_at AS CreatedAt,
               s.last_seen_at AS LastSeenAt,
               s.expires_at AS ExpiresAt,
               (s.in_app AND s.last_seen_at >= @ActiveCutoff) AS InApp
        FROM user_sessions s
        JOIN users u ON u.id = s.user_id
        """;

    public static void MapSessionsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/sessions").RequireAuthorization(Permissions.SessionsManage);
        group.MapGet("", List);
        group.MapPost("/{id:guid}/revoke", Revoke);
        group.MapPost("/revoke-all", RevokeAll);
    }

    private static async Task<IResult> List(
        string? q,
        int? page,
        int? pageSize,
        Database database,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var parameters = new DynamicParameters();
        parameters.Add("Now", now);
        var clauses = new List<string>
        {
            "s.revoked_at IS NULL",
            "s.expires_at > @Now",
        };
        if (EndpointHelpers.Optional(q) is { } query)
        {
            clauses.Add("""
                (u.email ILIKE '%' || @Q || '%'
                 OR u.name ILIKE '%' || @Q || '%'
                 OR s.device_name ILIKE '%' || @Q || '%'
                 OR s.device_id ILIKE '%' || @Q || '%'
                 OR s.ip ILIKE '%' || @Q || '%'
                 OR u.id::text = lower(@Q))
                """);
            parameters.Add("Q", query);
        }
        var whereSql = " WHERE " + string.Join(" AND ", clauses);

        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);
        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM user_sessions s JOIN users u ON u.id = s.user_id" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        parameters.Add("ActiveCutoff", now.AddSeconds(-PresenceFreshSeconds));
        var items = (await connection.QueryAsync<UserSessionDto>(new CommandDefinition(
            SelectSql + whereSql
            + " ORDER BY s.last_seen_at DESC, s.created_at DESC, s.id ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct))).ToList();

        return Results.Ok(new PagedResult<UserSessionDto>(items, total, normalizedPage, normalizedPageSize));
    }

    private static async Task<IResult> Revoke(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var target = await connection.QuerySingleOrDefaultAsync<SessionTargetRow>(new CommandDefinition(
            """
            SELECT s.id AS Id,
                   s.user_id AS UserId,
                   u.email AS Email,
                   s.device_id AS DeviceId,
                   s.ip AS Ip
            FROM user_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.id = @Id AND s.revoked_at IS NULL AND s.expires_at > @Now
            FOR UPDATE OF s
            """,
            new { Id = id, Now = now },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy phiên đăng nhập đang hoạt động.");

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE user_sessions
            SET revoked_at = @Now, revoked_reason = 'admin_kick', revoked_by = @RevokedBy
            WHERE id = @Id AND revoked_at IS NULL
            """,
            new
            {
                Now = now,
                RevokedBy = actor.Email ?? actor.Id.ToString(),
                Id = target.Id,
            },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "session.revoke",
            "session",
            target.Id.ToString(),
            $"Kết thúc phiên đăng nhập của {target.Email}",
            new
            {
                sessionId = target.Id,
                userId = target.UserId,
                email = target.Email,
                deviceId = target.DeviceId,
                ip = target.Ip,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private static async Task<IResult> RevokeAll(
        HttpContext http,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var summary = await connection.QuerySingleAsync<RevokeAllSummaryRow>(new CommandDefinition(
            """
            WITH revoked AS (
                UPDATE user_sessions
                SET revoked_at = @Now,
                    revoked_reason = 'admin_kick_all',
                    revoked_by = @RevokedBy
                WHERE revoked_at IS NULL AND expires_at > @Now
                RETURNING user_id
            )
            SELECT count(*)::int AS RevokedSessions,
                   count(DISTINCT user_id)::int AS AffectedUsers
            FROM revoked
            """,
            new
            {
                Now = now,
                RevokedBy = actor.Email ?? actor.Id.ToString(),
            },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "session.revoke_all",
            "session",
            null,
            $"Kết thúc {summary.RevokedSessions} phiên đăng nhập của {summary.AffectedUsers} người dùng",
            new
            {
                revokedSessions = summary.RevokedSessions,
                affectedUsers = summary.AffectedUsers,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.Ok(new RevokeAllSessionsResultDto(
            summary.RevokedSessions,
            summary.AffectedUsers));
    }

    private sealed class SessionTargetRow
    {
        public Guid Id { get; set; }
        public Guid UserId { get; set; }
        public string Email { get; set; } = string.Empty;
        public string? DeviceId { get; set; }
        public string? Ip { get; set; }
    }

    private sealed class RevokeAllSummaryRow
    {
        public int RevokedSessions { get; set; }
        public int AffectedUsers { get; set; }
    }
}
