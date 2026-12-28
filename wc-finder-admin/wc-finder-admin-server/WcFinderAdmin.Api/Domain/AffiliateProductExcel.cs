using System.Globalization;

namespace WcFinderAdmin.Api.Domain;

public enum AffiliateProductColumnKind
{
    Text,
    Uuid,
    CategorySlug,
    ProviderSlug,
    ImageKey,
    Url,
    Price,
    Commission,
    Boolean,
    DisplayOrder,
    Status,
    DateTime,
}

public sealed record AffiliateProductColumn(string Code, string Header, bool Required, AffiliateProductColumnKind Kind, double Width);

public sealed class AffiliateImportCategory
{
    public Guid Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
}

public sealed class AffiliateImportProvider
{
    public Guid Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AllowedDomains { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
}

public sealed class ExistingAffiliateProductRecord
{
    public Guid Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
}

public sealed class AffiliateTemplateProduct
{
    public Guid Id { get; set; }
    public string CategorySlug { get; set; } = string.Empty;
    public string ProviderSlug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string ShortDescription { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? ImageKey { get; set; }
    public string? ImageUrl { get; set; }
    public string AffiliateUrl { get; set; } = string.Empty;
    public long? PriceOriginal { get; set; }
    public long? PriceSale { get; set; }
    public decimal? CommissionRate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string CtaLabel { get; set; } = string.Empty;
    public bool Featured { get; set; }
    public int DisplayOrder { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? StartsAt { get; set; }
    public DateTime? EndsAt { get; set; }
}

public enum AffiliateProductImportOperation
{
    Create,
    Update,
}

public sealed record AffiliateProductImportError(int Row, string? Field, string Message);

public sealed record AffiliateProductImportRow(
    int Row,
    AffiliateProductImportOperation Operation,
    Guid TargetId,
    NormalizedAffiliateProductInput Input);

public sealed class AffiliateProductImportPlan
{
    public int TotalRows { get; init; }
    public int Creates { get; init; }
    public int Updates { get; init; }
    public IReadOnlyList<AffiliateProductImportError> Errors { get; init; } = [];
    public IReadOnlyList<AffiliateProductImportRow> Rows { get; init; } = [];
    public bool IsValid => Errors.Count == 0;
}

public sealed class ParsedAffiliateProductRow
{
    public int RowNumber { get; init; }
    public IReadOnlyDictionary<string, string> Values { get; init; } = new Dictionary<string, string>();

    public string? Get(string code) => Values.TryGetValue(code, out var value) ? value : null;
}

public sealed class ParsedAffiliateProductExcel
{
    public IReadOnlyList<AffiliateProductImportError> Errors { get; init; } = [];
    public IReadOnlyList<ParsedAffiliateProductRow> Rows { get; init; } = [];
}

public static class AffiliateProductExcel
{
    public const int MaxRows = 5000;
    public const int MaxFileSizeBytes = 5 * 1024 * 1024;
    public const string SheetName = "Sản phẩm";
    public const string GuideSheetName = "Hướng dẫn";
    public const string ReferenceSheetName = "Danh mục và NCC";
    public const string ExistingSheetName = "Sản phẩm hiện có";

    private const int TemplatePreparedRows = 200;
    private const int MaxTemplateDataRow = MaxRows + 1;

    public static IReadOnlyList<AffiliateProductColumn> Columns { get; } =
    [
        new("id", "ID", false, AffiliateProductColumnKind.Uuid, 38),
        new("category_slug", "Danh mục", true, AffiliateProductColumnKind.CategorySlug, 20),
        new("provider_slug", "Nhà cung cấp", true, AffiliateProductColumnKind.ProviderSlug, 18),
        new("name", "Tên sản phẩm", true, AffiliateProductColumnKind.Text, 32),
        new("slug", "Slug", false, AffiliateProductColumnKind.Text, 26),
        new("short_description", "Mô tả ngắn", true, AffiliateProductColumnKind.Text, 38),
        new("description", "Mô tả chi tiết", false, AffiliateProductColumnKind.Text, 46),
        new("image_key", "Ảnh minh hoạ", false, AffiliateProductColumnKind.ImageKey, 30),
        new("image_url", "URL ảnh", false, AffiliateProductColumnKind.Url, 32),
        new("affiliate_url", "Liên kết tiếp thị", true, AffiliateProductColumnKind.Url, 36),
        new("price_original", "Giá gốc (₫)", false, AffiliateProductColumnKind.Price, 16),
        new("price_sale", "Giá bán (₫)", false, AffiliateProductColumnKind.Price, 16),
        new("commission_rate", "Hoa hồng (%)", false, AffiliateProductColumnKind.Commission, 15),
        new("reason", "Lý do gợi ý", true, AffiliateProductColumnKind.Text, 36),
        new("cta_label", "Nhãn nút", false, AffiliateProductColumnKind.Text, 18),
        new("featured", "Nổi bật", false, AffiliateProductColumnKind.Boolean, 12),
        new("display_order", "Thứ tự hiển thị", false, AffiliateProductColumnKind.DisplayOrder, 14),
        new("status", "Trạng thái", false, AffiliateProductColumnKind.Status, 16),
        new("starts_at", "Bắt đầu", false, AffiliateProductColumnKind.DateTime, 19),
        new("ends_at", "Kết thúc", false, AffiliateProductColumnKind.DateTime, 19),
    ];

    private static readonly Dictionary<string, string> HeaderAliases = BuildHeaderAliases();
    private static readonly Dictionary<string, AffiliateProductColumn> ColumnsByCode =
        Columns.ToDictionary(column => column.Code, StringComparer.Ordinal);

    private static readonly string[] CurrencySuffixes = ["VNĐ", "VND", "₫", "đ"];

    private static readonly string[] DateFormats =
    [
        "dd/MM/yyyy HH:mm",
        "d/M/yyyy H:mm",
        "dd/MM/yyyy HH:mm:ss",
        "d/M/yyyy H:mm:ss",
        "dd/MM/yyyy",
        "d/M/yyyy",
        "dd-MM-yyyy HH:mm",
        "d-M-yyyy H:mm",
        "dd-MM-yyyy",
        "d-M-yyyy",
        "yyyy-MM-dd HH:mm",
        "yyyy-MM-dd HH:mm:ss",
        "yyyy-MM-ddTHH:mm",
        "yyyy-MM-ddTHH:mm:ss",
        "yyyy-MM-dd",
    ];

    private static readonly Dictionary<string, bool> BooleanValues = new(StringComparer.Ordinal)
    {
        ["có"] = true,
        ["co"] = true,
        ["true"] = true,
        ["1"] = true,
        ["yes"] = true,
        ["không"] = false,
        ["khong"] = false,
        ["false"] = false,
        ["0"] = false,
        ["no"] = false,
    };

    public static byte[] BuildTemplate(
        IReadOnlyList<AffiliateImportCategory> categories,
        IReadOnlyList<AffiliateImportProvider> providers,
        IReadOnlyList<AffiliateTemplateProduct> products)
    {
        var workbook = new XlsxWorkbook();
        BuildProductsSheet(workbook, categories, providers);
        BuildGuideSheet(workbook, categories, providers);
        BuildReferenceSheet(workbook, categories, providers);
        BuildExistingProductsSheet(workbook, products);
        return workbook.Build();
    }

    public static ParsedAffiliateProductExcel ParseFile(byte[] bytes, int maxRows = MaxRows)
    {
        if (maxRows <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(maxRows));
        }
        try
        {
            var sheet = XlsxReader.ReadSheet(bytes, SheetName);
            return ParseSheet(sheet, maxRows);
        }
        catch (XlsxFormatException ex)
        {
            return new ParsedAffiliateProductExcel
            {
                Errors = [new AffiliateProductImportError(1, null, ex.Message)],
            };
        }
    }

    private static ParsedAffiliateProductExcel ParseSheet(XlsxSheetData sheet, int maxRows)
    {
        var errors = new List<AffiliateProductImportError>();
        if (sheet.Rows.Count == 0)
        {
            errors.Add(new AffiliateProductImportError(1, null, $"Sheet '{SheetName}' không có dữ liệu."));
            return new ParsedAffiliateProductExcel { Errors = errors };
        }

        var headerRow = sheet.Rows[0];
        var columnByIndex = new Dictionary<int, string>();
        var seenCodes = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var (columnIndex, rawHeader) in headerRow.Cells.OrderBy(pair => pair.Key))
        {
            var header = rawHeader.Trim();
            var key = NormalizeHeaderKey(header);
            if (key.Length == 0 || !HeaderAliases.TryGetValue(key, out var code))
            {
                errors.Add(new AffiliateProductImportError(
                    headerRow.RowNumber,
                    header,
                    $"Không nhận diện được cột '{header}' ở cột {XlsxWorksheet.ColumnName(columnIndex)}."));
                continue;
            }
            if (seenCodes.TryGetValue(code, out var firstColumn))
            {
                var label = ColumnsByCode[code].Header;
                errors.Add(new AffiliateProductImportError(
                    headerRow.RowNumber,
                    label,
                    $"Cột '{label}' bị lặp lại ở cột {XlsxWorksheet.ColumnName(firstColumn)} và {XlsxWorksheet.ColumnName(columnIndex)}."));
                continue;
            }
            seenCodes[code] = columnIndex;
            columnByIndex[columnIndex] = code;
        }

        foreach (var column in Columns.Where(column => column.Required && !seenCodes.ContainsKey(column.Code)))
        {
            errors.Add(new AffiliateProductImportError(
                headerRow.RowNumber,
                column.Header,
                $"Thiếu cột bắt buộc '{column.Header}'."));
        }
        if (errors.Count > 0)
        {
            return new ParsedAffiliateProductExcel { Errors = errors };
        }

        var rows = new List<ParsedAffiliateProductRow>();
        foreach (var row in sheet.Rows.Skip(1))
        {
            var values = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (columnIndex, rawValue) in row.Cells)
            {
                if (!columnByIndex.TryGetValue(columnIndex, out var code))
                {
                    continue;
                }
                var trimmed = rawValue.Trim();
                if (trimmed.Length > 0)
                {
                    values[code] = trimmed;
                }
            }
            if (values.Count == 0)
            {
                continue;
            }
            if (rows.Count >= maxRows)
            {
                errors.Add(new AffiliateProductImportError(
                    row.RowNumber,
                    null,
                    $"Tệp vượt quá giới hạn {maxRows} dòng dữ liệu."));
                break;
            }
            rows.Add(new ParsedAffiliateProductRow { RowNumber = row.RowNumber, Values = values });
        }

