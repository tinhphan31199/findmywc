using System.Globalization;
using System.Text;

namespace WcFinderAdmin.Api.Domain;

public sealed record CsvError(int Row, string? Field, string Message);

public sealed record ParsedCsvRow(int RowNumber, IReadOnlyDictionary<string, string> Values)
{
    public string? Get(string column) =>
        Values.TryGetValue(column, out var value) ? value : null;
}

public sealed class ParsedCsv
{
    public IReadOnlyList<string> Headers { get; init; } = [];
    public IReadOnlyList<ParsedCsvRow> Rows { get; init; } = [];
    public IReadOnlyList<CsvError> Errors { get; init; } = [];
}

public sealed class WcCsvRow
{
    public Guid? Id { get; init; }
    public string? Name { get; init; }
    public double? Latitude { get; init; }
    public double? Longitude { get; init; }
    public string? Address { get; init; }
    public string? Ward { get; init; }
    public string? Landmarks { get; init; }
    public string? Content { get; init; }
    public string? ToiletType { get; init; }
    public string? Gender { get; init; }
    public bool? IsFree { get; init; }
    public bool? IsOpen24h { get; init; }
    public string? OpeningHours { get; init; }
    public string? OpeningTime { get; init; }
    public string? ClosingTime { get; init; }
    public bool? Wheelchair { get; init; }
    public bool? BabyChanging { get; init; }
    public bool? Bidet { get; init; }
    public bool? Shower { get; init; }
    public bool? HasParking { get; init; }
    public string? Source { get; init; }
    public string? SourceId { get; init; }
    public string? Status { get; init; }
    public string? VerificationStatus { get; init; }
    public decimal? Rating { get; init; }
    public decimal? CleanlinessScore { get; init; }
    public int? ReviewCount { get; init; }
}

public sealed record ExistingWcRecord(
    Guid Id,
    string? Source,
    string? SourceId,
    string? Status,
    string? VerificationStatus);

public enum ImportOperation
{
    Create,
    Update,
}

public sealed record ImportRowPlan(
    int RowNumber,
    ImportOperation Operation,
    Guid? TargetId,
    WcCsvRow Values);

public sealed class ImportPlan
{
    public int TotalRows { get; init; }
    public int Creates { get; init; }
    public int Updates { get; init; }
    public IReadOnlyList<CsvError> Errors { get; init; } = [];
    public IReadOnlyList<ImportRowPlan> Rows { get; init; } = [];
    public bool IsValid => Errors.Count == 0;
}

public static class WcCsv
{
    public static readonly string[] Columns =
    [
        "id", "name", "latitude", "longitude", "address", "ward", "landmarks", "content",
        "toilet_type", "gender", "is_free", "is_open_24h", "opening_hours",
        "opening_time", "closing_time", "wheelchair", "baby_changing",
        "bidet", "shower", "has_parking", "source", "source_id", "status",
        "verification_status", "rating", "cleanliness_score", "review_count",
    ];

    public static readonly string Header = string.Join(",", Columns);

    private static readonly HashSet<string> KnownColumns = new(Columns, StringComparer.Ordinal);
    private static readonly string[] RequiredColumns = ["latitude", "longitude"];
    private static readonly byte[] Utf8Bom = [0xEF, 0xBB, 0xBF];

