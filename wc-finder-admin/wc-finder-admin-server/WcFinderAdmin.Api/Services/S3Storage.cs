using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using WcFinderAdmin.Api.Configuration;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Services;

public static class ImageMagicBytes
{
    public const int MaxFileSizeBytes = 5 * 1024 * 1024;

    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    public static string? DetectExtension(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
        {
            return "jpg";
        }

        if (bytes.Length >= 8 && bytes[..8].SequenceEqual(PngSignature))
        {
            return "png";
        }

        if (bytes.Length >= 12
            && bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' && bytes[3] == (byte)'F'
            && bytes[8] == (byte)'W' && bytes[9] == (byte)'E' && bytes[10] == (byte)'B' && bytes[11] == (byte)'P')
        {
            return "webp";
        }

        return null;
    }

    public static string? DetectContentType(ReadOnlySpan<byte> bytes)
    {
        return DetectExtension(bytes) switch
        {
            "jpg" => "image/jpeg",
            "png" => "image/png",
            "webp" => "image/webp",
            _ => null,
        };
    }
}

public interface IS3Storage
{
    bool IsConfigured { get; }
    Task UploadAsync(string key, byte[] bytes, string contentType, CancellationToken cancellationToken = default);
    Task DeleteAsync(IEnumerable<string> keys, CancellationToken cancellationToken = default);
}

public sealed class S3Storage : IS3Storage, IDisposable
{
    private readonly string? _bucket;
    private readonly IAmazonS3? _client;
    private readonly ILogger<S3Storage> _logger;

    public S3Storage(AdminSettings settings, ILogger<S3Storage> logger)
    {
        _logger = logger;
        if (string.IsNullOrWhiteSpace(settings.S3Endpoint)
            || string.IsNullOrWhiteSpace(settings.S3Bucket)
            || string.IsNullOrWhiteSpace(settings.S3AccessKey)
            || string.IsNullOrWhiteSpace(settings.S3SecretKey))
        {
            return;
        }

        var region = string.IsNullOrWhiteSpace(settings.S3Region) ? "us-east-1" : settings.S3Region.Trim();
        var config = new AmazonS3Config
        {
            ServiceURL = settings.S3Endpoint.Trim(),
            ForcePathStyle = true,
            AuthenticationRegion = region,
        };

        _client = new AmazonS3Client(
            new BasicAWSCredentials(settings.S3AccessKey, settings.S3SecretKey),
            config);
        _bucket = settings.S3Bucket.Trim();
        IsConfigured = true;
    }

    public bool IsConfigured { get; }

    public async Task UploadAsync(
        string key,
        byte[] bytes,
        string contentType,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured || _client is null || _bucket is null)
        {
            throw new ApiException(
                StatusCodes.Status503ServiceUnavailable,
                "Không thể lưu ảnh",
                "Lưu trữ ảnh (S3) chưa được cấu hình.");
        }

        try
        {
            using var stream = new MemoryStream(bytes, writable: false);
            var request = new PutObjectRequest
            {
                BucketName = _bucket,
                Key = key,
                InputStream = stream,
                ContentType = contentType,
            };
            await _client.PutObjectAsync(request, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning("S3 upload failed for key {Key}: {Message}", key, ex.Message);
            throw new ApiException(
                StatusCodes.Status503ServiceUnavailable,
                "Không thể lưu ảnh",
                "Lưu trữ ảnh tạm thời không khả dụng, vui lòng thử lại.");
        }
    }

    public async Task DeleteAsync(IEnumerable<string> keys, CancellationToken cancellationToken = default)
    {
        if (!IsConfigured || _client is null || _bucket is null)
        {
            return;
        }

        foreach (var key in keys.Where(IsManagedKey).Distinct(StringComparer.Ordinal))
        {
            try
            {
                await _client.DeleteObjectAsync(
                    new DeleteObjectRequest { BucketName = _bucket, Key = key },
                    cancellationToken);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogWarning("S3 delete failed for key {Key} (fail-soft): {Message}", key, ex.Message);
            }
        }
    }

    public static bool IsManagedKey(string? key)
    {
        return !string.IsNullOrWhiteSpace(key)
            && key.StartsWith("toilets/", StringComparison.Ordinal)
            && !key.Contains("://", StringComparison.Ordinal);
    }

    public void Dispose()
    {
        _client?.Dispose();
    }
}