        if (rows.Count == 0 && errors.Count == 0)
        {
            errors.Add(new AffiliateProductImportError(1, null, $"Sheet '{SheetName}' chưa có dòng dữ liệu nào."));
        }
        return new ParsedAffiliateProductExcel { Errors = errors, Rows = rows };
    }

    public static AffiliateProductImportPlan BuildPlan(
        ParsedAffiliateProductExcel parsed,
        IReadOnlyList<AffiliateImportCategory> categories,
        IReadOnlyList<AffiliateImportProvider> providers,
        IReadOnlyList<ExistingAffiliateProductRecord> existingProducts)
    {
        if (parsed.Errors.Count > 0)
        {
            return new AffiliateProductImportPlan
            {
                TotalRows = parsed.Rows.Count,
                Errors = parsed.Errors,
            };
        }

        var categoryLookup = BuildCategoryLookup(categories);
        var providerLookup = BuildProviderLookup(providers);
        var existingById = new Dictionary<Guid, ExistingAffiliateProductRecord>();
        foreach (var product in existingProducts)
        {
            existingById.TryAdd(product.Id, product);
        }
        var existingBySlug = new Dictionary<string, ExistingAffiliateProductRecord>(StringComparer.Ordinal);
        foreach (var product in existingProducts)
        {
            var key = NormalizeLookupKey(product.Slug);
            if (key.Length > 0)
            {
                existingBySlug.TryAdd(key, product);
            }
        }

        var errors = new List<AffiliateProductImportError>();
        var planRows = new List<AffiliateProductImportRow>();
        var seenIds = new Dictionary<Guid, int>();
        var plannedSlugs = new Dictionary<string, int>(StringComparer.Ordinal);
        var creates = 0;
        var updates = 0;

        foreach (var row in parsed.Rows)
        {
            var rowErrors = new List<AffiliateProductImportError>();
            Guid? updateId = null;
            ExistingAffiliateProductRecord? updateTarget = null;

            var idRaw = row.Get("id");
            if (!string.IsNullOrEmpty(idRaw))
            {
                if (!Guid.TryParse(idRaw, out var parsedId) || parsedId == Guid.Empty)
                {
                    rowErrors.Add(new AffiliateProductImportError(
                        row.RowNumber,
                        Label("id"),
                        "ID không hợp lệ (cần UUID)."));
                }
                else if (seenIds.TryGetValue(parsedId, out var firstRow))
                {
                    rowErrors.Add(new AffiliateProductImportError(
                        row.RowNumber,
                        Label("id"),
                        $"ID sản phẩm bị trùng với dòng {firstRow}."));
                }
                else
                {
                    seenIds[parsedId] = row.RowNumber;
                    if (!existingById.TryGetValue(parsedId, out var existing))
                    {
                        rowErrors.Add(new AffiliateProductImportError(
                            row.RowNumber,
                            Label("id"),
                            "Không tìm thấy sản phẩm với ID này. Để trống ID nếu muốn tạo mới."));
                    }
                    else
                    {
                        updateId = parsedId;
                        updateTarget = existing;
                    }
                }
            }

            AffiliateImportCategory? category = null;
            var categoryRaw = row.Get("category_slug");
            if (string.IsNullOrEmpty(categoryRaw))
            {
                rowErrors.Add(new AffiliateProductImportError(
                    row.RowNumber,
                    Label("category_slug"),
                    "Danh mục không được để trống."));
            }
            else if (!categoryLookup.TryGetValue(NormalizeLookupKey(categoryRaw), out category))
            {
                rowErrors.Add(new AffiliateProductImportError(
                    row.RowNumber,
                    Label("category_slug"),
                    $"Không tìm thấy danh mục '{categoryRaw}'. Xem sheet '{ReferenceSheetName}'."));
            }

            AffiliateImportProvider? provider = null;
            var providerRaw = row.Get("provider_slug");
            if (string.IsNullOrEmpty(providerRaw))
            {
                rowErrors.Add(new AffiliateProductImportError(
                    row.RowNumber,
                    Label("provider_slug"),
                    "Nhà cung cấp không được để trống."));
            }
            else if (!providerLookup.TryGetValue(NormalizeLookupKey(providerRaw), out provider))
            {
                rowErrors.Add(new AffiliateProductImportError(
                    row.RowNumber,
                    Label("provider_slug"),
                    $"Không tìm thấy nhà cung cấp '{providerRaw}'. Xem sheet '{ReferenceSheetName}'."));
            }

            RequireExcelText(row, "name", rowErrors);
            RequireExcelText(row, "short_description", rowErrors);
            RequireExcelText(row, "affiliate_url", rowErrors);
            RequireExcelText(row, "reason", rowErrors);

            TryReadPrice(row.Get("price_original"), Label("price_original"), row.RowNumber, rowErrors, out var priceOriginal);
            TryReadPrice(row.Get("price_sale"), Label("price_sale"), row.RowNumber, rowErrors, out var priceSale);
            TryReadCommission(row.Get("commission_rate"), row.RowNumber, rowErrors, out var commissionRate);
            TryReadBoolean(row.Get("featured"), row.RowNumber, rowErrors, out var featured);
            TryReadDisplayOrder(row.Get("display_order"), row.RowNumber, rowErrors, out var displayOrder);
            TryReadStatus(row.Get("status"), row.RowNumber, rowErrors, out var status);
            TryReadDate(row.Get("starts_at"), Label("starts_at"), "Bắt đầu", row.RowNumber, rowErrors, out var startsAt);
            TryReadDate(row.Get("ends_at"), Label("ends_at"), "Kết thúc", row.RowNumber, rowErrors, out var endsAt);

            NormalizedAffiliateProductInput? input = null;
            if (rowErrors.Count == 0 && category is not null && provider is not null)
            {
                var request = new AffiliateProductWriteRequest
                {
                    CategoryId = category.Id,
                    ProviderId = provider.Id,
                    Name = row.Get("name"),
                    Slug = row.Get("slug"),
                    ShortDescription = row.Get("short_description"),
                    Description = row.Get("description"),
                    ImageKey = row.Get("image_key"),
                    ImageUrl = row.Get("image_url"),
                    AffiliateUrl = row.Get("affiliate_url"),
                    PriceOriginal = priceOriginal,
                    PriceSale = priceSale,
                    CommissionRate = commissionRate,
                    Reason = row.Get("reason"),
                    CtaLabel = row.Get("cta_label"),
                    Featured = featured,
                    DisplayOrder = displayOrder,
                    Status = status,
                    StartsAt = startsAt,
                    EndsAt = endsAt,
                };
                try
                {
                    var allowedDomains = provider.AllowedDomains ?? string.Empty;
                    if (updateId is not null && updateTarget is not null)
                    {
                        input = AffiliateValidation.NormalizeUpdate(
                            request,
                            allowedDomains,
                            new ExistingAffiliateProductState(
                                updateTarget.Slug ?? string.Empty,
                                string.IsNullOrWhiteSpace(updateTarget.Status) ? AffiliateRules.DefaultStatus : updateTarget.Status));
                    }
                    else
                    {
                        input = AffiliateValidation.NormalizeCreate(request, allowedDomains);
                    }
                }
                catch (ApiException ex)
                {
                    rowErrors.Add(new AffiliateProductImportError(
                        row.RowNumber,
                        MapValidationField(ex.Message),
                        ex.Message));
                }
            }

            AffiliateProductImportOperation? operation = null;
            var targetId = Guid.Empty;
            if (input is not null)
            {
                var slugOwnerExists = existingBySlug.TryGetValue(input.Slug, out var slugOwner);
                if (slugOwnerExists && (updateId is null || slugOwner!.Id != updateId.Value))
                {
                    rowErrors.Add(new AffiliateProductImportError(
                        row.RowNumber,
                        Label("slug"),
                        "Slug đã được sử dụng bởi sản phẩm khác."));
                }
                if (plannedSlugs.TryGetValue(input.Slug, out var plannedRow))
                {
                    rowErrors.Add(new AffiliateProductImportError(
                        row.RowNumber,
                        Label("slug"),
                        $"Slug bị trùng với dòng {plannedRow} trong tệp."));
                }
                if (rowErrors.Count == 0)
                {
                    operation = updateId is not null
                        ? AffiliateProductImportOperation.Update
                        : AffiliateProductImportOperation.Create;
                    targetId = updateId ?? Guid.NewGuid();
                }
            }

            if (rowErrors.Count == 0 && input is not null && operation is not null)
            {
                planRows.Add(new AffiliateProductImportRow(row.RowNumber, operation.Value, targetId, input));
                if (operation == AffiliateProductImportOperation.Create)
                {
                    creates++;
                }
                else
                {
                    updates++;
                }
                plannedSlugs[input.Slug] = row.RowNumber;
            }
            errors.AddRange(rowErrors);
        }

        return new AffiliateProductImportPlan
        {
            TotalRows = parsed.Rows.Count,
            Creates = creates,
            Updates = updates,
            Errors = errors,
            Rows = planRows,
        };
    }