    public static ParsedCsv ParseFile(string text, int maxRows = 10000)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return new ParsedCsv { Errors = [new CsvError(1, null, "File CSV rỗng.")] };
        }
        if (text[0] == '\uFEFF')
        {
            text = text[1..];
        }

        var records = ParseRecords(text, out var parseError);
        if (parseError is not null)
        {
            return new ParsedCsv { Errors = [parseError] };
        }
        if (records.Count == 0)
        {
            return new ParsedCsv { Errors = [new CsvError(1, null, "File CSV rỗng.")] };
        }

        var headerRecord = records[0];
        var headers = headerRecord.Cells.Select(h => h.Trim().ToLowerInvariant()).ToList();
        var errors = new List<CsvError>();
        var seenHeaders = new HashSet<string>(StringComparer.Ordinal);
        foreach (var header in headers)
        {
            if (!seenHeaders.Add(header))
            {
                errors.Add(new CsvError(headerRecord.RowNumber, header, $"Cột bị trùng: {header}."));
                continue;
            }
            if (!KnownColumns.Contains(header))
            {
                errors.Add(new CsvError(headerRecord.RowNumber, header, $"Cột không hợp lệ: {header}."));
            }
        }
        foreach (var required in RequiredColumns)
        {
            if (!seenHeaders.Contains(required))
            {
                errors.Add(new CsvError(headerRecord.RowNumber, required, $"Thiếu cột bắt buộc: {required}."));
            }
        }
        if (errors.Count > 0)
        {
            return new ParsedCsv { Headers = headers, Errors = errors };
        }

        var rows = new List<ParsedCsvRow>();
        for (var index = 1; index < records.Count; index++)
        {
            var record = records[index];
            if (rows.Count >= maxRows)
            {
                errors.Add(new CsvError(record.RowNumber, null, $"File vượt quá giới hạn {maxRows} dòng dữ liệu."));
                break;
            }
            if (record.Cells.Count > headers.Count)
            {
                errors.Add(new CsvError(record.RowNumber, null, "Số ô dữ liệu nhiều hơn số cột trong header."));
                continue;
            }

            var values = new Dictionary<string, string>(StringComparer.Ordinal);
            for (var columnIndex = 0; columnIndex < headers.Count; columnIndex++)
            {
                var raw = columnIndex < record.Cells.Count ? record.Cells[columnIndex] : string.Empty;
                values[headers[columnIndex]] = raw.Trim();
            }
            rows.Add(new ParsedCsvRow(record.RowNumber, values));
        }

        return new ParsedCsv { Headers = headers, Rows = rows, Errors = errors };
    }

    public static ImportPlan BuildPlan(ParsedCsv parsed, IReadOnlyList<ExistingWcRecord> existing)
    {
        if (parsed.Errors.Count > 0)
        {
            return new ImportPlan
            {
                TotalRows = parsed.Rows.Count,
                Errors = parsed.Errors.ToList(),
            };
        }

        var errors = new List<CsvError>();
        var plannedRows = new List<ImportRowPlan>();
        var creates = 0;
        var updates = 0;

        var byId = new Dictionary<Guid, ExistingWcRecord>();
        foreach (var record in existing)
        {
            byId.TryAdd(record.Id, record);
        }

        var byPair = new Dictionary<(string Source, string SourceId), List<ExistingWcRecord>>();
        foreach (var record in existing)
        {
            var sourceId = NormalizeText(record.SourceId);
            if (sourceId is null)
            {
                continue;
            }
            var key = (NormalizeText(record.Source) ?? DomainRules.DefaultSource, sourceId);
            if (!byPair.TryGetValue(key, out var list))
            {
                list = [];
                byPair[key] = list;
            }
            list.Add(record);
        }

        var seenIds = new HashSet<Guid>();
        var seenPairs = new Dictionary<(string Source, string SourceId), int>();
        var seenTargets = new HashSet<Guid>();

        foreach (var parsedRow in parsed.Rows)
        {
            var rowNumber = parsedRow.RowNumber;
            var values = parsedRow.Values;
            var rowErrors = new List<CsvError>();
            void AddRowError(string? field, string message) =>
                rowErrors.Add(new CsvError(rowNumber, field, message));
            string GetClean(string column) =>
                UnescapeFormula(GetCell(values, column)).Trim();

            var rawId = GetClean("id");
            var rawSource = GetClean("source");
            var rawSourceId = GetClean("source_id");
            var sourceIdValue = rawSourceId.Length > 0 ? rawSourceId : null;
            var effectiveSourceForPair = rawSource.Length > 0 ? rawSource : DomainRules.DefaultSource;

            var hasIdCell = rawId.Length > 0;
            Guid? resolvedTargetId = null;
            ExistingWcRecord? existingTarget = null;
            var identityInvalid = false;
            if (hasIdCell)
            {
                if (!Guid.TryParse(rawId, out var parsedId))
                {
                    AddRowError("id", "ID không hợp lệ (cần UUID).");
                    identityInvalid = true;
                }
                else if (!seenIds.Add(parsedId))
                {
                    AddRowError("id", "Trùng id trong file.");
                    identityInvalid = true;
                }
                else if (!byId.TryGetValue(parsedId, out existingTarget))
                {
                    AddRowError("id", $"Không tìm thấy WC với id {parsedId}.");
                    identityInvalid = true;
                }
                else
                {
                    resolvedTargetId = parsedId;
                }
            }

            if (sourceIdValue is not null)
            {
                var pairKey = (effectiveSourceForPair, sourceIdValue);
                if (!seenPairs.TryAdd(pairKey, rowNumber))
                {
                    AddRowError("source_id", "Trùng cặp source + source_id trong file.");
                }
            }

            if (!hasIdCell && !identityInvalid && sourceIdValue is not null)
            {
                var pairKey = (effectiveSourceForPair, sourceIdValue);
                if (byPair.TryGetValue(pairKey, out var matches))
                {
                    if (matches.Count > 1)
                    {
                        AddRowError("source_id", "Cặp source + source_id khớp nhiều WC khác nhau.");
                    }
                    else
                    {
                        existingTarget = matches[0];
                        resolvedTargetId = existingTarget.Id;
                    }
                }
            }

            var isUpdate = resolvedTargetId is not null && existingTarget is not null;
            if (isUpdate && !seenTargets.Add(resolvedTargetId!.Value))
            {
                AddRowError(hasIdCell ? "id" : "source_id", "Nhiều dòng cùng cập nhật một WC.");
            }

            var name = NullIfEmpty(GetClean("name"));
            if (name is not null && name.Length > DomainRules.MaxNameLength)
            {
                AddRowError("name", "name tối đa 255 ký tự.");
            }

            double? latitude = null;
            var latitudeRaw = GetClean("latitude");
            if (latitudeRaw.Length == 0)
            {
                AddRowError("latitude", "Thiếu latitude.");
            }
            else if (!double.TryParse(latitudeRaw, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLatitude)
                     || !DomainRules.IsValidLatitude(parsedLatitude))
            {
                AddRowError("latitude", "latitude không hợp lệ (khoảng -90..90).");
            }
            else
            {
                latitude = parsedLatitude;
            }

            double? longitude = null;
            var longitudeRaw = GetClean("longitude");
            if (longitudeRaw.Length == 0)
            {
                AddRowError("longitude", "Thiếu longitude.");
            }
            else if (!double.TryParse(longitudeRaw, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedLongitude)
                     || !DomainRules.IsValidLongitude(parsedLongitude))
            {
                AddRowError("longitude", "longitude không hợp lệ (khoảng -180..180).");
            }
            else
            {
                longitude = parsedLongitude;
            }

            var address = NullIfEmpty(GetClean("address"));
            if (address is not null && address.Length > DomainRules.MaxAddressLength)
            {
                AddRowError("address", "address tối đa 2000 ký tự.");
            }

            var ward = NullIfEmpty(GetClean("ward"));
            if (ward is not null && ward.Length > DomainRules.MaxWardLength)
            {
                AddRowError("ward", "ward tối đa 255 ký tự.");
            }

            var landmarks = NullIfEmpty(GetClean("landmarks"));
            if (landmarks is not null && landmarks.Length > DomainRules.MaxLandmarksLength)
            {
                AddRowError("landmarks", "landmarks tối đa 2000 ký tự.");
            }

            var content = NullIfEmpty(GetClean("content"));
            if (content is not null && content.Length > DomainRules.MaxContentLength)
            {
                AddRowError("content", "content tối đa 5000 ký tự.");
            }

            string? toiletType = null;
            var toiletTypeRaw = GetClean("toilet_type");
            if (toiletTypeRaw.Length > 0)
            {
                if (!DomainRules.IsValidToiletType(toiletTypeRaw))
                {
                    AddRowError("toilet_type", "toilet_type không hợp lệ.");
                }
                else
                {
                    toiletType = DomainRules.NormalizeEnum(toiletTypeRaw);
                }
            }

            string? gender = null;
            var genderRaw = GetClean("gender");
            if (genderRaw.Length > 0)
            {
                if (!DomainRules.IsValidGender(genderRaw))
                {
                    AddRowError("gender", "gender không hợp lệ.");
                }
                else
                {
                    gender = DomainRules.NormalizeEnum(genderRaw);
                }
            }

            bool? ParseBoolField(string column)
            {
                var raw = GetClean(column);
                if (raw.Length == 0)
                {
                    return null;
                }
                return raw.ToLowerInvariant() switch
                {
                    "true" or "1" or "yes" => true,
                    "false" or "0" or "no" => false,
                    _ => AddBoolError(column),
                };
            }
            bool? AddBoolError(string column)
            {
                AddRowError(column, $"{column} phải là true/false.");
                return null;
            }

            var isFree = ParseBoolField("is_free");
            var isOpen24h = ParseBoolField("is_open_24h");
            var wheelchair = ParseBoolField("wheelchair");
            var babyChanging = ParseBoolField("baby_changing");
            var bidet = ParseBoolField("bidet");
            var shower = ParseBoolField("shower");
            var hasParking = ParseBoolField("has_parking");

            var openingHours = NullIfEmpty(GetClean("opening_hours"));
            if (openingHours is not null && openingHours.Length > DomainRules.MaxOpeningHoursLength)
            {
                AddRowError("opening_hours", "opening_hours tối đa 100 ký tự.");
            }

            string? ParseTimeField(string column)
            {
                var raw = GetClean(column);
                if (raw.Length == 0)
                {
                    return null;
                }
                if (!DomainRules.IsValidTime(raw))
                {
                    AddRowError(column, $"{column} phải theo định dạng HH:MM.");
                    return null;
                }
                return raw;
            }

            var openingTimeRaw = ParseTimeField("opening_time");
            var closingTimeRaw = ParseTimeField("closing_time");
            var (openingTime, closingTime) = DomainRules.ResolveOpeningTimes(openingHours, openingTimeRaw, closingTimeRaw);

            var source = rawSource.Length > 0
                ? rawSource
                : isUpdate
                    ? NormalizeText(existingTarget?.Source) ?? DomainRules.DefaultSource
                    : DomainRules.DefaultSource;
            if (source.Length > DomainRules.MaxSourceLength)
            {
                AddRowError("source", "source tối đa 50 ký tự.");
            }
            if (sourceIdValue is not null && sourceIdValue.Length > DomainRules.MaxSourceIdLength)
            {
                AddRowError("source_id", "source_id tối đa 255 ký tự.");
            }

            string resolvedStatus;
            var statusRaw = GetClean("status");
            if (statusRaw.Length > 0)
            {
                if (!DomainRules.IsValidToiletStatus(statusRaw))
                {
                    AddRowError("status", "status không hợp lệ.");
                }
                resolvedStatus = DomainRules.NormalizeEnum(statusRaw) ?? DomainRules.DefaultStatus;
            }
            else
            {
                resolvedStatus = isUpdate
                    ? NormalizeText(existingTarget?.Status) ?? DomainRules.DefaultStatus
                    : DomainRules.DefaultStatus;
            }

            string resolvedVerification;
            var verificationRaw = GetClean("verification_status");
            if (verificationRaw.Length > 0)
            {
                if (!DomainRules.IsValidVerificationStatus(verificationRaw))
                {
                    AddRowError("verification_status", "verification_status không hợp lệ.");
                }
                resolvedVerification = DomainRules.NormalizeEnum(verificationRaw) ?? DomainRules.DefaultVerificationStatus;
            }
            else
            {
                resolvedVerification = isUpdate
                    ? NormalizeText(existingTarget?.VerificationStatus) ?? DomainRules.DefaultVerificationStatus
                    : DomainRules.DefaultVerificationStatus;
            }

            decimal? ParseScoreField(string column)
            {
                var raw = GetClean(column);
                if (raw.Length == 0)
                {
                    return null;
                }
                if (!decimal.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var value))
                {
                    AddRowError(column, $"{column} phải là số hợp lệ.");
                    return null;
                }
                if (!DomainRules.IsValidRating(value))
                {
                    AddRowError(column, $"{column} phải nằm trong khoảng 0..5.");
                    return null;
                }
                return Math.Round(value, 2, MidpointRounding.AwayFromZero);
            }

            var rating = ParseScoreField("rating");
            var cleanlinessScore = ParseScoreField("cleanliness_score");

            int? reviewCount = null;
            var reviewCountRaw = GetClean("review_count");
            if (reviewCountRaw.Length > 0)
            {
                if (!int.TryParse(reviewCountRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var rc)
                    || !DomainRules.IsValidReviewCount(rc))
                {
                    AddRowError("review_count", "review_count phải là số nguyên không âm.");
                }
                else
                {
                    reviewCount = rc;
                }
            }

            if (rowErrors.Count > 0)
            {
                errors.AddRange(rowErrors);
                continue;
            }

            var targetId = isUpdate ? resolvedTargetId : null;
            var row = new WcCsvRow
            {
                Id = targetId,
                Name = name,
                Latitude = latitude,
                Longitude = longitude,
                Address = address,
                Ward = ward,
                Landmarks = landmarks,
                Content = content,
                ToiletType = toiletType,
                Gender = gender,
                IsFree = isFree,
                IsOpen24h = isOpen24h,
                OpeningHours = openingHours,
                OpeningTime = openingTime,
                ClosingTime = closingTime,
                Wheelchair = wheelchair,
                BabyChanging = babyChanging,
                Bidet = bidet,
                Shower = shower,
                HasParking = hasParking,
                Source = source,
                SourceId = sourceIdValue,
                Status = resolvedStatus,
                VerificationStatus = resolvedVerification,
                Rating = rating,
                CleanlinessScore = cleanlinessScore,
                ReviewCount = reviewCount,
            };
            if (isUpdate)
            {
                updates++;
                plannedRows.Add(new ImportRowPlan(rowNumber, ImportOperation.Update, targetId, row));
            }
            else
            {
                creates++;
                plannedRows.Add(new ImportRowPlan(rowNumber, ImportOperation.Create, null, row));
            }
        }

        return new ImportPlan
        {
            TotalRows = parsed.Rows.Count,
            Creates = creates,
            Updates = updates,
            Errors = errors,
            Rows = plannedRows,
        };
    }

    public static byte[] Export(IEnumerable<WcCsvRow> rows)
    {
        var builder = new StringBuilder();
        builder.Append(Header).Append("\r\n");
        foreach (var row in rows)
        {
            var cells = new[]
            {
                FormatGuid(row.Id),
                EscapeFormula(row.Name),
                FormatDouble(row.Latitude),
                FormatDouble(row.Longitude),
                EscapeFormula(row.Address),
                EscapeFormula(row.Ward),
                EscapeFormula(row.Landmarks),
                EscapeFormula(row.Content),
                EscapeFormula(row.ToiletType),
                EscapeFormula(row.Gender),
                FormatBool(row.IsFree),
                FormatBool(row.IsOpen24h),
                EscapeFormula(row.OpeningHours),
                EscapeFormula(row.OpeningTime),
                EscapeFormula(row.ClosingTime),
                FormatBool(row.Wheelchair),
                FormatBool(row.BabyChanging),
                FormatBool(row.Bidet),
                FormatBool(row.Shower),
                FormatBool(row.HasParking),
                EscapeFormula(row.Source),
                EscapeFormula(row.SourceId),
                EscapeFormula(row.Status),
                EscapeFormula(row.VerificationStatus),
                FormatDecimal(row.Rating),
                FormatDecimal(row.CleanlinessScore),
                FormatInt(row.ReviewCount),
            };
            builder.Append(string.Join(",", cells.Select(EscapeCsvCell))).Append("\r\n");
        }

        var body = Encoding.UTF8.GetBytes(builder.ToString());
        var result = new byte[Utf8Bom.Length + body.Length];
        Utf8Bom.CopyTo(result, 0);
        body.CopyTo(result, Utf8Bom.Length);
        return result;
    }

    private sealed record RawRecord(int RowNumber, List<string> Cells);

    private static List<RawRecord> ParseRecords(string text, out CsvError? error)
    {
        var records = new List<RawRecord>();
        var cells = new List<string>();
        var field = new StringBuilder();
        var inQuotes = false;
        var afterQuote = false;
        var fieldStarted = false;
        var recordNumber = 1;
        var index = 0;
        error = null;

        void EndField()
        {
            cells.Add(field.ToString());
            field.Clear();
            afterQuote = false;
            fieldStarted = false;
        }

        void EndRecord()
        {
            EndField();
            var isBlankLine = cells.Count == 1 && string.IsNullOrWhiteSpace(cells[0]);
            if (!isBlankLine)
            {
                records.Add(new RawRecord(recordNumber, cells));
            }
            cells = [];
            recordNumber++;
        }

        while (index < text.Length)
        {
            var current = text[index];
            if (inQuotes)
            {
                if (current == '"')
                {
                    if (index + 1 < text.Length && text[index + 1] == '"')
                    {
                        field.Append('"');
                        index += 2;
                        continue;
                    }
                    inQuotes = false;
                    afterQuote = true;
                    index++;
                    continue;
                }
                field.Append(current);
                index++;
                continue;
            }

            if (afterQuote)
            {
                if (current == ',')
                {
                    EndField();
                    index++;
                    continue;
                }
                if (current is '\r' or '\n')
                {
                    index += current == '\r' && index + 1 < text.Length && text[index + 1] == '\n' ? 2 : 1;
                    EndRecord();
                    continue;
                }
                if (current is ' ' or '\t')
                {
                    index++;
                    continue;
                }
                error = new CsvError(recordNumber, null, "Dữ liệu sau dấu ngoặc kép không hợp lệ.");
                return records;
            }

            if (current == '"')
            {
                if (!fieldStarted && field.Length == 0)
                {
                    inQuotes = true;
                    fieldStarted = true;
                    index++;
                    continue;
                }
                error = new CsvError(recordNumber, null, "Dấu ngoặc kép đặt sai vị trí.");
                return records;
            }
            if (current == ',')
            {
                EndField();
                index++;
                continue;
            }
            if (current is '\r' or '\n')
            {
                index += current == '\r' && index + 1 < text.Length && text[index + 1] == '\n' ? 2 : 1;
                EndRecord();
                continue;
            }

            field.Append(current);
            fieldStarted = true;
            index++;
        }

        if (inQuotes)
        {
            error = new CsvError(recordNumber, null, "Thiếu dấu ngoặc kép đóng.");
            return records;
        }
        if (field.Length > 0 || cells.Count > 0 || fieldStarted || afterQuote)
        {
            EndRecord();
        }
        return records;
    }

    private static string GetCell(IReadOnlyDictionary<string, string> values, string column) =>
        values.TryGetValue(column, out var value) ? value : string.Empty;

    private static string UnescapeFormula(string? value)
    {
        var text = (value ?? string.Empty).Trim();
        if (text.Length >= 2 && text[0] == '\'' && text[1] is '=' or '+' or '-' or '@')
        {
            return text[1..];
        }
        return text;
    }

    private static string EscapeFormula(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return string.Empty;
        }
        return value[0] is '=' or '+' or '-' or '@' ? "'" + value : value;
    }

    private static string EscapeCsvCell(string value)
    {
        if (value.Length == 0)
        {
            return string.Empty;
        }
        var needsQuotes = value.Contains(',')
            || value.Contains('"')
            || value.Contains('\n')
            || value.Contains('\r')
            || char.IsWhiteSpace(value[0])
            || char.IsWhiteSpace(value[^1]);
        return needsQuotes ? "\"" + value.Replace("\"", "\"\"") + "\"" : value;
    }

    private static string? NullIfEmpty(string value) => value.Length == 0 ? null : value;

    private static string? NormalizeText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }
        return value.Trim();
    }

    private static string FormatGuid(Guid? value) => value?.ToString() ?? string.Empty;

    private static string FormatDouble(double? value) =>
        value.HasValue ? value.Value.ToString(CultureInfo.InvariantCulture) : string.Empty;

    private static string FormatDecimal(decimal? value) =>
        value.HasValue ? value.Value.ToString(CultureInfo.InvariantCulture) : string.Empty;

    private static string FormatInt(int? value) =>
        value.HasValue ? value.Value.ToString(CultureInfo.InvariantCulture) : string.Empty;

    private static string FormatBool(bool? value) =>
        value.HasValue ? (value.Value ? "true" : "false") : string.Empty;
}
