using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Tests;

public class S3MagicBytesTests
{
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x01];
    private static readonly byte[] Webp = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];

    [Fact]
    public void DetectExtension_recognizes_jpeg_png_and_webp()
    {
        Assert.Equal("jpg", ImageMagicBytes.DetectExtension(Jpeg));
        Assert.Equal("png", ImageMagicBytes.DetectExtension(Png));
        Assert.Equal("webp", ImageMagicBytes.DetectExtension(Webp));
    }

    [Fact]
    public void DetectContentType_maps_allowed_formats()
    {
        Assert.Equal("image/jpeg", ImageMagicBytes.DetectContentType(Jpeg));
        Assert.Equal("image/png", ImageMagicBytes.DetectContentType(Png));
        Assert.Equal("image/webp", ImageMagicBytes.DetectContentType(Webp));
    }

    [Fact]
    public void DetectExtension_rejects_unknown_and_truncated_signatures()
    {
        Assert.Null(ImageMagicBytes.DetectExtension("not an image"u8));
        Assert.Null(ImageMagicBytes.DetectExtension([0xFF, 0xD8]));
        Assert.Null(ImageMagicBytes.DetectExtension([0x89, 0x50, 0x4E, 0x47]));
        Assert.Null(ImageMagicBytes.DetectExtension([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00]));
        Assert.Null(ImageMagicBytes.DetectExtension([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]));
        Assert.Null(ImageMagicBytes.DetectExtension([]));
    }

    [Fact]
    public void DetectContentType_returns_null_for_invalid_bytes()
    {
        Assert.Null(ImageMagicBytes.DetectContentType("hello"u8));
    }

    [Fact]
    public void MaxFileSize_is_five_megabytes()
    {
        Assert.Equal(5 * 1024 * 1024, ImageMagicBytes.MaxFileSizeBytes);
    }
}