    private static void BuildProductsSheet(
        XlsxWorkbook workbook,
        IReadOnlyList<AffiliateImportCategory> categories,
        IReadOnlyList<AffiliateImportProvider> providers)
    {
        var sheet = workbook.AddWorksheet(SheetName);
        sheet.DefaultRowHeight = 20;
        sheet.ShowGridLines = true;
        sheet.FreezeRows = 1;
        sheet.AutoFilterReference = $"A1:{XlsxWorksheet.ColumnName(Columns.Count)}{MaxTemplateDataRow}";

        for (var index = 0; index < Columns.Count; index++)
        {
            var column = Columns[index];
            var columnNumber = index + 1;
            sheet.SetColumnWidth(columnNumber, column.Width);
            sheet.SetText(1, columnNumber, column.Required ? $"{column.Header} *" : column.Header, XlsxStyles.Header);
        }
        sheet.SetRowHeight(1, 32);

        for (var row = 2; row <= TemplatePreparedRows + 1; row++)
        {
            for (var columnNumber = 1; columnNumber <= Columns.Count; columnNumber++)
            {
                sheet.SetBlankStyle(row, columnNumber, BodyStyleFor(Columns[columnNumber - 1].Kind));
            }
        }

        sheet.AddListValidation(
            $"H2:H{MaxTemplateDataRow}",
            InlineList(AffiliateRules.ImageKeys),
            "Ảnh minh hoạ không hợp lệ",
            "Chọn một trong các mã ảnh minh hoạ trong danh sách.");
        sheet.AddListValidation(
            $"P2:P{MaxTemplateDataRow}",
            InlineList("Có", "Không"),
            "Giá trị không hợp lệ",
            "Chọn Có hoặc Không.");
        sheet.AddListValidation(
            $"R2:R{MaxTemplateDataRow}",
            InlineList("Đang hiển thị", "Đã ẩn"),
            "Trạng thái không hợp lệ",
            "Chọn Đang hiển thị hoặc Đã ẩn.");
        if (categories.Count > 0)
        {
            sheet.AddListValidation(
                $"B2:B{MaxTemplateDataRow}",
                $"'{ReferenceSheetName}'!$A$3:$A${2 + categories.Count}",
                "Danh mục không hợp lệ",
                $"Chọn danh mục trong sheet '{ReferenceSheetName}'.");
        }
        if (providers.Count > 0)
        {
            sheet.AddListValidation(
                $"C2:C{MaxTemplateDataRow}",
                $"'{ReferenceSheetName}'!$E$3:$E${2 + providers.Count}",
                "Nhà cung cấp không hợp lệ",
                $"Chọn nhà cung cấp trong sheet '{ReferenceSheetName}'.");
        }
    }

