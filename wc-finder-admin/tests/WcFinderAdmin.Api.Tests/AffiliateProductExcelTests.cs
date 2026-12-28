using System.Globalization;
using System.IO.Compression;
using System.Xml.Linq;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class AffiliateProductExcelTests
{
    private static readonly Guid CategoryWcId = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid CategoryTravelId = Guid.Parse("22222222-2222-4222-8222-222222222222");
    private static readonly Guid ProviderShopeeId = Guid.Parse("a1111111-1111-4111-8111-111111111111");
    private static readonly Guid ProviderTikiId = Guid.Parse("a2222222-2222-4222-8222-222222222222");
    private static readonly Guid ExistingProductId = Guid.Parse("b0000000-0000-4000-8000-000000000001");
    private static readonly Guid OtherProductId = Guid.Parse("b0000000-0000-4000-8000-000000000002");

    [Fact]
    public void Columns_define_the_twenty_column_contract()
    {
        Assert.Equal(20, AffiliateProductExcel.Columns.Count);
        Assert.Equal(
            [
                "id", "category_slug", "provider_slug", "name", "slug", "short_description",
                "description", "image_key", "image_url", "affiliate_url", "price_original",
                "price_sale", "commission_rate", "reason", "cta_label", "featured",
                "display_order", "status", "starts_at", "ends_at",
            ],
            AffiliateProductExcel.Columns.Select(column => column.Code));
        Assert.Equal(
            [
                "ID", "Danh mục *", "Nhà cung cấp *", "Tên sản phẩm *", "Slug", "Mô tả ngắn *",
                "Mô tả chi tiết", "Ảnh minh hoạ", "URL ảnh", "Liên kết tiếp thị *",
                "Giá gốc (₫)", "Giá bán (₫)", "Hoa hồng (%)", "Lý do gợi ý *", "Nhãn nút",
                "Nổi bật", "Thứ tự hiển thị", "Trạng thái", "Bắt đầu", "Kết thúc",
            ],
            AffiliateProductExcel.Columns.Select(column => column.Required ? $"{column.Header} *" : column.Header));
    }

    [Fact]
    public void BuildTemplate_writes_products_guide_reference_and_existing_sheets()
    {
        var bytes = AffiliateProductExcel.BuildTemplate(
            SampleCategories(),
            SampleProviders(),
            [SampleProduct()]);

        Assert.NotEmpty(bytes);
        using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        Assert.NotNull(archive.GetEntry("[Content_Types].xml"));
        Assert.NotNull(archive.GetEntry("_rels/.rels"));
        Assert.NotNull(archive.GetEntry("xl/workbook.xml"));
        Assert.NotNull(archive.GetEntry("xl/_rels/workbook.xml.rels"));
        Assert.NotNull(archive.GetEntry("xl/styles.xml"));
        for (var index = 1; index <= 4; index++)
        {
            var entry = archive.GetEntry($"xl/worksheets/sheet{index}.xml");
            Assert.NotNull(entry);
            using var stream = entry!.Open();
            Assert.NotNull(XDocument.Load(stream));
        }

        var products = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.SheetName);
        Assert.Equal(AffiliateProductExcel.SheetName, products.Name);
        var header = Assert.Single(products.Rows);
        Assert.Equal(1, header.RowNumber);
        Assert.Equal(
            AffiliateProductExcel.Columns.Select(column => column.Required ? $"{column.Header} *" : column.Header),
            Enumerable.Range(1, 20).Select(column => header.Cells[column]));

        var guide = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.GuideSheetName);
        var guideText = string.Join("\n", guide.Rows.SelectMany(row => row.Cells.Values));
        Assert.Contains("Mẫu nhập sản phẩm Góc tiện ích Flushy", guideText);
        Assert.Contains("Quy tắc nhập liệu", guideText);
        Assert.Contains("Mô tả các cột", guideText);
        Assert.Contains("wc-cuu-ho", guideText);

        var reference = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.ReferenceSheetName);
        Assert.Equal("wc-cuu-ho", reference.Rows[2].Cells[1]);
        Assert.Equal("Bộ cứu hộ khi đi WC công cộng", reference.Rows[2].Cells[2]);
        Assert.Equal("Đang hiển thị", reference.Rows[2].Cells[3]);
        Assert.Equal("shopee", reference.Rows[2].Cells[5]);
        Assert.Equal("Shopee", reference.Rows[2].Cells[6]);
        Assert.Equal("shopee.vn, s.shopee.vn", reference.Rows[2].Cells[8]);
        Assert.Equal("du-lich", reference.Rows[3].Cells[1]);
        Assert.Equal("Đã ẩn", reference.Rows[3].Cells[3]);
        Assert.Equal("tiki", reference.Rows[3].Cells[5]);
        Assert.Equal("Đã ẩn", reference.Rows[3].Cells[7]);

        var existing = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.ExistingSheetName);
        Assert.Equal(2, existing.Rows.Count);
        Assert.Equal("ID", existing.Rows[0].Cells[1]);
        var productRow = existing.Rows[1].Cells;
        Assert.Equal(ExistingProductId.ToString(), productRow[1]);
        Assert.Equal("wc-cuu-ho", productRow[2]);
        Assert.Equal("shopee", productRow[3]);
        Assert.Equal("Gói khăn ướt du lịch", productRow[4]);
        Assert.Equal("goi-khan-uot-du-lich", productRow[5]);
        Assert.Equal("Gọn nhẹ, tiện mang theo", productRow[6]);
        Assert.Equal("Mô tả dài hơn", productRow[7]);
        Assert.Equal("AFFILIATE_COLLECTION_WC", productRow[8]);
        Assert.Equal("https://cdn.shopee.vn/anh.jpg", productRow[9]);
        Assert.Equal("https://s.shopee.vn/abc", productRow[10]);
        Assert.Equal("25000", productRow[11]);
        Assert.Equal("19000", productRow[12]);
        Assert.Equal("8.5", productRow[13]);
        Assert.Equal("Gọn trong túi áo", productRow[14]);
        Assert.Equal("Xem ưu đãi", productRow[15]);
        Assert.Equal("Có", productRow[16]);
        Assert.Equal("2", productRow[17]);
        Assert.Equal("Đang hiển thị", productRow[18]);
        Assert.Equal(
            new DateTime(2026, 12, 1, 1, 0, 0, DateTimeKind.Utc).ToOADate().ToString("R", CultureInfo.InvariantCulture),
            productRow[19]);
        Assert.Equal(
            new DateTime(2026, 12, 31, 16, 59, 0, DateTimeKind.Utc).ToOADate().ToString("R", CultureInfo.InvariantCulture),
            productRow[20]);
    }

    [Fact]
    public void Template_sheet_has_frozen_header_filter_widths_and_dropdown_validations()
    {
        var bytes = AffiliateProductExcel.BuildTemplate(SampleCategories(), SampleProviders(), []);
        using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        var sheet = LoadEntryXml(archive, "xl/worksheets/sheet1.xml");
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

        var pane = sheet.Descendants(ns + "pane").Single();
        Assert.Equal("1", pane.Attribute("ySplit")?.Value);
        Assert.Equal("frozen", pane.Attribute("state")?.Value);
        Assert.Equal("A1:T5001", sheet.Descendants(ns + "autoFilter").Single().Attribute("ref")?.Value);
        Assert.Equal(20, sheet.Descendants(ns + "cols").Single().Elements(ns + "col").Count());

        var validations = sheet.Descendants(ns + "dataValidation").ToList();
        Assert.Equal(5, validations.Count);
        var formulas = validations.ToDictionary(
            validation => validation.Attribute("sqref")!.Value,
            validation => validation.Element(ns + "formula1")!.Value);
        Assert.Equal("'Danh mục và NCC'!$A$3:$A$4", formulas["B2:B5001"]);
        Assert.Equal("'Danh mục và NCC'!$E$3:$E$4", formulas["C2:C5001"]);
        Assert.Contains("AFFILIATE_COLLECTION_WC", formulas["H2:H5001"]);
        Assert.Equal("\"Có,Không\"", formulas["P2:P5001"]);
        Assert.Equal("\"Đang hiển thị,Đã ẩn\"", formulas["R2:R5001"]);

        var styles = LoadEntryXml(archive, "xl/styles.xml");
        Assert.Equal("13", styles.Root!.Element(ns + "cellXfs")!.Attribute("count")?.Value);
        Assert.Equal(3, styles.Descendants(ns + "numFmt").Count());
        Assert.Contains(styles.Descendants(ns + "numFmt"), fmt => fmt.Attribute("formatCode")?.Value == "dd/mm/yyyy hh:mm");
        Assert.Contains(styles.Descendants(ns + "numFmt"), fmt => fmt.Attribute("formatCode")?.Value == "#,##0");
    }

    [Fact]
    public void Template_without_reference_data_has_notes_and_no_list_validations()
    {
        var bytes = AffiliateProductExcel.BuildTemplate(
            Array.Empty<AffiliateImportCategory>(),
            Array.Empty<AffiliateImportProvider>(),
            Array.Empty<AffiliateTemplateProduct>());

        var reference = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.ReferenceSheetName);
        var referenceText = string.Join("\n", reference.Rows.SelectMany(row => row.Cells.Values));
        Assert.Contains("Chưa có danh mục", referenceText);
        Assert.Contains("Chưa có nhà cung cấp", referenceText);

        var existing = XlsxReader.ReadSheet(bytes, AffiliateProductExcel.ExistingSheetName);
        Assert.Contains("Chưa có sản phẩm nào", existing.Rows[1].Cells[1]);

        using var archive = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        var sheet = LoadEntryXml(archive, "xl/worksheets/sheet1.xml");
        var sqrefs = sheet.Descendants(ns + "dataValidation")
            .Select(validation => validation.Attribute("sqref")!.Value)
            .ToList();
        Assert.DoesNotContain("B2:B5001", sqrefs);
        Assert.DoesNotContain("C2:C5001", sqrefs);
        Assert.Contains("H2:H5001", sqrefs);
    }

    [Fact]
    public void ParseFile_accepts_blank_template_sheet_and_reports_missing_data_rows()
    {
        var bytes = AffiliateProductExcel.BuildTemplate(SampleCategories(), SampleProviders(), []);

        var parsed = AffiliateProductExcel.ParseFile(bytes);

        var error = Assert.Single(parsed.Errors);
        Assert.Equal(1, error.Row);
        Assert.Null(error.Field);
        Assert.Contains("chưa có dòng dữ liệu nào", error.Message);
        Assert.Empty(parsed.Rows);
    }

    [Fact]
    public void ParseFile_reads_shared_strings_booleans_numbers_inline_strings_and_rich_text()
    {
        using var memory = new MemoryStream();
        using (var archive = new ZipArchive(memory, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteText(archive, "xl/workbook.xml", """
                <?xml version="1.0" encoding="utf-8"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  <sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets>
                </workbook>
                """);
            WriteText(archive, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" encoding="utf-8"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/data.xml"/>
                </Relationships>
                """);
            WriteText(archive, "xl/sharedStrings.xml", """
                <?xml version="1.0" encoding="utf-8"?>
                <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="2" uniqueCount="2">
                  <si><t>Hello</t></si>
                  <si><r><t>Rich </t></r><r><t>Text</t></r></si>
                </sst>
                """);
            WriteText(archive, "xl/worksheets/data.xml", """
                <?xml version="1.0" encoding="utf-8"?>
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                  <sheetData>
                    <row r="1">
                      <c r="A1" t="s"><v>0</v></c>
                      <c r="B1" t="s"><v>1</v></c>
                      <c r="C1" t="b"><v>1</v></c>
                      <c r="D1"><v>123.5</v></c>
                    </row>
                    <row r="3">
                      <c r="B3" t="inlineStr"><is><t xml:space="preserve">  padded  </t></is></c>
                      <c r="C3" t="b"><v>0</v></c>
                    </row>
                    <row r="4"><c r="A4" t="inlineStr"><is><t>   </t></is></c></row>
                  </sheetData>
                </worksheet>
                """);
        }

        var sheet = XlsxReader.ReadSheet(memory.ToArray(), "Data");

        Assert.Equal("Data", sheet.Name);
        Assert.Equal(2, sheet.Rows.Count);
        Assert.Equal(1, sheet.Rows[0].RowNumber);
        Assert.Equal("Hello", sheet.Rows[0].Cells[1]);
        Assert.Equal("Rich Text", sheet.Rows[0].Cells[2]);
        Assert.Equal("TRUE", sheet.Rows[0].Cells[3]);
        Assert.Equal("123.5", sheet.Rows[0].Cells[4]);
        Assert.Equal(3, sheet.Rows[1].RowNumber);
        Assert.Equal("  padded  ", sheet.Rows[1].Cells[2]);
        Assert.Equal("FALSE", sheet.Rows[1].Cells[3]);
        Assert.False(sheet.Rows[1].Cells.ContainsKey(1));
    }

    [Fact]
    public void ParseFile_reports_corrupt_empty_and_missing_sheet_files()
    {
        var empty = AffiliateProductExcel.ParseFile(Array.Empty<byte>());
        Assert.Contains("rỗng", Assert.Single(empty.Errors).Message);

        var corrupt = AffiliateProductExcel.ParseFile([1, 2, 3, 4, 5]);
        Assert.Contains("không hợp lệ hoặc bị hỏng", Assert.Single(corrupt.Errors).Message);

        var workbook = new XlsxWorkbook();
        workbook.AddWorksheet("One").SetText(1, 1, "a");
        workbook.AddWorksheet("Two").SetText(1, 1, "b");
        var missingSheet = AffiliateProductExcel.ParseFile(workbook.Build());
        var error = Assert.Single(missingSheet.Errors);
        Assert.Equal(1, error.Row);
        Assert.Contains("Không tìm thấy sheet 'Sản phẩm'", error.Message);
    }

    [Fact]
    public void ParseFile_uses_single_sheet_fallback_and_preserves_excel_row_numbers()
    {
        var workbook = new XlsxWorkbook();
        var sheet = workbook.AddWorksheet("Khác");
        for (var index = 0; index < AffiliateProductExcel.Columns.Count; index++)
        {
            var column = AffiliateProductExcel.Columns[index];
            sheet.SetText(1, index + 1, column.Required ? $"{column.Header} *" : column.Header);
        }
        sheet.SetText(3, 2, "wc-cuu-ho");
        sheet.SetText(3, 3, "shopee");
        sheet.SetText(3, 4, "Sản phẩm");
        sheet.SetText(3, 6, "Mô tả");
        sheet.SetText(3, 10, "https://s.shopee.vn/abc");
        sheet.SetText(3, 14, "Lý do");

        var parsed = AffiliateProductExcel.ParseFile(workbook.Build());

        Assert.Empty(parsed.Errors);
        var row = Assert.Single(parsed.Rows);
        Assert.Equal(3, row.RowNumber);
        Assert.Equal("wc-cuu-ho", row.Get("category_slug"));
        Assert.Equal("Sản phẩm", row.Get("name"));
    }

    [Fact]
    public void ParseFile_matches_header_aliases_case_insensitively_and_reports_header_errors()
    {
        var aliasWorkbook = new XlsxWorkbook();
        var aliasSheet = aliasWorkbook.AddWorksheet(AffiliateProductExcel.SheetName);
        string[] aliases =
        [
            "category_slug", " NHÀ CUNG CẤP ", "Tên Sản Phẩm", "short_description",
            "lien ket tiep thi", "ly do",
        ];
        for (var index = 0; index < aliases.Length; index++)
        {
            aliasSheet.SetText(1, index + 1, aliases[index]);
        }
        aliasSheet.SetText(2, 1, "wc-cuu-ho");
        aliasSheet.SetText(2, 2, "shopee");
        aliasSheet.SetText(2, 3, "Sản phẩm");
        var aliasParsed = AffiliateProductExcel.ParseFile(aliasWorkbook.Build());
        Assert.Empty(aliasParsed.Errors);
        Assert.Equal("Sản phẩm", Assert.Single(aliasParsed.Rows).Get("name"));

        var missingWorkbook = new XlsxWorkbook();
        var missingSheet = missingWorkbook.AddWorksheet(AffiliateProductExcel.SheetName);
        missingSheet.SetText(1, 1, "name");
        missingSheet.SetText(1, 2, "extra_note");
        var missingParsed = AffiliateProductExcel.ParseFile(missingWorkbook.Build());
        Assert.Contains(missingParsed.Errors, error => error.Field == "Danh mục" && error.Message.StartsWith("Thiếu cột bắt buộc"));
        Assert.Contains(missingParsed.Errors, error => error.Field == "Nhà cung cấp" && error.Message.StartsWith("Thiếu cột bắt buộc"));
        Assert.Contains(missingParsed.Errors, error => error.Field == "extra_note" && error.Message.StartsWith("Không nhận diện được cột"));
        Assert.Empty(missingParsed.Rows);

        var duplicateWorkbook = new XlsxWorkbook();
        var duplicateSheet = duplicateWorkbook.AddWorksheet(AffiliateProductExcel.SheetName);
        duplicateSheet.SetText(1, 1, "Tên sản phẩm");
        duplicateSheet.SetText(1, 2, "name");
        var duplicateParsed = AffiliateProductExcel.ParseFile(duplicateWorkbook.Build());
        Assert.Contains(duplicateParsed.Errors, error => error.Field == "Tên sản phẩm" && error.Message.Contains("bị lặp lại"));
    }

    [Fact]
    public void ParseFile_enforces_max_row_limit()
    {
        var bytes = BuildExcel(
            ValidRow(name: "Sản phẩm 1"),
            ValidRow(name: "Sản phẩm 2"),
            ValidRow(name: "Sản phẩm 3"));

        var parsed = AffiliateProductExcel.ParseFile(bytes, maxRows: 2);

        Assert.Equal(2, parsed.Rows.Count);
        var error = Assert.Single(parsed.Errors);
        Assert.Equal(4, error.Row);
        Assert.Contains("vượt quá giới hạn 2 dòng", error.Message);
        var plan = AffiliateProductExcel.BuildPlan(
            parsed,
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());
        Assert.Equal(2, plan.TotalRows);
        Assert.False(plan.IsValid);
    }

    [Fact]
    public void BuildPlan_creates_product_with_aliases_normalized_numbers_dates_and_enums()
    {
        var row = ValidRow();
        row["provider_slug"] = "Shopee";
        row["category_slug"] = "WC-CUU-HO";
        row["name"] = "  Gói khăn ướt du lịch  ";
        row["slug"] = "";
        row["description"] = "Mô tả dài";
        row["image_key"] = "affiliate_collection_wc";
        row["image_url"] = "https://cdn.shopee.vn/a.jpg";
        row["price_original"] = "25.000";
        row["price_sale"] = "19.000 ₫";
        row["commission_rate"] = "8,5%";
        row["featured"] = "Có";
        row["display_order"] = "2";
        row["status"] = "Đã ẩn";
        row["starts_at"] = "01/12/2026 08:00";
        row["ends_at"] = "2026-12-31T23:59:00Z";
        row["cta_label"] = "Mua ngay";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(row),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.True(plan.IsValid);
        Assert.Equal(1, plan.TotalRows);
        Assert.Equal(1, plan.Creates);
        Assert.Equal(0, plan.Updates);
        var planned = Assert.Single(plan.Rows);
        Assert.Equal(AffiliateProductImportOperation.Create, planned.Operation);
        Assert.NotEqual(Guid.Empty, planned.TargetId);
        var input = planned.Input;
        Assert.Equal(CategoryWcId, input.CategoryId);
        Assert.Equal(ProviderShopeeId, input.ProviderId);
        Assert.Equal("Gói khăn ướt du lịch", input.Name);
        Assert.Equal("goi-khan-uot-du-lich", input.Slug);
        Assert.Equal("Gọn nhẹ", input.ShortDescription);
        Assert.Equal("Mô tả dài", input.Description);
        Assert.Equal("AFFILIATE_COLLECTION_WC", input.ImageKey);
        Assert.Equal("https://cdn.shopee.vn/a.jpg", input.ImageUrl);
        Assert.Equal("https://s.shopee.vn/abc", input.AffiliateUrl);
        Assert.Equal(25000, input.PriceOriginal);
        Assert.Equal(19000, input.PriceSale);
        Assert.Equal(8.5m, input.CommissionRate);
        Assert.Equal("Gọn trong túi áo", input.Reason);
        Assert.Equal("Mua ngay", input.CtaLabel);
        Assert.True(input.Featured);
        Assert.Equal(2, input.DisplayOrder);
        Assert.Equal("HIDDEN", input.Status);
        Assert.Equal(new DateTime(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc), input.StartsAt);
        Assert.Equal(DateTimeKind.Utc, input.StartsAt!.Value.Kind);
        Assert.Equal(new DateTime(2026, 12, 31, 23, 59, 0, DateTimeKind.Utc), input.EndsAt);
    }

    [Fact]
    public void BuildPlan_resolves_category_and_provider_by_display_name_and_applies_defaults()
    {
        var row = ValidRow();
        row["category_slug"] = "Bộ cứu hộ khi đi WC công cộng";
        row["provider_slug"] = "Tiki";
        row["name"] = "Sản phẩm mới";
        row["affiliate_url"] = "https://tiki.vn/abc";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(row),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.True(plan.IsValid, string.Join("; ", plan.Errors.Select(error => error.Message)));
        var input = Assert.Single(plan.Rows).Input;
        Assert.Equal(CategoryWcId, input.CategoryId);
        Assert.Equal(ProviderTikiId, input.ProviderId);
        Assert.Equal("san-pham-moi", input.Slug);
        Assert.Equal("Xem ưu đãi", input.CtaLabel);
        Assert.False(input.Featured);
        Assert.Equal(0, input.DisplayOrder);
        Assert.Equal("ACTIVE", input.Status);
        Assert.Null(input.StartsAt);
        Assert.Null(input.EndsAt);
    }

    [Fact]
    public void BuildPlan_updates_existing_product_preserving_slug_and_status_when_blank()
    {
        var row = ValidRow(name: "Tên đã sửa");
        row["id"] = ExistingProductId.ToString();
        row["slug"] = " ";
        row["status"] = "";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(row),
            SampleCategories(),
            SampleProviders(),
            SampleExisting());

        Assert.True(plan.IsValid);
        Assert.Equal(0, plan.Creates);
        Assert.Equal(1, plan.Updates);
        var planned = Assert.Single(plan.Rows);
        Assert.Equal(AffiliateProductImportOperation.Update, planned.Operation);
        Assert.Equal(ExistingProductId, planned.TargetId);
        Assert.Equal("old-product", planned.Input.Slug);
        Assert.Equal("HIDDEN", planned.Input.Status);
        Assert.Equal("Tên đã sửa", planned.Input.Name);

        var selfSlugRow = ValidRow(name: "Tên đã sửa");
        selfSlugRow["id"] = ExistingProductId.ToString();
        selfSlugRow["slug"] = "old-product";
        var selfPlan = AffiliateProductExcel.BuildPlan(
            Parsed(selfSlugRow),
            SampleCategories(),
            SampleProviders(),
            SampleExisting());
        Assert.True(selfPlan.IsValid);
        Assert.Equal("old-product", Assert.Single(selfPlan.Rows).Input.Slug);
    }

    [Fact]
    public void BuildPlan_reports_id_errors_and_duplicate_ids_in_file()
    {
        var invalid = ValidRow();
        invalid["id"] = "not-a-guid";
        var unknown = ValidRow();
        unknown["id"] = Guid.Parse("ffffffff-ffff-4fff-8fff-ffffffffffff").ToString();
        var firstUpdate = ValidRow(name: "Sản phẩm A");
        firstUpdate["id"] = ExistingProductId.ToString();
        firstUpdate["slug"] = "old-product";
        var duplicateUpdate = ValidRow(name: "Sản phẩm B");
        duplicateUpdate["id"] = ExistingProductId.ToString();
        duplicateUpdate["slug"] = "new-slug";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(invalid, unknown, firstUpdate, duplicateUpdate),
            SampleCategories(),
            SampleProviders(),
            SampleExisting());

        Assert.False(plan.IsValid);
        Assert.Equal(4, plan.TotalRows);
        Assert.Equal(1, plan.Updates);
        Assert.Equal(0, plan.Creates);
        Assert.Contains(plan.Errors, error => error.Row == 2 && error.Field == "ID" && error.Message.Contains("UUID"));
        Assert.Contains(plan.Errors, error => error.Row == 3 && error.Field == "ID" && error.Message.Contains("Không tìm thấy sản phẩm"));
        Assert.Contains(plan.Errors, error => error.Row == 5 && error.Field == "ID" && error.Message.Contains("trùng với dòng 4"));
        Assert.Single(plan.Rows);
    }

    [Fact]
    public void BuildPlan_reports_all_missing_required_fields_in_one_row()
    {
        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(new Dictionary<string, string?>()),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.False(plan.IsValid);
        Assert.Empty(plan.Rows);
        Assert.Equal(6, plan.Errors.Count);
        Assert.Contains(plan.Errors, error => error.Field == "Danh mục" && error.Message == "Danh mục không được để trống.");
        Assert.Contains(plan.Errors, error => error.Field == "Nhà cung cấp" && error.Message == "Nhà cung cấp không được để trống.");
        Assert.Contains(plan.Errors, error => error.Field == "Tên sản phẩm" && error.Message == "Tên sản phẩm không được để trống.");
        Assert.Contains(plan.Errors, error => error.Field == "Mô tả ngắn" && error.Message == "Mô tả ngắn không được để trống.");
        Assert.Contains(plan.Errors, error => error.Field == "Liên kết tiếp thị" && error.Message == "Liên kết tiếp thị không được để trống.");
        Assert.Contains(plan.Errors, error => error.Field == "Lý do gợi ý" && error.Message == "Lý do gợi ý không được để trống.");
    }

    [Fact]
    public void BuildPlan_reports_unknown_category_and_provider_with_reference_sheet_hint()
    {
        var row = ValidRow();
        row["category_slug"] = "khong-ton-tai";
        row["provider_slug"] = "khong-co";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(row),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.False(plan.IsValid);
        Assert.Empty(plan.Rows);
        Assert.Contains(plan.Errors, error => error.Field == "Danh mục" && error.Message.Contains("'khong-ton-tai'"));
        Assert.Contains(plan.Errors, error => error.Field == "Danh mục" && error.Message.Contains("Danh mục và NCC"));
        Assert.Contains(plan.Errors, error => error.Field == "Nhà cung cấp" && error.Message.Contains("'khong-co'"));
    }

    [Fact]
    public void BuildPlan_reports_typed_cell_parse_errors_together()
    {
        var row = ValidRow();
        row["price_original"] = "12.5";
        row["price_sale"] = "-5000";
        row["commission_rate"] = "abc";
        row["featured"] = "Có lẽ";
        row["display_order"] = "abc";
        row["status"] = "Khác";
        row["starts_at"] = "abc";

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(row),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.False(plan.IsValid);
        Assert.Empty(plan.Rows);
        Assert.Equal(7, plan.Errors.Count);
        Assert.Contains(plan.Errors, error => error.Field == "Giá gốc (₫)" && error.Message == "Giá gốc (₫) phải là số nguyên không âm.");
        Assert.Contains(plan.Errors, error => error.Field == "Giá bán (₫)" && error.Message == "Giá bán (₫) phải là số nguyên không âm.");
        Assert.Contains(plan.Errors, error => error.Field == "Hoa hồng (%)" && error.Message == "Hoa hồng (%) phải là số từ 0 đến 100.");
        Assert.Contains(plan.Errors, error => error.Field == "Nổi bật" && error.Message.Contains("'Có' hoặc 'Không'"));
        Assert.Contains(plan.Errors, error => error.Field == "Thứ tự hiển thị" && error.Message.Contains("1.000.000"));
        Assert.Contains(plan.Errors, error => error.Field == "Trạng thái" && error.Message.Contains("Đang hiển thị"));
        Assert.Contains(plan.Errors, error => error.Field == "Bắt đầu" && error.Message.Contains("dd/mm/yyyy hh:mm"));
    }

    [Fact]
    public void BuildPlan_parses_price_commission_boolean_status_and_date_variants()
    {
        var rows = new[]
        {
            VariantRow("Sản phẩm 1", ("price_original", "1.234.567 ₫"), ("price_sale", "25 000"), ("commission_rate", "0"), ("featured", "true"), ("status", "Hiển thị"), ("starts_at", "1/2/2026 8:05"), ("ends_at", "31/12/2026")),
            VariantRow("Sản phẩm 2", ("price_original", "1,234,567 VNĐ"), ("price_sale", "25000.0"), ("commission_rate", "12.345"), ("featured", "Không"), ("status", "hidden"), ("starts_at", "2026-12-01T08:00:00+07:00")),
            VariantRow("Sản phẩm 3", ("price_original", "25.000đ"), ("price_sale", "0"), ("commission_rate", "100 %"), ("featured", "0"), ("status", "Ẩn"), ("ends_at", "2026-12-31 23:59")),
        };

        var plan = AffiliateProductExcel.BuildPlan(
            Parsed(rows),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.True(plan.IsValid, string.Join("; ", plan.Errors.Select(error => $"Dòng {error.Row} ({error.Field}): {error.Message}")));
        Assert.Equal(3, plan.Creates);
        Assert.Equal(1234567, plan.Rows[0].Input.PriceOriginal);
        Assert.Equal(25000, plan.Rows[0].Input.PriceSale);
        Assert.Equal(0m, plan.Rows[0].Input.CommissionRate);
        Assert.True(plan.Rows[0].Input.Featured);
        Assert.Equal("ACTIVE", plan.Rows[0].Input.Status);
        Assert.Equal(new DateTime(2026, 2, 1, 8, 5, 0), plan.Rows[0].Input.StartsAt);
        Assert.Equal(new DateTime(2026, 12, 31, 0, 0, 0), plan.Rows[0].Input.EndsAt);

        Assert.Equal(1234567, plan.Rows[1].Input.PriceOriginal);
        Assert.Equal(25000, plan.Rows[1].Input.PriceSale);
        Assert.Equal(12.35m, plan.Rows[1].Input.CommissionRate);
        Assert.False(plan.Rows[1].Input.Featured);
        Assert.Equal("HIDDEN", plan.Rows[1].Input.Status);
        Assert.Equal(new DateTime(2026, 12, 1, 1, 0, 0), plan.Rows[1].Input.StartsAt);
        Assert.Null(plan.Rows[1].Input.EndsAt);

        Assert.Equal(25000, plan.Rows[2].Input.PriceOriginal);
        Assert.Equal(0, plan.Rows[2].Input.PriceSale);
        Assert.Equal(100m, plan.Rows[2].Input.CommissionRate);
        Assert.False(plan.Rows[2].Input.Featured);
        Assert.Equal("HIDDEN", plan.Rows[2].Input.Status);
        Assert.Equal(new DateTime(2026, 12, 31, 23, 59, 0), plan.Rows[2].Input.EndsAt);
    }

    [Fact]
    public void BuildPlan_reads_excel_date_serials_as_utc()
    {
        var workbook = new XlsxWorkbook();
        var sheet = workbook.AddWorksheet(AffiliateProductExcel.SheetName);
        for (var index = 0; index < AffiliateProductExcel.Columns.Count; index++)
        {
            var column = AffiliateProductExcel.Columns[index];
            sheet.SetText(1, index + 1, column.Header);
        }
        foreach (var (code, value) in ValidRow())
        {
            if (string.IsNullOrEmpty(value))
            {
                continue;
            }
            var columnIndex = AffiliateProductExcel.Columns.Select((column, index) => (column, index))
                .First(pair => pair.column.Code == code).index + 1;
            sheet.SetText(2, columnIndex, value);
        }
        var startsSerial = new DateTime(2026, 12, 1, 8, 0, 0).ToOADate();
        sheet.SetNumber(2, 19, startsSerial, XlsxStyles.BodyDate);

        var parsed = AffiliateProductExcel.ParseFile(workbook.Build());
        var plan = AffiliateProductExcel.BuildPlan(
            parsed,
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.True(plan.IsValid);
        var startsAt = Assert.Single(plan.Rows).Input.StartsAt;
        Assert.Equal(new DateTime(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc), startsAt);
        Assert.Equal(DateTimeKind.Utc, startsAt!.Value.Kind);
    }

    [Fact]
    public void BuildPlan_maps_affiliate_validation_errors_to_spreadsheet_columns()
    {
        var cases = new List<(Dictionary<string, string?> Row, string Field, string MessagePart)>
        {
            (Variant(("affiliate_url", "https://evil.example/x")), "Liên kết tiếp thị", "Tên miền của liên kết"),
            (Variant(("affiliate_url", "http://s.shopee.vn/x")), "Liên kết tiếp thị", "phải dùng HTTPS"),
            (Variant(("image_key", "UNKNOWN")), "Ảnh minh hoạ", "không hợp lệ"),
            (Variant(("image_url", "http://cdn.shopee.vn/a.jpg")), "URL ảnh", "phải dùng HTTPS"),
            (Variant(("price_original", "1000"), ("price_sale", "2000")), "Giá bán (₫)", "không được lớn hơn giá gốc"),
            (Variant(("price_original", "1000000000001")), "Giá gốc (₫)", "phải nằm trong khoảng"),
            (Variant(("commission_rate", "120")), "Hoa hồng (%)", "0 đến 100%"),
            (Variant(("display_order", "1000001")), "Thứ tự hiển thị", "0 đến 1000000"),
            (Variant(("starts_at", "10/12/2026 08:00"), ("ends_at", "10/12/2026 08:00")), "Kết thúc", "phải sau thời gian bắt đầu"),
            (Variant(("name", new string('a', 201))), "Tên sản phẩm", "tối đa 200"),
            (Variant(("name", "!!!"), ("slug", "")), "Slug", "Không thể tạo slug"),
        };

        foreach (var (row, field, messagePart) in cases)
        {
            var plan = AffiliateProductExcel.BuildPlan(
                Parsed(row),
                SampleCategories(),
                SampleProviders(),
                Array.Empty<ExistingAffiliateProductRecord>());
            Assert.False(plan.IsValid);
            Assert.Empty(plan.Rows);
            Assert.Contains(plan.Errors, error => error.Field == field && error.Message.Contains(messagePart));
        }
    }

    [Fact]
    public void BuildPlan_normalizes_explicit_slug_and_detects_slug_conflicts()
    {
        var explicitSlugRow = Variant(("slug", "Gói Khăn Ướt 2026"));
        var explicitPlan = AffiliateProductExcel.BuildPlan(
            Parsed(explicitSlugRow),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());
        Assert.Equal("goi-khan-uot-2026", Assert.Single(explicitPlan.Rows).Input.Slug);

        var updateConflict = Variant(("id", ExistingProductId.ToString()), ("slug", "other-product"));
        var updatePlan = AffiliateProductExcel.BuildPlan(
            Parsed(updateConflict),
            SampleCategories(),
            SampleProviders(),
            SampleExisting());
        Assert.False(updatePlan.IsValid);
        Assert.Contains(updatePlan.Errors, error => error.Field == "Slug" && error.Message.Contains("sản phẩm khác"));

        var first = Variant(("name", "Sản phẩm trùng"), ("slug", "trung-slug"));
        var second = Variant(("name", "Sản phẩm khác"), ("slug", "trung-slug"));
        var filePlan = AffiliateProductExcel.BuildPlan(
            Parsed(first, second),
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());
        Assert.False(filePlan.IsValid);
        Assert.Equal(2, filePlan.TotalRows);
        Assert.Equal(1, filePlan.Creates);
        Assert.Contains(filePlan.Errors, error => error.Row == 3 && error.Field == "Slug" && error.Message.Contains("dòng 2"));
        Assert.Equal(2, Assert.Single(filePlan.Rows).Row);
    }

    [Fact]
    public void BuildPlan_keeps_errors_from_parse_stage_without_processing_rows()
    {
        var parsed = new ParsedAffiliateProductExcel
        {
            Errors = [new AffiliateProductImportError(1, "Tên sản phẩm", "Thiếu cột bắt buộc 'Tên sản phẩm'.")],
            Rows = [new ParsedAffiliateProductRow { RowNumber = 2, Values = new Dictionary<string, string> { ["name"] = "A" } }],
        };

        var plan = AffiliateProductExcel.BuildPlan(
            parsed,
            SampleCategories(),
            SampleProviders(),
            Array.Empty<ExistingAffiliateProductRecord>());

        Assert.False(plan.IsValid);
        Assert.Equal(1, plan.TotalRows);
        Assert.Empty(plan.Rows);
        Assert.Equal(0, plan.Creates);
        Assert.Equal(0, plan.Updates);
        Assert.Single(plan.Errors);
    }

    private static List<AffiliateImportCategory> SampleCategories() =>
    [
        new()
        {
            Id = CategoryWcId,
            Slug = "wc-cuu-ho",
            Name = "Bộ cứu hộ khi đi WC công cộng",
            Status = "ACTIVE",
        },
        new()
        {
            Id = CategoryTravelId,
            Slug = "du-lich",
            Name = "Du lịch",
            Status = "HIDDEN",
        },
    ];

    private static List<AffiliateImportProvider> SampleProviders() =>
    [
        new()
        {
            Id = ProviderShopeeId,
            Slug = "shopee",
            Name = "Shopee",
            AllowedDomains = "shopee.vn, s.shopee.vn",
            Status = "ACTIVE",
        },
        new()
        {
            Id = ProviderTikiId,
            Slug = "tiki",
            Name = "Tiki",
            AllowedDomains = "tiki.vn",
            Status = "HIDDEN",
        },
    ];

    private static List<ExistingAffiliateProductRecord> SampleExisting() =>
    [
        new() { Id = ExistingProductId, Slug = "old-product", Status = "HIDDEN" },
        new() { Id = OtherProductId, Slug = "other-product", Status = "ACTIVE" },
    ];

    private static AffiliateTemplateProduct SampleProduct() =>
        new()
        {
            Id = ExistingProductId,
            CategorySlug = "wc-cuu-ho",
            ProviderSlug = "shopee",
            Name = "Gói khăn ướt du lịch",
            Slug = "goi-khan-uot-du-lich",
            ShortDescription = "Gọn nhẹ, tiện mang theo",
            Description = "Mô tả dài hơn",
            ImageKey = "AFFILIATE_COLLECTION_WC",
            ImageUrl = "https://cdn.shopee.vn/anh.jpg",
            AffiliateUrl = "https://s.shopee.vn/abc",
            PriceOriginal = 25000,
            PriceSale = 19000,
            CommissionRate = 8.5m,
            Reason = "Gọn trong túi áo",
            CtaLabel = "Xem ưu đãi",
            Featured = true,
            DisplayOrder = 2,
            Status = "ACTIVE",
            StartsAt = new DateTime(2026, 12, 1, 1, 0, 0, DateTimeKind.Utc),
            EndsAt = new DateTime(2026, 12, 31, 16, 59, 0, DateTimeKind.Utc),
        };

    private static Dictionary<string, string?> ValidRow(string? name = null) =>
        new()
        {
            ["category_slug"] = "wc-cuu-ho",
            ["provider_slug"] = "shopee",
            ["name"] = name ?? "Gói khăn ướt du lịch",
            ["short_description"] = "Gọn nhẹ",
            ["affiliate_url"] = "https://s.shopee.vn/abc",
            ["reason"] = "Gọn trong túi áo",
        };

    private static Dictionary<string, string?> Variant(params (string Key, string? Value)[] overrides)
    {
        var row = ValidRow();
        foreach (var (key, value) in overrides)
        {
            row[key] = value;
        }
        return row;
    }

    private static Dictionary<string, string?> VariantRow(string name, params (string Key, string? Value)[] overrides)
    {
        var row = ValidRow(name);
        foreach (var (key, value) in overrides)
        {
            row[key] = value;
        }
        return row;
    }

    private static ParsedAffiliateProductExcel Parsed(params Dictionary<string, string?>[] rows) =>
        new()
        {
            Rows = rows.Select((row, index) => new ParsedAffiliateProductRow
            {
                RowNumber = index + 2,
                Values = row
                    .Where(pair => pair.Value is not null)
                    .ToDictionary(pair => pair.Key, pair => pair.Value!, StringComparer.Ordinal),
            }).ToList(),
        };

    private static byte[] BuildExcel(params Dictionary<string, string?>[] rows)
    {
        var workbook = new XlsxWorkbook();
        var sheet = workbook.AddWorksheet(AffiliateProductExcel.SheetName);
        for (var index = 0; index < AffiliateProductExcel.Columns.Count; index++)
        {
            var column = AffiliateProductExcel.Columns[index];
            sheet.SetText(1, index + 1, column.Required ? $"{column.Header} *" : column.Header);
        }
        for (var rowIndex = 0; rowIndex < rows.Length; rowIndex++)
        {
            foreach (var (code, value) in rows[rowIndex])
            {
                if (value is null)
                {
                    continue;
                }
                var columnIndex = AffiliateProductExcel.Columns
                    .Select((column, index) => (column, index))
                    .First(pair => pair.column.Code == code).index + 1;
                sheet.SetText(rowIndex + 2, columnIndex, value);
            }
        }
        return workbook.Build();
    }

    private static XDocument LoadEntryXml(ZipArchive archive, string path)
    {
        var entry = archive.GetEntry(path) ?? throw new InvalidOperationException($"Missing {path}");
        using var stream = entry.Open();
        return XDocument.Load(stream);
    }

    private static void WriteText(ZipArchive archive, string path, string content)
    {
        var entry = archive.CreateEntry(path);
        using var stream = entry.Open();
        using var writer = new StreamWriter(stream);
        writer.Write(content);
    }
}
