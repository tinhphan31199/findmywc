using System.Buffers.Binary;
using System.Text;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Tests;

public class ImageMetadataStripperTests
{
    [Fact]
    public void Strip_Jpeg_RemovesMetadataAndTrailingBytes_KeepsImageData()
    {
        var original = BuildJpeg();
        var output = ImageMetadataStripper.Strip(original);

        Assert.Equal(new byte[] { 0xFF, 0xD8 }, output[..2]);
        Assert.Equal(new byte[] { 0xFF, 0xD9 }, output[^2..]);
        Assert.Contains("Exif", Encoding.ASCII.GetString(original));
        Assert.DoesNotContain("Exif", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("GPS_SECRET", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("Comment secret", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("TRAILING", Encoding.ASCII.GetString(output));
        Assert.Contains("JFIF", Encoding.ASCII.GetString(output));
        AssertContainsBytes([0x12, 0xFF, 0x00, 0x34, 0xFF, 0xD0, 0x56], output);
        AssertContainsBytes([0xFF, 0xEE, 0x00, 0x05, 0x01, 0x02, 0x03], output);
        AssertContainsBytes([0xFF, 0xC0], output);
        AssertContainsBytes([0xFF, 0xDA], output);
    }

    [Fact]
    public void Strip_Jpeg_ThrowsForInvalidOrTruncatedInput()
    {
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip([0xFF, 0xD8, 0xFF, 0xD9]));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x01, 0x02]));