    private static void BuildGuideSheet(
        XlsxWorkbook workbook,
        IReadOnlyList<AffiliateImportCategory> categories,
        IReadOnlyList<AffiliateImportProvider> providers)
    {
        var sheet = workbook.AddWorksheet(GuideSheetName);
        sheet.DefaultRowHeight = 18;
        sheet.ShowGridLines = false;
        sheet.SetColumnWidth(1, 28);
        sheet.SetColumnWidth(2, 14);
        sheet.SetColumnWidth(3, 68);
        sheet.SetColumnWidth(4, 34);

        sheet.Merge(1, 1, 1, 4);
        sheet.SetText(1, 1, "Mẫu nhập sản phẩm Góc tiện ích Flushy", XlsxStyles.Title);
        sheet.SetRowHeight(1, 32);
        sheet.Merge(2, 1, 2, 4);
        sheet.SetText(
            2,
            1,
            $"Điền dữ liệu vào sheet '{SheetName}'. Hệ thống kiểm tra toàn bộ tệp trước khi ghi vào cơ sở dữ liệu.",
            XlsxStyles.Subtitle);
        sheet.SetRowHeight(2, 22);

        sheet.Merge(4, 1, 4, 4);
        sheet.SetText(4, 1, "Quy tắc nhập liệu", XlsxStyles.Section);
        sheet.SetRowHeight(4, 24);

        string[] rules =
        [
            $"Chỉ nhập dữ liệu trên sheet '{SheetName}'. Không xoá, đổi tên hoặc thêm cột ở dòng tiêu đề.",
            $"Cột có dấu * là bắt buộc. Tối đa {MaxRows:N0} dòng dữ liệu mỗi tệp; tệp .xlsx tối đa 5MB.",
            $"Để trống cột ID để tạo sản phẩm mới. Dán ID từ sheet '{ExistingSheetName}' để cập nhật sản phẩm đó.",
            $"Khi cập nhật, nên sao chép dòng hiện có từ sheet '{ExistingSheetName}' sang sheet '{SheetName}' rồi sửa để tránh mất dữ liệu tuỳ chọn.",
            $"Danh mục và nhà cung cấp chọn theo slug trong sheet '{ReferenceSheetName}'. Giá nhập theo VND, không cần ký hiệu tiền tệ.",
            "Thời gian tính theo giờ UTC, định dạng dd/mm/yyyy hh:mm. Có thể để trống nếu chiến dịch không giới hạn thời gian.",
            "Liên kết tiếp thị phải là HTTPS và thuộc tên miền được phép của nhà cung cấp.",
            "Hệ thống kiểm tra toàn bộ tệp trước khi ghi. Chỉ dữ liệu hợp lệ mới được nhập sau khi bạn xác nhận.",
        ];
        var row = 5;
        foreach (var rule in rules)
        {
            sheet.Merge(row, 1, row, 4);
            sheet.SetText(row, 1, rule, XlsxStyles.InstructionText);
            sheet.SetRowHeight(row, 24);
            row++;
        }

        row++;
        sheet.Merge(row, 1, row, 4);
        sheet.SetText(row, 1, "Mô tả các cột", XlsxStyles.Section);
        sheet.SetRowHeight(row, 24);
        row++;

        string[] headers = ["Cột", "Bắt buộc", "Mô tả", "Ví dụ"];
        for (var index = 0; index < headers.Length; index++)
        {
            sheet.SetText(row, index + 1, headers[index], XlsxStyles.InstructionHeader);
        }
        sheet.SetRowHeight(row, 24);
        row++;

        var firstCategorySlug = FirstNonEmpty(categories.Select(category => category.Slug), "wc-cuu-ho");
        var firstProvider = providers.FirstOrDefault();
        var providerSlug = FirstNonEmpty(providers.Select(provider => provider.Slug), "shopee");
        var providerDomain = FirstNonEmpty(
            (firstProvider?.AllowedDomains ?? string.Empty).Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            "shopee.vn");
        foreach (var column in Columns)
        {
            var (description, example) = FieldDocs(column.Code, firstCategorySlug, providerSlug, providerDomain);
            sheet.SetText(row, 1, column.Required ? $"{column.Header} *" : column.Header, XlsxStyles.BodyText);
            sheet.SetText(row, 2, column.Required ? "Bắt buộc" : "Tuỳ chọn", XlsxStyles.BodyCenter);
            sheet.SetText(row, 3, description, XlsxStyles.BodyText);
            sheet.SetText(row, 4, example, XlsxStyles.BodyText);
            sheet.SetRowHeight(row, 38);
            row++;
        }
    }

