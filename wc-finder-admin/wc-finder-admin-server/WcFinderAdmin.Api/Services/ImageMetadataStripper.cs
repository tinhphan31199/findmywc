using System.Buffers.Binary;

namespace WcFinderAdmin.Api.Services;

public static class ImageMetadataStripper
{
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    public static byte[] Strip(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xD8)
        {
            return StripJpeg(bytes);
        }
        if (bytes.Length >= PngSignature.Length && bytes.AsSpan(0, PngSignature.Length).SequenceEqual(PngSignature))
        {
            return StripPng(bytes);
        }
        if (bytes.Length >= 12
            && bytes[0] == (byte)'R' && bytes[1] == (byte)'I' && bytes[2] == (byte)'F' && bytes[3] == (byte)'F'
            && bytes[8] == (byte)'W' && bytes[9] == (byte)'E' && bytes[10] == (byte)'B' && bytes[11] == (byte)'P')
        {
            return StripWebp(bytes);
        }
        throw new InvalidDataException("Unsupported image format.");
    }

    private static byte[] StripJpeg(byte[] bytes)
    {
        if (bytes.Length < 4)
        {
            throw new InvalidDataException("JPEG is truncated.");
        }

        using var output = new MemoryStream(bytes.Length);
        output.WriteByte(0xFF);
        output.WriteByte(0xD8);

        var pos = 2;
        var hasSof = false;
        var hasSos = false;
        var hasEoi = false;

        while (pos < bytes.Length)
        {
            if (bytes[pos] != 0xFF)
            {
                throw new InvalidDataException("Expected JPEG marker.");
            }
            while (pos < bytes.Length && bytes[pos] == 0xFF)
            {
                pos++;
            }
            if (pos >= bytes.Length)
            {
                throw new InvalidDataException("JPEG marker is truncated.");
            }

            var marker = bytes[pos++];
            if (marker == 0x00)
            {
                throw new InvalidDataException("Invalid JPEG marker.");
            }
            if (marker == 0xD9)
            {
                output.WriteByte(0xFF);
                output.WriteByte(0xD9);
                hasEoi = true;
                break;
            }
            if (marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7))
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                continue;
            }

            if (pos + 2 > bytes.Length)
            {
                throw new InvalidDataException("JPEG segment length is truncated.");
            }
            var segmentLength = (bytes[pos] << 8) | bytes[pos + 1];
            if (segmentLength < 2 || pos + segmentLength > bytes.Length)
            {
                throw new InvalidDataException("JPEG segment length is invalid.");
            }
            var dataStart = pos + 2;
            var dataLength = segmentLength - 2;

            if (IsSofMarker(marker))
            {
                if (dataLength < 6)
                {
                    throw new InvalidDataException("JPEG frame header is truncated.");
                }
                var height = (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
                var width = (bytes[dataStart + 3] << 8) | bytes[dataStart + 4];
                if (height == 0 || width == 0 || bytes[dataStart + 5] == 0)
                {
                    throw new InvalidDataException("JPEG dimensions are invalid.");
                }
                hasSof = true;
            }
            else if (marker == 0xDA)
            {
                if (dataLength < 6)
                {
                    throw new InvalidDataException("JPEG scan header is truncated.");
                }
                hasSos = true;
            }

            var keep = true;
            if (marker == 0xE0)
            {
                keep = dataLength >= 5
                    && bytes[dataStart] == (byte)'J'
                    && bytes[dataStart + 1] == (byte)'F'
                    && bytes[dataStart + 2] == (byte)'I'
                    && bytes[dataStart + 3] == (byte)'F'
                    && bytes[dataStart + 4] == 0x00;
            }
            else if (marker >= 0xE1 && marker <= 0xEF)
            {
                keep = marker == 0xEE;
            }
            else if (marker == 0xFE)
            {
                keep = false;
            }

            if (keep)
            {
                output.WriteByte(0xFF);
                output.WriteByte(marker);
                output.WriteByte((byte)(segmentLength >> 8));
                output.WriteByte((byte)(segmentLength & 0xFF));
                output.Write(bytes, dataStart, dataLength);
            }

            pos += segmentLength;

            if (marker == 0xDA)
            {
                var scanStart = pos;
                while (true)
                {
                    if (pos >= bytes.Length)
                    {
                        throw new InvalidDataException("JPEG scan data is truncated.");
                    }
                    if (bytes[pos] != 0xFF)
                    {
                        pos++;
                        continue;
                    }

                    var ffStart = pos;
                    var next = pos + 1;
                    while (next < bytes.Length && bytes[next] == 0xFF)
                    {
                        next++;
                    }
                    if (next >= bytes.Length)
                    {
                        throw new InvalidDataException("JPEG scan data is truncated.");
                    }
                    var nextByte = bytes[next];
                    if (nextByte == 0x00 || (nextByte >= 0xD0 && nextByte <= 0xD7))
                    {
                        pos = next + 1;
                        continue;
                    }
                    pos = ffStart;
                    break;
                }
                output.Write(bytes, scanStart, pos - scanStart);
            }
        }

        if (!hasSof || !hasSos || !hasEoi)
        {
            throw new InvalidDataException("JPEG is missing required markers.");
        }
        return output.ToArray();
    }

    private static bool IsSofMarker(byte marker) =>
        marker >= 0xC0 && marker <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC;

    private static byte[] StripPng(byte[] bytes)
    {
        using var output = new MemoryStream(bytes.Length);
        output.Write(bytes, 0, PngSignature.Length);

        var pos = PngSignature.Length;
        var chunkIndex = 0;
        var seenIhdr = false;
        var seenIdat = false;
        var seenIend = false;

        while (pos < bytes.Length)
        {
            if (pos + 12 > bytes.Length)
            {
                throw new InvalidDataException("PNG chunk header is truncated.");
            }
            var length = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(pos, 4));
            if (length > int.MaxValue - 12)
            {
                throw new InvalidDataException("PNG chunk length is invalid.");
            }
            var totalLength = 12 + (int)length;
            if (pos + totalLength > bytes.Length)
            {
                throw new InvalidDataException("PNG chunk data is truncated.");
            }

            var type = bytes.AsSpan(pos + 4, 4);
            if (!IsAsciiChunkType(type))
            {
                throw new InvalidDataException("PNG chunk type is invalid.");
            }

            var dataStart = pos + 8;
            var dataLength = (int)length;
            if (chunkIndex == 0 && !type.SequenceEqual("IHDR"u8))
            {
                throw new InvalidDataException("PNG must start with IHDR.");
            }

            if (type.SequenceEqual("IHDR"u8))
            {
                if (seenIhdr || dataLength != 13)
                {
                    throw new InvalidDataException("PNG IHDR is invalid.");
                }
                var width = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(dataStart, 4));
                var height = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(dataStart + 4, 4));
                if (width == 0 || height == 0)
                {
                    throw new InvalidDataException("PNG dimensions are invalid.");
                }
                seenIhdr = true;
            }
            else if (type.SequenceEqual("IDAT"u8))
            {
                seenIdat = true;
            }
            else if (type.SequenceEqual("IEND"u8))
            {
                if (dataLength != 0)
                {
                    throw new InvalidDataException("PNG IEND is invalid.");
                }
                output.Write(bytes, pos, totalLength);
                seenIend = true;
                break;
            }

            var dropMetadata = type.SequenceEqual("eXIf"u8)
                || type.SequenceEqual("tEXt"u8)
                || type.SequenceEqual("zTXt"u8)
                || type.SequenceEqual("iTXt"u8)
                || type.SequenceEqual("tIME"u8);
            if (!dropMetadata)
            {
                output.Write(bytes, pos, totalLength);
            }

            pos += totalLength;
            chunkIndex++;
        }

        if (!seenIhdr || !seenIdat || !seenIend)
        {
            throw new InvalidDataException("PNG is missing required chunks.");
        }
        return output.ToArray();
    }

    private static bool IsAsciiChunkType(ReadOnlySpan<byte> type)
    {
        foreach (var value in type)
        {
            var isUpper = value >= (byte)'A' && value <= (byte)'Z';
            var isLower = value >= (byte)'a' && value <= (byte)'z';
            if (!isUpper && !isLower)
            {
                return false;
            }
        }
        return true;
    }

    private static byte[] StripWebp(byte[] bytes)
    {
        if (bytes.Length < 12)
        {
            throw new InvalidDataException("WEBP is truncated.");
        }
        var riffSize = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(4, 4));
        if (riffSize < 4)
        {
            throw new InvalidDataException("WEBP RIFF size is invalid.");
        }
        var riffEndLong = 8L + riffSize;
        if (riffEndLong > bytes.Length)
        {
            throw new InvalidDataException("WEBP RIFF size exceeds file length.");
        }
        var riffEnd = (int)riffEndLong;

        using var output = new MemoryStream(bytes.Length);
        output.Write("RIFF"u8);
        output.Write(new byte[4]);
        output.Write("WEBP"u8);

        var pos = 12;
        var hasImage = false;
        var hasVp8x = false;
        while (pos < riffEnd)
        {
            if (pos + 8 > riffEnd)
            {
                throw new InvalidDataException("WEBP chunk header is truncated.");
            }
            var fourcc = bytes.AsSpan(pos, 4);
            var chunkSize = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(pos + 4, 4));
            if (chunkSize > int.MaxValue - 8)
            {
                throw new InvalidDataException("WEBP chunk size is invalid.");
            }
            var paddedLength = 8L + chunkSize + (chunkSize & 1u);
            if (pos + paddedLength > riffEnd)
            {
                throw new InvalidDataException("WEBP chunk data is truncated.");
            }
            var dataStart = pos + 8;
            var dataLength = (int)chunkSize;

            var isVp8 = fourcc.SequenceEqual("VP8 "u8);
            var isVp8l = fourcc.SequenceEqual("VP8L"u8);
            var isVp8x = fourcc.SequenceEqual("VP8X"u8);
            var isAlph = fourcc.SequenceEqual("ALPH"u8);
            var isAnim = fourcc.SequenceEqual("ANIM"u8);
            var isAnmf = fourcc.SequenceEqual("ANMF"u8);

            if (isVp8x)
            {
                if (hasVp8x || dataLength < 10)
                {
                    throw new InvalidDataException("WEBP VP8X chunk is invalid.");
                }
                hasVp8x = true;
            }
            else if (isVp8)
            {
                if (dataLength < 10
                    || bytes[dataStart + 3] != 0x9D
                    || bytes[dataStart + 4] != 0x01
                    || bytes[dataStart + 5] != 0x2A)
                {
                    throw new InvalidDataException("WEBP VP8 bitstream is invalid.");
                }
                var width = (ushort)(((bytes[dataStart + 6] | (bytes[dataStart + 7] << 8)) & 0x3FFF));
                var height = (ushort)(((bytes[dataStart + 8] | (bytes[dataStart + 9] << 8)) & 0x3FFF));
                if (width == 0 || height == 0)
                {
                    throw new InvalidDataException("WEBP dimensions are invalid.");
                }
                hasImage = true;
            }
            else if (isVp8l)
            {
                if (dataLength < 5 || bytes[dataStart] != 0x2F)
                {
                    throw new InvalidDataException("WEBP VP8L bitstream is invalid.");
                }
                hasImage = true;
            }
            else if (isAnmf)
            {
                if (dataLength < 16)
                {
                    throw new InvalidDataException("WEBP ANMF chunk is invalid.");
                }
                hasImage = true;
            }

            var keep = isVp8 || isVp8l || isVp8x || isAlph || isAnim || isAnmf;
            if (keep)
            {
                output.Write(bytes, pos, 8);
                if (isVp8x)
                {
                    output.WriteByte((byte)(bytes[dataStart] & ~0x2C));
                    output.Write(bytes, dataStart + 1, dataLength - 1);
                }
                else
                {
                    output.Write(bytes, dataStart, dataLength);
                }
                if ((chunkSize & 1u) != 0)
                {
                    output.WriteByte(0);
                }
            }

            pos += (int)paddedLength;
        }

        if (!hasImage)
        {
            throw new InvalidDataException("WEBP does not contain image data.");
        }
        var result = output.ToArray();
        BinaryPrimitives.WriteUInt32LittleEndian(result.AsSpan(4, 4), (uint)(result.Length - 8));
        return result;
    }
}
