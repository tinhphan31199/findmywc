using Dapper;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class PhotosEndpoints
{
    public static void MapPhotosEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapPost("/api/admin/toilets/{id:guid}/photos", Upload)
            .RequireAuthorization(Permissions.ToiletsWrite)
            .DisableAntiforgery();
        app.MapPatch("/api/admin/photos/{id:guid}", UpdateStatus)
            .RequireAuthorization(Permissions.PhotosModerate);
    }

    private static async Task<IResult> Upload(
        HttpContext http,
        Guid id,
        IFormFile? file,
        Database database,
        AuditService audit,
        IS3Storage storage,
        SideEffects sideEffects,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var bytes = await ReadImageBytesAsync(file, ct);
        var extension = ImageMagicBytes.DetectExtension(bytes);
        var contentType = ImageMagicBytes.DetectContentType(bytes);
        if (extension is null || contentType is null)
        {
            throw ApiException.Unprocessable("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.");
        }
        byte[] cleanedBytes;
        try
        {
            cleanedBytes = ImageMetadataStripper.Strip(bytes);
        }
        catch (InvalidDataException)
        {
            throw ApiException.Unprocessable("Ảnh không hợp lệ hoặc bị hỏng.");
        }

        var photoId = Guid.NewGuid();
        var key = $"toilets/{photoId:D}.{extension}";
        var userId = $"admin:{actor.Id}";
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var toiletExists = await connection.ExecuteScalarAsync<Guid?>(new CommandDefinition(
            "SELECT id FROM toilets WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        if (toiletExists is null)
        {
            throw ApiException.NotFound("Không tìm thấy WC.");
        }

        var uploaded = false;
        try
        {
            await storage.UploadAsync(key, cleanedBytes, contentType, ct);
            uploaded = true;
            await connection.ExecuteAsync(new CommandDefinition(
                """
                INSERT INTO toilet_photos
                    (id, toilet_id, user_id, url, thumbnail_url, review_id, status, created_at)
                VALUES
                    (@Id, @ToiletId, @UserId, @Url, NULL, NULL, 'ACTIVE', @CreatedAt)
                """,
                new
                {
                    Id = photoId,
                    ToiletId = id,
                    UserId = userId,
                    Url = key,
                    CreatedAt = now,
                },
                transaction,
                cancellationToken: ct));
            await audit.WriteAsync(
                connection,
                transaction,
                AuditActor.From(actor),
                "photo.upload",
                "photo",
                photoId.ToString(),
                $"Tải ảnh lên WC {id}",
                new
                {
                    toiletId = id,
                    photoId,
                    key,
                    size = cleanedBytes.Length,
                    originalSize = bytes.Length,
                    contentType,
                },
                http.ClientIp(),
                http.UserAgent(),
                ct);
            await transaction.CommitAsync(ct);
        }
        catch
        {
            if (uploaded)
            {
                await storage.DeleteAsync([key], CancellationToken.None);
            }
            throw;
        }

        sideEffects.ToiletChanged(id);
        return Results.Created($"/api/admin/toilets/{id}", new ToiletPhotoDto
        {
            Id = photoId,
            ToiletId = id,
            UserId = userId,
            Url = key,
            ThumbnailUrl = null,
            ReviewId = null,
            Status = "ACTIVE",
            CreatedAt = now,
        });
    }

    private static async Task<IResult> UpdateStatus(
        HttpContext http,
        Guid id,
        PhotoStatusRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var status = ToiletValidation.ValidatePhotoStatus(request.Status);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var photo = await connection.QuerySingleOrDefaultAsync<ToiletPhotoDto>(new CommandDefinition(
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
            WHERE id = @Id
            FOR UPDATE
            """,
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy ảnh.");

        if (photo.Status == status)
        {
            return Results.Ok(photo);
        }

        var previousStatus = photo.Status;
        await connection.ExecuteAsync(new CommandDefinition(
            "UPDATE toilet_photos SET status = @Status WHERE id = @Id",
            new { Id = id, Status = status },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "photo.status",
            "photo",
            id.ToString(),
            $"Cập nhật trạng thái ảnh {id}",
            new { toiletId = photo.ToiletId, before = previousStatus, after = status },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ToiletChanged(photo.ToiletId);
        photo.Status = status;
        return Results.Ok(photo);
    }

    private static async Task<byte[]> ReadImageBytesAsync(IFormFile? file, CancellationToken ct)
    {
        if (file is null)
        {
            throw ApiException.Unprocessable("Thiếu tệp ảnh.");
        }
        if (file.Length == 0)
        {
            throw ApiException.Unprocessable("Tệp ảnh rỗng.");
        }
        if (file.Length > ImageMagicBytes.MaxFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Ảnh quá lớn",
                "Ảnh tối đa 5MB.");
        }

        await using var stream = file.OpenReadStream();
        using var memory = new MemoryStream();
        await stream.CopyToAsync(memory, ct);
        var bytes = memory.ToArray();
        if (bytes.Length > ImageMagicBytes.MaxFileSizeBytes)
        {
            throw new ApiException(
                StatusCodes.Status413PayloadTooLarge,
                "Ảnh quá lớn",
                "Ảnh tối đa 5MB.");
        }
        return bytes;
    }
}