    private static (string Description, string Example) FieldDocs(
        string code,
        string categoryExample,
        string providerExample,
        string providerDomain) =>
        code switch
        {
            "id" => (
                $"Để trống để tạo mới. Dán ID (UUID) từ sheet '{ExistingSheetName}' để cập nhật sản phẩm.",
                "Để trống"),
            "category_slug" => (
                $"Slug danh mục lấy từ sheet '{ReferenceSheetName}'.",
                categoryExample),
            "provider_slug" => (
                $"Slug nhà cung cấp lấy từ sheet '{ReferenceSheetName}'.",
                providerExample),
            "name" => (
                "Tên hiển thị trên app, tối đa 200 ký tự.",
                "Gói khăn ướt du lịch"),
            "slug" => (
                "Tối đa 120 ký tự, không dấu. Để trống để tự tạo từ tên hoặc giữ nguyên khi cập nhật.",
                "goi-khan-uot-du-lich"),
            "short_description" => (
                "Mô tả ngắn hiển thị trên thẻ sản phẩm, tối đa 500 ký tự.",
                "Gọn nhẹ, tiện mang theo"),
            "description" => (
                "Mô tả chi tiết, tối đa 5.000 ký tự.",
                "Thông tin chi tiết về sản phẩm và cách sử dụng."),
            "image_key" => (
                "Chọn một trong 5 mã ảnh minh hoạ. Để trống để app tự chọn ảnh theo bộ sưu tập.",
                "AFFILIATE_COLLECTION_WC"),
            "image_url" => (
                "Liên kết HTTPS tới ảnh sản phẩm, tối đa 2.000 ký tự.",
                $"https://{providerDomain}/anh.jpg"),
            "affiliate_url" => (
                "Liên kết tiếp thị HTTPS, tối đa 2.000 ký tự và thuộc tên miền cho phép của nhà cung cấp.",
                $"https://{providerDomain}/san-pham-mau"),
            "price_original" => (
                "Giá gốc (VND), số nguyên không âm. Giá bán không được lớn hơn giá gốc.",
                "25000"),
            "price_sale" => (
                "Giá bán (VND), số nguyên không âm.",
                "19000"),
            "commission_rate" => (
                "Hoa hồng từ 0 đến 100 (%), tối đa 2 chữ số thập phân.",
                "8,5"),
            "reason" => (
                "Lý do gợi ý hiển thị trên app, tối đa 300 ký tự.",
                "Gọn trong túi áo"),
            "cta_label" => (
                $"Nhãn nút kêu gọi hành động, tối đa 60 ký tự. Mặc định '{AffiliateRules.DefaultCtaLabel}'.",
                "Xem ưu đãi"),
            "featured" => (
                "Chọn Có hoặc Không. Sản phẩm nổi bật được ưu tiên hiển thị.",
                "Có"),
            "display_order" => (
                $"Số nguyên từ 0 đến {AffiliateRules.MaxDisplayOrder:N0}. Số nhỏ hiển thị trước. Mặc định 0.",
                "1"),
            "status" => (
                "Chọn Đang hiển thị hoặc Đã ẩn. Sản phẩm mới mặc định Đang hiển thị.",
                "Đang hiển thị"),
            "starts_at" => (
                "Thời gian bắt đầu chiến dịch (giờ UTC), định dạng dd/mm/yyyy hh:mm.",
                "01/12/2026 08:00"),
            "ends_at" => (
                "Thời gian kết thúc (giờ UTC), phải sau thời gian bắt đầu.",
                "31/12/2026 23:59"),
            _ => (string.Empty, string.Empty),
        };

    private static void BuildReferenceSheet(
        XlsxWorkbook workbook,
        IReadOnlyList<AffiliateImportCategory> categories,
        IReadOnlyList<AffiliateImportProvider> providers)
    {
        var sheet = workbook.AddWorksheet(ReferenceSheetName);
        sheet.DefaultRowHeight = 19;
        sheet.ShowGridLines = false;
        sheet.SetColumnWidth(1, 22);
        sheet.SetColumnWidth(2, 36);
        sheet.SetColumnWidth(3, 16);
        sheet.SetColumnWidth(4, 3);
        sheet.SetColumnWidth(5, 22);
        sheet.SetColumnWidth(6, 28);
        sheet.SetColumnWidth(7, 16);
        sheet.SetColumnWidth(8, 36);

        sheet.Merge(1, 1, 1, 3);
        sheet.SetText(1, 1, "Danh mục hiện có", XlsxStyles.Section);
        sheet.Merge(1, 5, 1, 8);
        sheet.SetText(1, 5, "Nhà cung cấp hiện có", XlsxStyles.Section);
        sheet.SetRowHeight(1, 24);

        string[] categoryHeaders = ["Slug", "Tên danh mục", "Trạng thái"];
        for (var index = 0; index < categoryHeaders.Length; index++)
        {
            sheet.SetText(2, index + 1, categoryHeaders[index], XlsxStyles.Header);
        }
        string[] providerHeaders = ["Slug", "Tên nhà cung cấp", "Trạng thái", "Tên miền cho phép"];
        for (var index = 0; index < providerHeaders.Length; index++)
        {
            sheet.SetText(2, 5 + index, providerHeaders[index], XlsxStyles.Header);
        }
        sheet.SetRowHeight(2, 24);

        if (categories.Count == 0)
        {
            sheet.Merge(3, 1, 3, 3);
            sheet.SetText(
                3,
                1,
                "Chưa có danh mục. Hãy tạo danh mục trong trang quản trị trước khi nhập sản phẩm.",
                XlsxStyles.InstructionText);
        }
        else
        {
            var row = 3;
            foreach (var category in categories)
            {
                sheet.SetText(row, 1, category.Slug, XlsxStyles.BodyText);
                sheet.SetText(row, 2, category.Name, XlsxStyles.BodyText);
                sheet.SetText(row, 3, StatusExcelLabel(category.Status), XlsxStyles.BodyCenter);
                row++;
            }
        }

        if (providers.Count == 0)
        {
            sheet.Merge(3, 5, 3, 8);
            sheet.SetText(
                3,
                5,
                "Chưa có nhà cung cấp. Hãy tạo nhà cung cấp trong trang quản trị trước khi nhập sản phẩm.",
                XlsxStyles.InstructionText);
        }
        else
        {
            var row = 3;
            foreach (var provider in providers)
            {
                sheet.SetText(row, 5, provider.Slug, XlsxStyles.BodyText);
                sheet.SetText(row, 6, provider.Name, XlsxStyles.BodyText);
                sheet.SetText(row, 7, StatusExcelLabel(provider.Status), XlsxStyles.BodyCenter);
                sheet.SetText(row, 8, provider.AllowedDomains, XlsxStyles.BodyText);
                row++;
            }
        }
    }