        var missingEoi = BuildJpeg(appendEoi: false);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(missingEoi));

        var zeroDim = BuildJpeg(height: 0);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(zeroDim));
    }

    [Fact]
    public void Strip_Png_RemovesTextExifTimeAndTrailingBytes_KeepsRequiredChunks()
    {
        var original = BuildPng();
        var output = ImageMetadataStripper.Strip(original);

        Assert.Equal(new[] { "IHDR", "IDAT", "IEND" }, ReadPngChunkTypes(output));
        Assert.DoesNotContain("Comment", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("secret", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("eXIf", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("tIME", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("TRAILING", Encoding.ASCII.GetString(output));
        AssertContainsBytes([0x78, 0x9C, 0x03, 0x00], output);
    }

    [Fact]
    public void Strip_Png_ThrowsForInvalidOrTruncatedInput()
    {
        var valid = BuildPng(includeTrailing: false);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(valid[..^4]));

        var missingIend = BuildPngChunks(("IHDR", IhdrData(2, 3)), ("IDAT", [0x78, 0x9C, 0x03, 0x00]));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(missingIend));

        var missingIdat = BuildPngChunks(("IHDR", IhdrData(2, 3)), ("IEND", []));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(missingIdat));

        var zeroWidth = BuildPngChunks(("IHDR", IhdrData(0, 3)), ("IDAT", [0x78, 0x9C, 0x03, 0x00]), ("IEND", []));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(zeroWidth));

        var missingIhdr = BuildPngChunks(("IDAT", [0x78, 0x9C, 0x03, 0x00]), ("IEND", []));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(missingIhdr));
    }

    [Fact]
    public void Strip_Webp_RemovesMetadataChunks_ClearsFlagsAndRebuildsRiffSize()
    {
        var original = BuildWebp();
        var output = ImageMetadataStripper.Strip(original);

        var chunks = ReadWebpChunks(output, out var riffSize);
        Assert.Equal((uint)(output.Length - 8), riffSize);
        Assert.Equal(new[] { "VP8X", "ALPH", "VP8 " }, chunks.Select(chunk => chunk.FourCc).ToArray());
        Assert.Equal((byte)0x10, chunks[0].Data[0]);
        Assert.Equal(new byte[] { 0, 0, 0, 0x01, 0x00, 0x00, 1, 0, 0 }, chunks[0].Data[1..]);
        Assert.DoesNotContain("Exif", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("ICCP", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("XMP ", Encoding.ASCII.GetString(output));
        Assert.DoesNotContain("TAIL", Encoding.ASCII.GetString(output));
        Assert.Equal(new byte[] { 0xAA, 0xBB }, output[^2..]);
    }

    [Fact]
    public void Strip_Webp_ThrowsForInvalidOrTruncatedInput()
    {
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip([1, 2, 3, 4]));

        var riffTooLong = BuildWebp();
        BinaryPrimitives.WriteUInt32LittleEndian(riffTooLong.AsSpan(4, 4), (uint)riffTooLong.Length);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(riffTooLong));

        var missingImage = BuildWebp(includeImage: false);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(missingImage));

        var badStartCode = BuildWebp();
        var start = IndexOf(badStartCode, "VP8 "u8);
        badStartCode[start + 8 + 3] = 0x00;
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(badStartCode));

        var shortVp8x = BuildWebp(vp8xPayloadLength: 4);
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(shortVp8x));

        var truncated = BuildWebp(includeTrailing: false);
        var cut = truncated[..^2];
        BinaryPrimitives.WriteUInt32LittleEndian(cut.AsSpan(4, 4), (uint)(cut.Length - 8));
        Assert.Throws<InvalidDataException>(() => ImageMetadataStripper.Strip(cut));
    }

    private static byte[] BuildJpeg(bool appendEoi = true, int height = 0x10)
    {
        using var ms = new MemoryStream();
        ms.Write([0xFF, 0xD8]);
        WriteJpegSegment(ms, 0xE0, [.. "JFIF\0"u8, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
        WriteJpegSegment(ms, 0xE1, [.. "Exif\0\0"u8, .. Encoding.ASCII.GetBytes("GPS_SECRET")]);
        WriteJpegSegment(ms, 0xFE, Encoding.ASCII.GetBytes("Comment secret"));
        WriteJpegSegment(ms, 0xEE, [1, 2, 3]);
        WriteJpegSegment(ms, 0xDB, [0, 1, 2, 3]);
        WriteJpegSegment(ms, 0xC0, [8, (byte)(height >> 8), (byte)(height & 0xFF), 0, 0x20, 1, 1, 0x11, 0]);
        WriteJpegSegment(ms, 0xC4, [0, 0, 0]);
        WriteJpegSegment(ms, 0xDA, [1, 1, 0, 0, 63, 0]);
        ms.Write([0x12, 0xFF, 0x00, 0x34, 0xFF, 0xD0, 0x56]);
        if (appendEoi)
        {
            ms.Write([0xFF, 0xD9]);
            ms.Write("TRAILING"u8);
        }
        return ms.ToArray();
    }

    private static void WriteJpegSegment(Stream ms, byte marker, byte[] payload)
    {
        ms.WriteByte(0xFF);
        ms.WriteByte(marker);
        var length = payload.Length + 2;
        ms.WriteByte((byte)(length >> 8));
        ms.WriteByte((byte)(length & 0xFF));
        ms.Write(payload);
    }

    private static byte[] BuildPng(bool includeTrailing = true)
    {
        var result = BuildPngChunks(
            ("IHDR", IhdrData(2, 3)),
            ("tEXt", Encoding.ASCII.GetBytes("Comment\0secret")),
            ("eXIf", [1, 2, 3]),
            ("IDAT", [0x78, 0x9C, 0x03, 0x00]),
            ("tIME", [0x07, 0xEA, 1, 2, 3, 4, 5]),
            ("IEND", []));
        return includeTrailing ? [.. result, .. "TRAILING"u8] : result;
    }

    private static byte[] BuildPngChunks(params (string Type, byte[] Data)[] chunks)
    {
        using var ms = new MemoryStream();
        ms.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        foreach (var (type, data) in chunks)
        {
            var length = new byte[4];
            BinaryPrimitives.WriteUInt32BigEndian(length, (uint)data.Length);
            ms.Write(length);
            ms.Write(Encoding.ASCII.GetBytes(type));
            ms.Write(data);
            ms.Write([0xDE, 0xAD, 0xBE, 0xEF]);
        }
        return ms.ToArray();
    }

    private static byte[] IhdrData(uint width, uint height)
    {
        var data = new byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(data.AsSpan(0, 4), width);
        BinaryPrimitives.WriteUInt32BigEndian(data.AsSpan(4, 4), height);
        data[8] = 8;
        data[9] = 2;
        return data;
    }

    private static string[] ReadPngChunkTypes(byte[] bytes)
    {
        var types = new List<string>();
        var pos = 8;
        while (pos < bytes.Length)
        {
            var length = (int)BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(pos, 4));
            types.Add(Encoding.ASCII.GetString(bytes, pos + 4, 4));
            pos += 12 + length;
        }
        return [.. types];
    }

    private static byte[] BuildWebp(
        bool includeImage = true,
        bool includeTrailing = true,
        int vp8xPayloadLength = 10)
    {
        using var ms = new MemoryStream();
        ms.Write("RIFF"u8);
        ms.Write(new byte[4]);
        ms.Write("WEBP"u8);

        var vp8xData = new byte[10];
        vp8xData[0] = 0x3C;
        vp8xData[4] = 0x01;
        vp8xData[7] = 0x01;
        WriteWebpChunk(ms, "VP8X", vp8xData[..vp8xPayloadLength]);
        WriteWebpChunk(ms, "ICCP", [1, 2, 3]);
        WriteWebpChunk(ms, "EXIF", Encoding.ASCII.GetBytes("Exif data"));
        WriteWebpChunk(ms, "XMP ", Encoding.ASCII.GetBytes("xmp data"));
        WriteWebpChunk(ms, "ALPH", [1, 2, 3]);
        if (includeImage)
        {
            WriteWebpChunk(ms, "VP8 ", [0x00, 0x00, 0x00, 0x9D, 0x01, 0x2A, 0x20, 0x00, 0x10, 0x00, 0xAA, 0xBB]);
        }
        var riffSize = (uint)(ms.Length - 8);
        if (includeTrailing)
        {
            ms.Write("TAIL"u8);
        }

        var result = ms.ToArray();
        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4, 4), riffSize);
        return result;
    }

    private static void WriteWebpChunk(Stream ms, string fourcc, byte[] data)
    {
        ms.Write(Encoding.ASCII.GetBytes(fourcc));
        var size = new byte[4];
        BinaryPrimitives.WriteUInt32LittleEndian(size, (uint)data.Length);
        ms.Write(size);
        ms.Write(data);
        if ((data.Length & 1) != 0)
        {
            ms.WriteByte(0);
        }
    }

    private static List<(string FourCc, byte[] Data)> ReadWebpChunks(byte[] bytes, out uint riffSize)
    {
        riffSize = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(4, 4));
        var chunks = new List<(string, byte[])>();
        var pos = 12;
        while (pos + 8 <= 8 + (int)riffSize)
        {
            var fourcc = Encoding.ASCII.GetString(bytes, pos, 4);
            var size = (int)BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(pos + 4, 4));
            chunks.Add((fourcc, bytes[(pos + 8)..(pos + 8 + size)]));
            pos += 8 + size + (size & 1);
        }
        return chunks;
    }

    private static void AssertContainsBytes(byte[] expected, byte[] actual) =>
        Assert.True(IndexOf(actual, expected) >= 0, "Expected byte sequence was not found.");

    private static int IndexOf(byte[] haystack, ReadOnlySpan<byte> needle)
    {
        for (var i = 0; i <= haystack.Length - needle.Length; i++)
        {
            if (haystack.AsSpan(i, needle.Length).SequenceEqual(needle))
            {
                return i;
            }
        }
        throw new InvalidOperationException("Sequence not found.");
    }
}
