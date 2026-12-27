using System.Globalization;
using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class ReviewsEndpoints
{
    private const string SelectSql = """
        SELECT r.id AS Id,
               r.toilet_id AS ToiletId,
               t.name AS ToiletName,
               r.user_id AS UserId,
               u.name AS UserName,
               r.rating AS Rating,
               r.cleanliness AS Cleanliness,
               r.comment AS Comment,
               r.visited_at AS VisitedAt,
               r.created_at AS CreatedAt
        FROM reviews r
        JOIN toilets t ON t.id = r.toilet_id
        LEFT JOIN users u ON u.id::text = lower(r.user_id)
        """;

    public static void MapReviewsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/reviews");
        group.MapGet("", List).RequireAuthorization(Permissions.ReviewsRead);
        group.MapDelete("/{id:guid}", Delete).RequireAuthorization(Permissions.ReviewsDelete);
    }

    private static async Task<IResult> List(
        string? toiletId,
        string? rating,
        string? q,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var parameters = new DynamicParameters();
        var clauses = new List<string>();

        if (EndpointHelpers.Optional(toiletId) is { } rawToiletId)
        {
            if (!Guid.TryParse(rawToiletId, out var parsedToiletId))
            {
                throw ApiException.Unprocessable("WC không hợp lệ.");
            }
            clauses.Add("r.toilet_id = @ToiletId");
            parameters.Add("ToiletId", parsedToiletId);
        }

        if (EndpointHelpers.Optional(rating) is { } rawRating)
        {
            if (!int.TryParse(rawRating, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedRating)
                || parsedRating is < 1 or > 5)
            {
                throw ApiException.Unprocessable("Đánh giá phải từ 1 đến 5.");
            }
            clauses.Add("r.rating = @Rating");
            parameters.Add("Rating", parsedRating);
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
            "SELECT count(*) FROM reviews r JOIN toilets t ON t.id = r.toilet_id LEFT JOIN users u ON u.id::text = lower(r.user_id)" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var items = (await connection.QueryAsync<ReviewDto>(new CommandDefinition(
            SelectSql + whereSql + " ORDER BY r.created_at DESC, r.id ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct))).ToList();
        var reviews = new List<ReviewDto>(items.Count);
        foreach (var item in items)
        {
            item.UserName = UserDisplay.Resolve(item.UserId, item.UserName);
            reviews.Add(item);
        }
        await AttachPhotosAsync(connection, reviews, ct);

        return Results.Ok(new PagedResult<ReviewDto>(items, total, normalizedPage, normalizedPageSize));
    }

    internal static async Task AttachPhotosAsync(
        NpgsqlConnection connection,
        IReadOnlyList<ReviewDto> reviews,
        CancellationToken ct)
    {
        if (reviews.Count == 0)
        {
            return;
        }

        var reviewIds = reviews.Select(review => review.Id).ToArray();
        var photos = await connection.QueryAsync<ToiletPhotoDto>(new CommandDefinition(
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
            WHERE review_id IN @ReviewIds
              AND status = 'ACTIVE'
            ORDER BY created_at DESC, id ASC
            """,
            new { ReviewIds = reviewIds },
            cancellationToken: ct));
        var byReview = photos
            .Where(photo => photo.ReviewId.HasValue)
            .GroupBy(photo => photo.ReviewId!.Value)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyList<ToiletPhotoDto>)group.ToList());
        foreach (var review in reviews)
        {
            review.Photos = byReview.TryGetValue(review.Id, out var reviewPhotos)
                ? reviewPhotos
                : [];
        }
    }

    private static async Task<IResult> Delete(
        HttpContext http,
        Guid id,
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

        var toiletId = await connection.QuerySingleOrDefaultAsync<Guid?>(new CommandDefinition(
            "SELECT toilet_id FROM reviews WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        if (toiletId is null)
        {
            throw ApiException.NotFound("Không tìm thấy đánh giá.");
        }

        var toilet = await connection.QuerySingleOrDefaultAsync<ToiletGuardRow>(new CommandDefinition(
            """
            SELECT id AS Id,
                   name AS Name,
                   rating AS Rating,
                   cleanliness_score AS CleanlinessScore,
                   review_count AS ReviewCount,
                   verification_status AS VerificationStatus
            FROM toilets
            WHERE id = @Id
            FOR UPDATE
            """,
            new { Id = toiletId.Value },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy đánh giá.");

        var review = await connection.QuerySingleOrDefaultAsync<ReviewGuardRow>(new CommandDefinition(
            """
            SELECT id AS Id,
                   toilet_id AS ToiletId,
                   user_id AS UserId,
                   rating AS Rating,
                   cleanliness AS Cleanliness,
                   comment AS Comment
            FROM reviews
            WHERE id = @Id AND toilet_id = @ToiletId
            FOR UPDATE
            """,
            new { Id = id, ToiletId = toilet.Id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy đánh giá.");

        var photosDeleted = await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE toilet_photos SET status = 'DELETED' WHERE review_id = @ReviewId",
            new { ReviewId = review.Id },
            transaction,
            cancellationToken: ct));

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM reviews WHERE id = @Id",
            new { Id = review.Id },
            transaction,
            cancellationToken: ct));

        var aggregate = await connection.QuerySingleAsync<ReviewAggregateRow>(new CommandDefinition(
            """
            SELECT AVG(rating) AS AverageRating,
                   COUNT(*)::int AS ReviewCount,
                   AVG(cleanliness) AS AverageCleanliness,
                   COUNT(DISTINCT user_id)::int AS DistinctUsers
            FROM reviews
            WHERE toilet_id = @ToiletId
            """,
            new { ToiletId = toilet.Id },
            transaction,
            cancellationToken: ct));

        var recalculated = DomainRules.ApplyRatingAggregate(
            aggregate.AverageRating,
            aggregate.ReviewCount,
            aggregate.AverageCleanliness,
            aggregate.DistinctUsers,
            toilet.VerificationStatus);

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE toilets
            SET rating = CAST(@Rating AS numeric),
                cleanliness_score = CAST(@CleanlinessScore AS numeric),
                review_count = @ReviewCount,
                verification_status = @VerificationStatus,
                last_verified_at = CASE WHEN @Promoted THEN @Now ELSE last_verified_at END
            WHERE id = @Id
            """,
            new
            {
                Id = toilet.Id,
                Rating = recalculated.Rating,
                CleanlinessScore = recalculated.CleanlinessScore,
                ReviewCount = recalculated.ReviewCount,
                VerificationStatus = recalculated.VerificationStatus,
                Promoted = recalculated.PromotedToCommunityVerified,
                Now = now,
            },
            transaction,
            cancellationToken: ct));

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "review.delete",
            "review",
            review.Id.ToString(),
            $"Xoá đánh giá {review.Rating}★ của WC {toilet.Name ?? toilet.Id.ToString()}",
            new
            {
                toiletId = toilet.Id,
                reviewId = review.Id,
                userId = review.UserId,
                rating = review.Rating,
                cleanliness = review.Cleanliness,
                comment = review.Comment,
                photosDeleted,
                before = new
                {
                    rating = toilet.Rating,
                    cleanlinessScore = toilet.CleanlinessScore,
                    reviewCount = toilet.ReviewCount,
                    verificationStatus = toilet.VerificationStatus,
                },
                after = new
                {
                    rating = recalculated.Rating,
                    cleanlinessScore = recalculated.CleanlinessScore,
                    reviewCount = recalculated.ReviewCount,
                    verificationStatus = recalculated.VerificationStatus,
                    lastVerifiedAt = recalculated.PromotedToCommunityVerified ? now : (DateTime?)null,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletChanged(toilet.Id);
        return Results.NoContent();
    }

    private sealed class ToiletGuardRow
    {
        public Guid Id { get; set; }
        public string? Name { get; set; }
        public decimal? Rating { get; set; }
        public decimal? CleanlinessScore { get; set; }
        public int ReviewCount { get; set; }
        public string VerificationStatus { get; set; } = string.Empty;
    }

    private sealed class ReviewGuardRow
    {
        public Guid Id { get; set; }
        public Guid ToiletId { get; set; }
        public string UserId { get; set; } = string.Empty;
        public int Rating { get; set; }
        public int? Cleanliness { get; set; }
        public string? Comment { get; set; }
    }

    private sealed class ReviewAggregateRow
    {
        public decimal? AverageRating { get; set; }
        public int ReviewCount { get; set; }
        public decimal? AverageCleanliness { get; set; }
        public int DistinctUsers { get; set; }
    }
}