    private static void BuildExistingProductsSheet(XlsxWorkbook workbook, IReadOnlyList<AffiliateTemplateProduct> products)
    {
        var sheet = workbook.AddWorksheet(ExistingSheetName);
        sheet.DefaultRowHeight = 20;
        sheet.ShowGridLines = true;
        sheet.FreezeRows = 1;

        for (var index = 0; index < Columns.Count; index++)
        {
            var column = Columns[index];
            var columnNumber = index + 1;
            sheet.SetColumnWidth(columnNumber, column.Width);
            sheet.SetText(1, columnNumber, column.Header, XlsxStyles.Header);
        }
        sheet.SetRowHeight(1, 32);

        if (products.Count == 0)
        {
            sheet.Merge(2, 1, 2, 4);
            sheet.SetText(
                2,
                1,
                $"Chưa có sản phẩm nào. Bạn có thể thêm mới bằng cách điền vào sheet '{SheetName}'.",
                XlsxStyles.InstructionText);
            return;
        }

        var row = 2;
        foreach (var product in products)
        {
            sheet.SetText(row, 1, product.Id.ToString(), XlsxStyles.BodyText);
            sheet.SetText(row, 2, product.CategorySlug, XlsxStyles.BodyText);
            sheet.SetText(row, 3, product.ProviderSlug, XlsxStyles.BodyText);
            sheet.SetText(row, 4, product.Name, XlsxStyles.BodyText);
            sheet.SetText(row, 5, product.Slug, XlsxStyles.BodyText);
            sheet.SetText(row, 6, product.ShortDescription, XlsxStyles.BodyText);
            sheet.SetText(row, 7, product.Description, XlsxStyles.BodyText);
            sheet.SetText(row, 8, product.ImageKey, XlsxStyles.BodyText);
            sheet.SetText(row, 9, product.ImageUrl, XlsxStyles.BodyText);
            sheet.SetText(row, 10, product.AffiliateUrl, XlsxStyles.BodyText);
            if (product.PriceOriginal is long priceOriginal)
            {
                sheet.SetNumber(row, 11, priceOriginal, XlsxStyles.BodyCurrency);
            }
            else
            {
                sheet.SetBlankStyle(row, 11, XlsxStyles.BodyCurrency);
            }
            if (product.PriceSale is long priceSale)
            {
                sheet.SetNumber(row, 12, priceSale, XlsxStyles.BodyCurrency);
            }
            else
            {
                sheet.SetBlankStyle(row, 12, XlsxStyles.BodyCurrency);
            }
            if (product.CommissionRate is decimal commissionRate)
            {
                sheet.SetNumber(row, 13, (double)commissionRate, XlsxStyles.BodyDecimal);
            }
            else
            {
                sheet.SetBlankStyle(row, 13, XlsxStyles.BodyDecimal);
            }
            sheet.SetText(row, 14, product.Reason, XlsxStyles.BodyText);
            sheet.SetText(row, 15, product.CtaLabel, XlsxStyles.BodyText);
            sheet.SetText(row, 16, product.Featured ? "Có" : "Không", XlsxStyles.BodyCenter);
            sheet.SetNumber(row, 17, product.DisplayOrder, XlsxStyles.BodyInteger);
            sheet.SetText(row, 18, StatusExcelLabel(product.Status), XlsxStyles.BodyCenter);
            if (product.StartsAt is DateTime startsAt)
            {
                sheet.SetNumber(row, 19, ToExcelDate(startsAt), XlsxStyles.BodyDate);
            }
            else
            {
                sheet.SetBlankStyle(row, 19, XlsxStyles.BodyDate);
            }
            if (product.EndsAt is DateTime endsAt)
            {
                sheet.SetNumber(row, 20, ToExcelDate(endsAt), XlsxStyles.BodyDate);
            }
            else
            {
                sheet.SetBlankStyle(row, 20, XlsxStyles.BodyDate);
            }
            sheet.SetRowHeight(row, 36);
            row++;
        }
        sheet.AutoFilterReference = $"A1:{XlsxWorksheet.ColumnName(Columns.Count)}{row - 1}";
    }

    private static int BodyStyleFor(AffiliateProductColumnKind kind) =>
        kind switch
        {
            AffiliateProductColumnKind.Price => XlsxStyles.BodyCurrency,
            AffiliateProductColumnKind.Commission => XlsxStyles.BodyDecimal,
            AffiliateProductColumnKind.DateTime => XlsxStyles.BodyDate,
            AffiliateProductColumnKind.Boolean or AffiliateProductColumnKind.Status => XlsxStyles.BodyCenter,
            AffiliateProductColumnKind.DisplayOrder => XlsxStyles.BodyInteger,
            _ => XlsxStyles.BodyText,
        };

    private static string StatusExcelLabel(string? status) =>
        (status ?? string.Empty).Trim().ToUpperInvariant() switch
        {
            "HIDDEN" => "Đã ẩn",
            "ACTIVE" => "Đang hiển thị",
            _ => status ?? string.Empty,
        };

    private static string InlineList(params string[] values) => $"\"{string.Join(",", values)}\"";

    private static double ToExcelDate(DateTime value)
    {
        var utc = value.Kind switch
        {
            DateTimeKind.Local => value.ToUniversalTime(),
            DateTimeKind.Utc => value,
            _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
        };
        return utc.ToOADate();
    }

    private static string FirstNonEmpty(IEnumerable<string> values, string fallback) =>
        values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value))?.Trim() ?? fallback;

    private static Dictionary<string, AffiliateImportCategory> BuildCategoryLookup(IReadOnlyList<AffiliateImportCategory> categories)
    {
        var lookup = new Dictionary<string, AffiliateImportCategory>(StringComparer.Ordinal);
        foreach (var category in categories)
        {
            AddLookup(lookup, category.Slug, category);
            AddLookup(lookup, AffiliateValidation.NormalizeSlugText(category.Slug), category);
            AddLookup(lookup, category.Name, category);
        }
        return lookup;
    }

    private static Dictionary<string, AffiliateImportProvider> BuildProviderLookup(IReadOnlyList<AffiliateImportProvider> providers)
    {
        var lookup = new Dictionary<string, AffiliateImportProvider>(StringComparer.Ordinal);
        foreach (var provider in providers)
        {
            AddLookup(lookup, provider.Slug, provider);
            AddLookup(lookup, AffiliateValidation.NormalizeSlugText(provider.Slug), provider);
            AddLookup(lookup, provider.Name, provider);
        }
        return lookup;
    }

    private static void AddLookup<T>(Dictionary<string, T> lookup, string? rawKey, T value)
    {
        var key = NormalizeLookupKey(rawKey);
        if (key.Length > 0)
        {
            lookup.TryAdd(key, value);
        }
    }

    private static string NormalizeLookupKey(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return string.Empty;
        }
        return AffiliateValidation.NormalizeSlugText(raw.Trim());
    }

    private static string NormalizeHeaderKey(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }
        var trimmed = value.Trim().Trim('*').Trim();
        return AffiliateValidation.NormalizeSlugText(trimmed).Replace('-', ' ');
    }

    private static Dictionary<string, string> BuildHeaderAliases()
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var column in Columns)
        {
            RegisterAlias(map, column.Code, column.Code);
            RegisterAlias(map, column.Header, column.Code);
        }
        (string Alias, string Code)[] extras =
        [
            ("product id", "id"),
            ("ma san pham", "id"),
            ("category", "category_slug"),
            ("category slug", "category_slug"),
            ("danh muc san pham", "category_slug"),
            ("provider", "provider_slug"),
            ("provider slug", "provider_slug"),
            ("ten", "name"),
            ("product name", "name"),
            ("ten sp", "name"),
            ("duong dan", "slug"),
            ("short description", "short_description"),
            ("mo ta", "description"),
            ("description", "description"),
            ("image key", "image_key"),
            ("ma anh", "image_key"),
            ("image url", "image_url"),
            ("link anh", "image_url"),
            ("affiliate url", "affiliate_url"),
            ("link tiep thi", "affiliate_url"),
            ("link aff", "affiliate_url"),
            ("gia goc (vnd)", "price_original"),
            ("original price", "price_original"),
            ("gia ban (vnd)", "price_sale"),
            ("gia uu dai", "price_sale"),
            ("sale price", "price_sale"),
            ("hoa hong (%)", "commission_rate"),
            ("commission", "commission_rate"),
            ("commission rate", "commission_rate"),
            ("ly do", "reason"),
            ("reason", "reason"),
            ("cta", "cta_label"),
            ("cta label", "cta_label"),
            ("featured", "featured"),
            ("thu tu", "display_order"),
            ("display order", "display_order"),
            ("status", "status"),
            ("ngay bat dau", "starts_at"),
            ("starts at", "starts_at"),
            ("start", "starts_at"),
            ("ngay ket thuc", "ends_at"),
            ("ends at", "ends_at"),
            ("end", "ends_at"),
        ];
        foreach (var (alias, code) in extras)
        {
            RegisterAlias(map, alias, code);
        }
        return map;
    }

    private static void RegisterAlias(Dictionary<string, string> map, string? alias, string code)
    {
        var key = NormalizeHeaderKey(alias);
        if (key.Length > 0)
        {
            map.TryAdd(key, code);
        }
    }

    private static string Label(string code) => ColumnsByCode[code].Header;

    private static void RequireExcelText(
        ParsedAffiliateProductRow row,
        string code,
        List<AffiliateProductImportError> errors)
    {
        if (string.IsNullOrWhiteSpace(row.Get(code)))
        {
            var label = Label(code);
            errors.Add(new AffiliateProductImportError(
                row.RowNumber,
                label,
                $"{label} không được để trống."));
        }
    }

    private static void TryReadPrice(
        string? raw,
        string field,
        int row,
        List<AffiliateProductImportError> errors,
        out long? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        var stripped = StripCurrencySuffix(raw);
        if (!TryParseNonNegativeInteger(stripped, out var parsed))
        {
            errors.Add(new AffiliateProductImportError(
                row,
                field,
                $"{field} phải là số nguyên không âm."));
            return;
        }
        value = parsed;
    }

    private static string StripCurrencySuffix(string raw)
    {
        var text = raw.Trim();
        var changed = true;
        while (changed && text.Length > 0)
        {
            changed = false;
            foreach (var suffix in CurrencySuffixes)
            {
                if (text.EndsWith(suffix, StringComparison.OrdinalIgnoreCase))
                {
                    text = text[..^suffix.Length].TrimEnd();
                    changed = true;
                    break;
                }
            }
        }
        return text;
    }

    private static bool TryParseNonNegativeInteger(string? raw, out long value)
    {
        value = 0;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return false;
        }
        var compact = new System.Text.StringBuilder(raw.Length);
        foreach (var character in raw.Trim())
        {
            if (character is ' ' or '\u00A0' or '\u202F')
            {
                continue;
            }
            compact.Append(character);
        }
        var text = compact.ToString();
        if (text.Length == 0)
        {
            return false;
        }
        foreach (var character in text)
        {
            if (character is not (>= '0' and <= '9' or '.' or ','))
            {
                return false;
            }
        }

        var hasDot = text.Contains('.');
        var hasComma = text.Contains(',');
        if (hasDot && hasComma)
        {
            return false;
        }
        var separator = hasDot ? '.' : hasComma ? ',' : '\0';
        if (separator == '\0')
        {
            return long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out value);
        }

        var parts = text.Split(separator);
        if (parts.Length == 2)
        {
            var before = parts[0];
            var after = parts[1];
            if (after.Length is >= 1 and <= 2 && after.All(character => character == '0')
                && before.Length > 0 && before.All(character => character is >= '0' and <= '9'))
            {
                return long.TryParse(before, NumberStyles.None, CultureInfo.InvariantCulture, out value);
            }
            if (before.Length is 0 or > 3 || after.Length != 3)
            {
                return false;
            }
            return long.TryParse(before + after, NumberStyles.None, CultureInfo.InvariantCulture, out value);
        }
        if (parts.Length > 2)
        {
            if (parts[0].Length is 0 or > 3)
            {
                return false;
            }
            var builder = new System.Text.StringBuilder(parts[0]);
            for (var index = 1; index < parts.Length; index++)
            {
                if (parts[index].Length != 3)
                {
                    return false;
                }
                builder.Append(parts[index]);
            }
            return long.TryParse(builder.ToString(), NumberStyles.None, CultureInfo.InvariantCulture, out value);
        }
        return false;
    }

    private static void TryReadCommission(
        string? raw,
        int row,
        List<AffiliateProductImportError> errors,
        out decimal? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        var text = raw.Trim();
        if (text.EndsWith('%'))
        {
            text = text[..^1].TrimEnd();
        }
        text = text.Replace(',', '.');
        if (text.Length == 0 || !decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var parsed))
        {
            errors.Add(new AffiliateProductImportError(
                row,
                Label("commission_rate"),
                "Hoa hồng (%) phải là số từ 0 đến 100."));
            return;
        }
        value = parsed;
    }

    private static void TryReadBoolean(
        string? raw,
        int row,
        List<AffiliateProductImportError> errors,
        out bool? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        var key = raw.Trim().ToLowerInvariant();
        if (BooleanValues.TryGetValue(key, out var parsed))
        {
            value = parsed;
            return;
        }
        errors.Add(new AffiliateProductImportError(
            row,
            Label("featured"),
            "Nổi bật phải là 'Có' hoặc 'Không'."));
    }

    private static void TryReadDisplayOrder(
        string? raw,
        int row,
        List<AffiliateProductImportError> errors,
        out int? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        if (!TryParseNonNegativeInteger(raw, out var parsed) || parsed > int.MaxValue)
        {
            errors.Add(new AffiliateProductImportError(
                row,
                Label("display_order"),
                $"Thứ tự hiển thị phải là số nguyên từ 0 đến {AffiliateRules.MaxDisplayOrder:N0}."));
            return;
        }
        value = (int)parsed;
    }

    private static void TryReadStatus(
        string? raw,
        int row,
        List<AffiliateProductImportError> errors,
        out string? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        switch (NormalizeHeaderKey(raw))
        {
            case "active":
            case "dang hien thi":
            case "hien thi":
            case "dang bat":
            case "bat":
                value = "ACTIVE";
                return;
            case "hidden":
            case "da an":
            case "dang an":
            case "an":
                value = "HIDDEN";
                return;
            default:
                errors.Add(new AffiliateProductImportError(
                    row,
                    Label("status"),
                    "Trạng thái phải là 'Đang hiển thị' hoặc 'Đã ẩn'."));
                return;
        }
    }

    private static void TryReadDate(
        string? raw,
        string field,
        string label,
        int row,
        List<AffiliateProductImportError> errors,
        out DateTime? value)
    {
        value = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return;
        }
        var text = raw.Trim();
        if (double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial)
            && serial >= 20000d
            && serial < 2958466d)
        {
            try
            {
                value = DateTime.SpecifyKind(DateTime.FromOADate(serial), DateTimeKind.Utc);
                return;
            }
            catch (ArgumentException)
            {
            }
        }
        if (DateTime.TryParseExact(text, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var exact))
        {
            value = DateTime.SpecifyKind(exact, DateTimeKind.Utc);
            return;
        }
        if (DateTimeOffset.TryParse(
                text,
                CultureInfo.InvariantCulture,
                DateTimeStyles.AllowWhiteSpaces | DateTimeStyles.AssumeUniversal,
                out var offset))
        {
            value = offset.UtcDateTime;
            return;
        }
        errors.Add(new AffiliateProductImportError(
            row,
            field,
            $"{label} phải theo định dạng dd/mm/yyyy hh:mm (giờ UTC) hoặc ISO 8601."));
    }

    private static string? MapValidationField(string message)
    {
        if (message.StartsWith("Tên sản phẩm", StringComparison.Ordinal))
        {
            return Label("name");
        }
        if (message.StartsWith("Không thể tạo slug", StringComparison.Ordinal)
            || message.StartsWith("Slug", StringComparison.Ordinal))
        {
            return Label("slug");
        }
        if (message.StartsWith("Mô tả ngắn", StringComparison.Ordinal))
        {
            return Label("short_description");
        }
        if (message.StartsWith("Mô tả chi tiết", StringComparison.Ordinal))
        {
            return Label("description");
        }
        if (message.StartsWith("Ảnh minh hoạ", StringComparison.Ordinal))
        {
            return Label("image_key");
        }
        if (message.StartsWith("Ảnh sản phẩm", StringComparison.Ordinal))
        {
            return Label("image_url");
        }
        if (message.StartsWith("Liên kết tiếp thị", StringComparison.Ordinal)
            || message.StartsWith("Tên miền của liên kết", StringComparison.Ordinal))
        {
            return Label("affiliate_url");
        }
        if (message.StartsWith("Giá gốc", StringComparison.Ordinal))
        {
            return Label("price_original");
        }
        if (message.StartsWith("Giá bán", StringComparison.Ordinal))
        {
            return Label("price_sale");
        }
        if (message.StartsWith("Hoa hồng", StringComparison.Ordinal))
        {
            return Label("commission_rate");
        }
        if (message.StartsWith("Lý do gợi ý", StringComparison.Ordinal))
        {
            return Label("reason");
        }
        if (message.StartsWith("Nhãn nút", StringComparison.Ordinal))
        {
            return Label("cta_label");
        }
        if (message.StartsWith("Thứ tự hiển thị", StringComparison.Ordinal))
        {
            return Label("display_order");
        }
        if (message.StartsWith("Trạng thái sản phẩm", StringComparison.Ordinal))
        {
            return Label("status");
        }
        if (message.StartsWith("Thời gian kết thúc", StringComparison.Ordinal))
        {
            return Label("ends_at");
        }
        if (message.StartsWith("Thời gian bắt đầu", StringComparison.Ordinal))
        {
            return Label("starts_at");
        }
        if (message.StartsWith("Danh mục", StringComparison.Ordinal))
        {
            return Label("category_slug");
        }
        if (message.StartsWith("Nhà cung cấp", StringComparison.Ordinal)
            || message.StartsWith("Cần ít nhất", StringComparison.Ordinal))
        {
            return Label("provider_slug");
        }
        return null;
    }
}
