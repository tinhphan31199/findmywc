using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace WcFinderAdmin.Api.Domain;

internal static class XlsxStyles
{
    public const int Default = 0;
    public const int Header = 1;
    public const int BodyText = 2;
    public const int BodyCurrency = 3;
    public const int BodyDecimal = 4;
    public const int BodyDate = 5;
    public const int BodyCenter = 6;
    public const int Title = 7;
    public const int Subtitle = 8;
    public const int Section = 9;
    public const int InstructionText = 10;
    public const int InstructionHeader = 11;
    public const int BodyInteger = 12;
}

internal sealed class XlsxWorkbook
{
    private const string MainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string RelationshipNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRelationshipNs = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string ContentTypesNs = "http://schemas.openxmlformats.org/package/2006/content-types";

    private readonly List<XlsxWorksheet> _sheets = [];

    public XlsxWorksheet AddWorksheet(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name.Length > 31)
        {
            throw new ArgumentException("Tên sheet phải từ 1 đến 31 ký tự.", nameof(name));
        }
        if (name.IndexOfAny(['[', ']', ':', '*', '?', '/', '\\']) >= 0)
        {
            throw new ArgumentException("Tên sheet chứa ký tự không hợp lệ.", nameof(name));
        }
        if (_sheets.Any(sheet => string.Equals(sheet.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            throw new ArgumentException("Tên sheet bị trùng.", nameof(name));
        }
        var worksheet = new XlsxWorksheet(name);
        _sheets.Add(worksheet);
        return worksheet;
    }

    public byte[] Build()
    {
        if (_sheets.Count == 0)
        {
            throw new InvalidOperationException("Workbook phải có ít nhất một sheet.");
        }

        using var memory = new MemoryStream();
        using (var archive = new ZipArchive(memory, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteEntry(archive, "[Content_Types].xml", BuildContentTypes());
            WriteEntry(archive, "_rels/.rels", BuildRootRelationships());
            WriteEntry(archive, "xl/workbook.xml", BuildWorkbook());
            WriteEntry(archive, "xl/_rels/workbook.xml.rels", BuildWorkbookRelationships());
            WriteEntry(archive, "xl/styles.xml", BuildStyles());
            for (var index = 0; index < _sheets.Count; index++)
            {
                WriteEntry(archive, $"xl/worksheets/sheet{index + 1}.xml", _sheets[index].ToXml(index == 0));
            }
        }
        return memory.ToArray();
    }

    private byte[] BuildContentTypes()
    {
        XNamespace ns = ContentTypesNs;
        var root = new XElement(ns + "Types",
            new XElement(ns + "Default",
                new XAttribute("Extension", "rels"),
                new XAttribute("ContentType", "application/vnd.openxmlformats-package.relationships+xml")),
            new XElement(ns + "Default",
                new XAttribute("Extension", "xml"),
                new XAttribute("ContentType", "application/xml")),
            new XElement(ns + "Override",
                new XAttribute("PartName", "/xl/workbook.xml"),
                new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml")),
            new XElement(ns + "Override",
                new XAttribute("PartName", "/xl/styles.xml"),
                new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml")));
        for (var index = 0; index < _sheets.Count; index++)
        {
            root.Add(new XElement(ns + "Override",
                new XAttribute("PartName", $"/xl/worksheets/sheet{index + 1}.xml"),
                new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml")));
        }
        return Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    private static byte[] BuildRootRelationships()
    {
        XNamespace ns = PackageRelationshipNs;
        var root = new XElement(ns + "Relationships",
            new XElement(ns + "Relationship",
                new XAttribute("Id", "rId1"),
                new XAttribute("Type", $"{RelationshipNs}/officeDocument"),
                new XAttribute("Target", "xl/workbook.xml")));
        return Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    private byte[] BuildWorkbook()
    {
        XNamespace ns = MainNs;
        XNamespace rel = RelationshipNs;
        var sheets = new XElement(ns + "sheets");
        for (var index = 0; index < _sheets.Count; index++)
        {
            sheets.Add(new XElement(ns + "sheet",
                new XAttribute("name", _sheets[index].Name),
                new XAttribute("sheetId", index + 1),
                new XAttribute(rel + "id", $"rId{index + 1}")));
        }
        var root = new XElement(ns + "workbook",
            new XAttribute(XNamespace.Xmlns + "r", RelationshipNs),
            new XElement(ns + "bookViews",
                new XElement(ns + "workbookView",
                    new XAttribute("xWindow", "0"),
                    new XAttribute("yWindow", "0"),
                    new XAttribute("windowWidth", "28800"),
                    new XAttribute("windowHeight", "14400"),
                    new XAttribute("activeTab", "0"))),
            sheets,
            new XElement(ns + "calcPr", new XAttribute("calcId", "191029")));
        return Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    private byte[] BuildWorkbookRelationships()
    {
        XNamespace ns = PackageRelationshipNs;
        var root = new XElement(ns + "Relationships");
        for (var index = 0; index < _sheets.Count; index++)
        {
            root.Add(new XElement(ns + "Relationship",
                new XAttribute("Id", $"rId{index + 1}"),
                new XAttribute("Type", $"{RelationshipNs}/worksheet"),
                new XAttribute("Target", $"worksheets/sheet{index + 1}.xml")));
        }
        root.Add(new XElement(ns + "Relationship",
            new XAttribute("Id", $"rId{_sheets.Count + 1}"),
            new XAttribute("Type", $"{RelationshipNs}/styles"),
            new XAttribute("Target", "styles.xml")));
        return Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    private static byte[] BuildStyles()
    {
        XNamespace ns = MainNs;
        XElement Font(string size, bool bold = false, string? color = null) =>
            new(ns + "font",
                bold ? new XElement(ns + "b") : null,
                new XElement(ns + "sz", new XAttribute("val", size)),
                color is null ? null : new XElement(ns + "color", new XAttribute("rgb", color)),
                new XElement(ns + "name", new XAttribute("val", "Calibri")),
                new XElement(ns + "family", new XAttribute("val", "2")));

        XElement Border(string? color) =>
            new(ns + "border",
                string.IsNullOrEmpty(color)
                    ? new XElement(ns + "left")
                    : new XElement(ns + "left", new XAttribute("style", "thin"), new XElement(ns + "color", new XAttribute("rgb", color))),
                string.IsNullOrEmpty(color)
                    ? new XElement(ns + "right")
                    : new XElement(ns + "right", new XAttribute("style", "thin"), new XElement(ns + "color", new XAttribute("rgb", color))),
                string.IsNullOrEmpty(color)
                    ? new XElement(ns + "top")
                    : new XElement(ns + "top", new XAttribute("style", "thin"), new XElement(ns + "color", new XAttribute("rgb", color))),
                string.IsNullOrEmpty(color)
                    ? new XElement(ns + "bottom")
                    : new XElement(ns + "bottom", new XAttribute("style", "thin"), new XElement(ns + "color", new XAttribute("rgb", color))),
                new XElement(ns + "diagonal"));

        XElement Alignment(string? horizontal = null, string vertical = "top", bool wrap = false)
        {
            var alignment = new XElement(ns + "alignment", new XAttribute("vertical", vertical));
            if (horizontal is not null)
            {
                alignment.Add(new XAttribute("horizontal", horizontal));
            }
            if (wrap)
            {
                alignment.Add(new XAttribute("wrapText", "1"));
            }
            return alignment;
        }

        XElement Xf(int numFmtId, int fontId, int fillId, int borderId, bool? applyNumberFormat = null, bool? applyFont = null, bool? applyFill = null, bool? applyBorder = null, XElement? alignment = null)
        {
            var xf = new XElement(ns + "xf",
                new XAttribute("numFmtId", numFmtId),
                new XAttribute("fontId", fontId),
                new XAttribute("fillId", fillId),
                new XAttribute("borderId", borderId),
                new XAttribute("xfId", "0"));
            if (numFmtId != 0)
            {
                xf.Add(new XAttribute("applyNumberFormat", "1"));
            }
            if (applyFont == true)
            {
                xf.Add(new XAttribute("applyFont", "1"));
            }
            if (applyFill == true)
            {
                xf.Add(new XAttribute("applyFill", "1"));
            }
            if (applyBorder == true)
            {
                xf.Add(new XAttribute("applyBorder", "1"));
            }
            if (alignment is not null)
            {
                xf.Add(new XAttribute("applyAlignment", "1"));
                xf.Add(alignment);
            }
            return xf;
        }

        var borderColor = "FFDCD6C8";
        var root = new XElement(ns + "styles",
            new XElement(ns + "numFmts",
                new XAttribute("count", "3"),
                new XElement(ns + "numFmt", new XAttribute("numFmtId", "164"), new XAttribute("formatCode", "dd/mm/yyyy hh:mm")),
                new XElement(ns + "numFmt", new XAttribute("numFmtId", "165"), new XAttribute("formatCode", "#,##0")),
                new XElement(ns + "numFmt", new XAttribute("numFmtId", "166"), new XAttribute("formatCode", "0.00"))),
            new XElement(ns + "fonts",
                new XAttribute("count", "5"),
                Font("11"),
                Font("11", bold: true, color: "FFFFFFFF"),
                Font("16", bold: true, color: "FF0A4F53"),
                Font("10", color: "FF667875"),
                Font("11", bold: true, color: "FF0A666A")),
            new XElement(ns + "fills",
                new XAttribute("count", "4"),
                new XElement(ns + "fill", new XElement(ns + "patternFill", new XAttribute("patternType", "none"))),
                new XElement(ns + "fill", new XElement(ns + "patternFill", new XAttribute("patternType", "gray125"))),
                new XElement(ns + "fill",
                    new XElement(ns + "patternFill",
                        new XAttribute("patternType", "solid"),
                        new XElement(ns + "fgColor", new XAttribute("rgb", "FF0A4F53")),
                        new XElement(ns + "bgColor", new XAttribute("indexed", "64")))),
                new XElement(ns + "fill",
                    new XElement(ns + "patternFill",
                        new XAttribute("patternType", "solid"),
                        new XElement(ns + "fgColor", new XAttribute("rgb", "FFD9EFEC")),
                        new XElement(ns + "bgColor", new XAttribute("indexed", "64"))))),
            new XElement(ns + "borders",
                new XAttribute("count", "2"),
                Border(null),
                Border(borderColor)),
            new XElement(ns + "cellStyleXfs",
                new XAttribute("count", "1"),
                new XElement(ns + "xf", new XAttribute("numFmtId", "0"), new XAttribute("fontId", "0"), new XAttribute("fillId", "0"), new XAttribute("borderId", "0"))),
            new XElement(ns + "cellXfs",
                new XAttribute("count", "13"),
                Xf(0, 0, 0, 0),
                Xf(0, 1, 2, 1, applyFont: true, applyFill: true, applyBorder: true, alignment: Alignment("center", "center", wrap: true)),
                Xf(0, 0, 0, 1, applyBorder: true, alignment: Alignment(null, "top", wrap: true)),
                Xf(165, 0, 0, 1, applyBorder: true, alignment: Alignment("right", "top")),
                Xf(166, 0, 0, 1, applyBorder: true, alignment: Alignment("right", "top")),
                Xf(164, 0, 0, 1, applyBorder: true, alignment: Alignment("center", "top")),
                Xf(0, 0, 0, 1, applyBorder: true, alignment: Alignment("center", "top", wrap: true)),
                Xf(0, 2, 0, 0, applyFont: true, alignment: Alignment(null, "center", wrap: true)),
                Xf(0, 3, 0, 0, applyFont: true, alignment: Alignment(null, "top", wrap: true)),
                Xf(0, 4, 3, 0, applyFont: true, applyFill: true, alignment: Alignment(null, "center")),
                Xf(0, 0, 0, 0, alignment: Alignment(null, "top", wrap: true)),
                Xf(0, 1, 2, 1, applyFont: true, applyFill: true, applyBorder: true, alignment: Alignment("center", "center", wrap: true)),
                Xf(1, 0, 0, 1, applyBorder: true, alignment: Alignment("right", "top"))),
            new XElement(ns + "cellStyles",
                new XAttribute("count", "1"),
                new XElement(ns + "cellStyle", new XAttribute("name", "Normal"), new XAttribute("xfId", "0"), new XAttribute("builtinId", "0"))),
            new XElement(ns + "dxfs", new XAttribute("count", "0")),
            new XElement(ns + "tableStyles",
                new XAttribute("count", "0"),
                new XAttribute("defaultTableStyle", "TableStyleMedium2"),
                new XAttribute("defaultPivotStyle", "PivotStyleLight16")));
        return Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    private static void WriteEntry(ZipArchive archive, string path, byte[] content)
    {
        var entry = archive.CreateEntry(path, CompressionLevel.Optimal);
        using var stream = entry.Open();
        stream.Write(content);
    }

    private static byte[] Serialize(XDocument document)
    {
        using var memory = new MemoryStream();
        using (var writer = XmlWriter.Create(memory, new XmlWriterSettings
        {
            Encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            Indent = false,
            OmitXmlDeclaration = false,
            CloseOutput = false,
        }))
        {
            document.Save(writer);
        }
        return memory.ToArray();
    }
}

internal sealed class XlsxWorksheet
{
    private readonly SortedDictionary<int, SortedDictionary<int, XlsxCell>> _cells = new();
    private readonly SortedDictionary<int, double> _columnWidths = new();
    private readonly SortedDictionary<int, double> _rowHeights = new();
    private readonly List<(int FromRow, int FromCol, int ToRow, int ToCol)> _merges = new();
    private readonly List<XlsxListValidation> _validations = new();

    public XlsxWorksheet(string name)
    {
        Name = name;
    }

    public string Name { get; }
    public bool ShowGridLines { get; set; } = true;
    public int? FreezeRows { get; set; }
    public string? AutoFilterReference { get; set; }
    public double DefaultRowHeight { get; set; } = 18;

    public void SetText(int row, int column, string? value, int styleId = 0)
    {
        var cell = GetCell(row, column);
        cell.StyleId = styleId;
        cell.Text = CleanText(value);
        cell.IsNumber = false;
        cell.Number = null;
    }

    public void SetNumber(int row, int column, double value, int styleId)
    {
        var cell = GetCell(row, column);
        cell.StyleId = styleId;
        cell.Text = null;
        cell.IsNumber = true;
        cell.Number = value;
    }

    public void SetBlankStyle(int row, int column, int styleId)
    {
        SetText(row, column, null, styleId);
    }

    public void SetColumnWidth(int column, double width)
    {
        _columnWidths[column] = width;
    }

    public void SetRowHeight(int row, double height)
    {
        _rowHeights[row] = height;
    }

    public void Merge(int fromRow, int fromColumn, int toRow, int toColumn)
    {
        _merges.Add((fromRow, fromColumn, toRow, toColumn));
    }

    public void AddListValidation(string sqref, string formula1, string errorTitle, string errorMessage)
    {
        _validations.Add(new XlsxListValidation(sqref, formula1, errorTitle, errorMessage));
    }

    public byte[] ToXml(bool selected)
    {
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        var root = new XElement(ns + "worksheet");
        var usedCells = _cells.Where(row => row.Value.Count > 0).ToList();
        if (usedCells.Count > 0)
        {
            var minRow = usedCells.Min(row => row.Key);
            var maxRow = usedCells.Max(row => row.Key);
            var minCol = usedCells.Min(row => row.Value.Keys.Min());
            var maxCol = usedCells.Max(row => row.Value.Keys.Max());
            root.Add(new XElement(ns + "dimension",
                new XAttribute("ref", $"{ColumnName(minCol)}{minRow}:{ColumnName(maxCol)}{maxRow}")));
        }

        var sheetView = new XElement(ns + "sheetView", new XAttribute("workbookViewId", "0"));
        if (!ShowGridLines)
        {
            sheetView.Add(new XAttribute("showGridLines", "0"));
        }
        if (selected)
        {
            sheetView.Add(new XAttribute("tabSelected", "1"));
        }
        if (FreezeRows is > 0)
        {
            var frozen = FreezeRows.Value;
            sheetView.Add(new XElement(ns + "pane",
                new XAttribute("ySplit", frozen),
                new XAttribute("topLeftCell", $"A{frozen + 1}"),
                new XAttribute("activePane", "bottomLeft"),
                new XAttribute("state", "frozen")));
            sheetView.Add(new XElement(ns + "selection",
                new XAttribute("pane", "bottomLeft"),
                new XAttribute("activeCell", $"A{frozen + 1}"),
                new XAttribute("sqref", $"A{frozen + 1}")));
        }
        root.Add(new XElement(ns + "sheetViews", sheetView));
        root.Add(new XElement(ns + "sheetFormatPr",
            new XAttribute("defaultRowHeight", DefaultRowHeight.ToString("0.##", CultureInfo.InvariantCulture))));

        if (_columnWidths.Count > 0)
        {
            var cols = new XElement(ns + "cols");
            foreach (var (column, width) in _columnWidths)
            {
                cols.Add(new XElement(ns + "col",
                    new XAttribute("min", column),
                    new XAttribute("max", column),
                    new XAttribute("width", width.ToString("0.##", CultureInfo.InvariantCulture)),
                    new XAttribute("customWidth", "1")));
            }
            root.Add(cols);
        }

        var sheetData = new XElement(ns + "sheetData");
        foreach (var (rowNumber, columns) in _cells)
        {
            var rowElement = new XElement(ns + "row", new XAttribute("r", rowNumber));
            if (_rowHeights.TryGetValue(rowNumber, out var height))
            {
                rowElement.Add(new XAttribute("ht", height.ToString("0.##", CultureInfo.InvariantCulture)));
                rowElement.Add(new XAttribute("customHeight", "1"));
            }
            foreach (var (column, cell) in columns)
            {
                var reference = $"{ColumnName(column)}{rowNumber}";
                if (cell.IsNumber && cell.Number is not null)
                {
                    var value = cell.Number.Value;
                    if (double.IsNaN(value) || double.IsInfinity(value))
                    {
                        throw new InvalidOperationException("Giá trị số trong ô Excel không hợp lệ.");
                    }
                    var cellElement = new XElement(ns + "c",
                        new XAttribute("r", reference),
                        new XAttribute("s", cell.StyleId),
                        new XElement(ns + "v", value.ToString("R", CultureInfo.InvariantCulture)));
                    rowElement.Add(cellElement);
                }
                else if (!string.IsNullOrEmpty(cell.Text))
                {
                    var cellElement = new XElement(ns + "c",
                        new XAttribute("r", reference),
                        new XAttribute("t", "inlineStr"),
                        new XAttribute("s", cell.StyleId),
                        new XElement(ns + "is",
                            new XElement(ns + "t",
                                new XAttribute(XNamespace.Xml + "space", "preserve"),
                                cell.Text)));
                    rowElement.Add(cellElement);
                }
                else
                {
                    rowElement.Add(new XElement(ns + "c",
                        new XAttribute("r", reference),
                        new XAttribute("s", cell.StyleId)));
                }
            }
            sheetData.Add(rowElement);
        }
        root.Add(sheetData);

        if (!string.IsNullOrEmpty(AutoFilterReference))
        {
            root.Add(new XElement(ns + "autoFilter", new XAttribute("ref", AutoFilterReference)));
        }
        if (_merges.Count > 0)
        {
            var merges = new XElement(ns + "mergeCells", new XAttribute("count", _merges.Count));
            foreach (var (fromRow, fromCol, toRow, toCol) in _merges)
            {
                merges.Add(new XElement(ns + "mergeCell",
                    new XAttribute("ref", $"{ColumnName(fromCol)}{fromRow}:{ColumnName(toCol)}{toRow}")));
            }
            root.Add(merges);
        }
        if (_validations.Count > 0)
        {
            var validations = new XElement(ns + "dataValidations", new XAttribute("count", _validations.Count));
            foreach (var validation in _validations)
            {
                validations.Add(new XElement(ns + "dataValidation",
                    new XAttribute("type", "list"),
                    new XAttribute("allowBlank", "1"),
                    new XAttribute("showInputMessage", "1"),
                    new XAttribute("showErrorMessage", "1"),
                    new XAttribute("errorStyle", "stop"),
                    new XAttribute("errorTitle", validation.ErrorTitle),
                    new XAttribute("error", validation.ErrorMessage),
                    new XAttribute("sqref", validation.Sqref),
                    new XElement(ns + "formula1", validation.Formula1)));
            }
            root.Add(validations);
        }
        root.Add(new XElement(ns + "pageMargins",
            new XAttribute("left", "0.7"),
            new XAttribute("right", "0.7"),
            new XAttribute("top", "0.75"),
            new XAttribute("bottom", "0.75"),
            new XAttribute("header", "0.3"),
            new XAttribute("footer", "0.3")));

        return XlsxWorkbookXml.Serialize(new XDocument(new XDeclaration("1.0", "utf-8", "yes"), root));
    }

    public static string ColumnName(int columnIndex)
    {
        if (columnIndex <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(columnIndex));
        }
        var builder = new StringBuilder();
        var value = columnIndex;
        while (value > 0)
        {
            var remainder = (value - 1) % 26;
            builder.Insert(0, (char)('A' + remainder));
            value = (value - 1) / 26;
        }
        return builder.ToString();
    }

    private XlsxCell GetCell(int row, int column)
    {
        if (row <= 0 || column <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(row));
        }
        if (!_cells.TryGetValue(row, out var columns))
        {
            columns = new SortedDictionary<int, XlsxCell>();
            _cells[row] = columns;
        }
        if (!columns.TryGetValue(column, out var cell))
        {
            cell = new XlsxCell();
            columns[column] = cell;
        }
        return cell;
    }

    private static string? CleanText(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return value;
        }
        StringBuilder? builder = null;
        for (var index = 0; index < value.Length; index++)
        {
            var character = value[index];
            var valid = character is '\t' or '\n' or '\r'
                || (character >= 0x20 && character != 0xFFFE && character != 0xFFFF);
            if (!valid)
            {
                builder ??= new StringBuilder(value.Length).Append(value, 0, index);
                continue;
            }
            builder?.Append(character);
        }
        return builder?.ToString() ?? value;
    }

    private sealed class XlsxCell
    {
        public int StyleId { get; set; }
        public string? Text { get; set; }
        public bool IsNumber { get; set; }
        public double? Number { get; set; }
    }

    private sealed record XlsxListValidation(string Sqref, string Formula1, string ErrorTitle, string ErrorMessage);
}

internal static class XlsxWorkbookXml
{
    internal static byte[] Serialize(XDocument document)
    {
        using var memory = new MemoryStream();
        using (var writer = XmlWriter.Create(memory, new XmlWriterSettings
        {
            Encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false),
            Indent = false,
            OmitXmlDeclaration = false,
            CloseOutput = false,
        }))
        {
            document.Save(writer);
        }
        return memory.ToArray();
    }
}

internal sealed class XlsxFormatException : Exception
{
    public XlsxFormatException(string message) : base(message)
    {
    }
}

internal sealed record XlsxRowData(int RowNumber, IReadOnlyDictionary<int, string> Cells);

internal sealed record XlsxSheetData(string Name, IReadOnlyList<XlsxRowData> Rows);

internal static class XlsxReader
{
    private const string MainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string RelationshipNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const long MaxMetadataBytes = 2 * 1024 * 1024;
    private const long MaxSharedStringsBytes = 12 * 1024 * 1024;
    private const long MaxSheetBytes = 25 * 1024 * 1024;

    public static XlsxSheetData ReadSheet(byte[] bytes, string? preferredSheetName)
    {
        if (bytes is null || bytes.Length == 0)
        {
            throw new XlsxFormatException("Tệp Excel rỗng.");
        }
        try
        {
            using var memory = new MemoryStream(bytes, writable: false);
            using var archive = new ZipArchive(memory, ZipArchiveMode.Read);
            var entries = new Dictionary<string, ZipArchiveEntry>(StringComparer.OrdinalIgnoreCase);
            foreach (var entry in archive.Entries)
            {
                entries[entry.FullName.Replace('\\', '/')] = entry;
            }

            if (!entries.TryGetValue("xl/workbook.xml", out var workbookEntry))
            {
                throw new XlsxFormatException("Tệp không phải Excel .xlsx hợp lệ.");
            }
            var workbook = LoadXml(workbookEntry, MaxMetadataBytes);
            var workbookNs = workbook.Root?.Name.Namespace ?? XNamespace.Get(MainNs);
            var sheets = workbook.Root?
                .Element(workbookNs + "sheets")?
                .Elements(workbookNs + "sheet")
                .ToList() ?? [];
            if (sheets.Count == 0)
            {
                throw new XlsxFormatException("Tệp Excel không có sheet nào.");
            }

            var relationships = LoadRelationships(entries);
            XElement? selectedSheet = null;
            if (!string.IsNullOrWhiteSpace(preferredSheetName))
            {
                selectedSheet = sheets.FirstOrDefault(sheet =>
                    string.Equals(((string?)sheet.Attribute("name"))?.Trim(), preferredSheetName.Trim(), StringComparison.OrdinalIgnoreCase));
                if (selectedSheet is null)
                {
                    if (sheets.Count > 1)
                    {
                        throw new XlsxFormatException($"Không tìm thấy sheet '{preferredSheetName}' trong tệp Excel.");
                    }
                    selectedSheet = sheets[0];
                }
            }
            else
            {
                selectedSheet = sheets[0];
            }

            var sheetName = ((string?)selectedSheet.Attribute("name"))?.Trim() ?? string.Empty;
            var relationshipId = (string?)selectedSheet.Attribute(XNamespace.Get(RelationshipNs) + "id")
                ?? (string?)selectedSheet.Attribute("id");
            if (string.IsNullOrEmpty(relationshipId) || !relationships.TryGetValue(relationshipId, out var target))
            {
                throw new XlsxFormatException("Không xác định được sheet dữ liệu trong tệp Excel.");
            }
            var sheetPath = ResolveTargetPath(target);
            if (!entries.TryGetValue(sheetPath, out var sheetEntry))
            {
                throw new XlsxFormatException("Không tìm thấy dữ liệu sheet trong tệp Excel.");
            }

            List<string>? sharedStrings = null;
            if (entries.TryGetValue("xl/sharedStrings.xml", out var sharedEntry))
            {
                var sharedDoc = LoadXml(sharedEntry, MaxSharedStringsBytes);
                var sharedNs = sharedDoc.Root?.Name.Namespace ?? XNamespace.Get(MainNs);
                sharedStrings = sharedDoc.Root?
                    .Elements(sharedNs + "si")
                    .Select(si => string.Concat(si.Descendants(sharedNs + "t").Select(t => t.Value)))
                    .ToList() ?? [];
            }

            var sheetDoc = LoadXml(sheetEntry, MaxSheetBytes);
            var sheetNs = sheetDoc.Root?.Name.Namespace ?? XNamespace.Get(MainNs);
            var rows = ReadRows(sheetDoc, sheetNs, sharedStrings);
            return new XlsxSheetData(sheetName, rows);
        }
        catch (XlsxFormatException)
        {
            throw;
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or UnauthorizedAccessException or XmlException or UriFormatException)
        {
            throw new XlsxFormatException("Tệp Excel không hợp lệ hoặc bị hỏng.");
        }
    }

    private static List<XlsxRowData> ReadRows(XDocument sheetDoc, XNamespace ns, List<string>? sharedStrings)
    {
        var rows = new List<XlsxRowData>();
        var sheetData = sheetDoc.Root?.Element(ns + "sheetData");
        if (sheetData is null)
        {
            return rows;
        }
        var lastRowNumber = 0;
        foreach (var rowElement in sheetData.Elements(ns + "row"))
        {
            var parsedRow = ParseRowNumber((string?)rowElement.Attribute("r"));
            var rowNumber = parsedRow > lastRowNumber ? parsedRow : lastRowNumber + 1;
            lastRowNumber = rowNumber;
            var cells = new SortedDictionary<int, string>();
            var nextColumn = 0;
            foreach (var cellElement in rowElement.Elements(ns + "c"))
            {
                var reference = (string?)cellElement.Attribute("r");
                var column = TryParseColumn(reference, out var parsedColumn) ? parsedColumn : nextColumn + 1;
                nextColumn = column;
                var type = (string?)cellElement.Attribute("t") ?? string.Empty;
                string? value;
                if (type == "inlineStr")
                {
                    var inline = cellElement.Element(ns + "is");
                    value = inline is null
                        ? null
                        : string.Concat(inline.Descendants(ns + "t").Select(t => t.Value));
                }
                else if (type == "s")
                {
                    var rawIndex = cellElement.Element(ns + "v")?.Value;
                    value = int.TryParse(rawIndex, NumberStyles.Integer, CultureInfo.InvariantCulture, out var index)
                        && sharedStrings is not null
                        && index >= 0
                        && index < sharedStrings.Count
                        ? sharedStrings[index]
                        : null;
                }
                else if (type == "b")
                {
                    var raw = cellElement.Element(ns + "v")?.Value?.Trim();
                    value = raw == "1" ? "TRUE" : raw == "0" ? "FALSE" : raw;
                }
                else
                {
                    value = cellElement.Element(ns + "v")?.Value;
                }
                if (!string.IsNullOrWhiteSpace(value))
                {
                    cells[column] = value;
                }
            }
            if (cells.Count > 0)
            {
                rows.Add(new XlsxRowData(rowNumber, cells));
            }
        }
        return rows;
    }

    private static Dictionary<string, string> LoadRelationships(Dictionary<string, ZipArchiveEntry> entries)
    {
        var relationships = new Dictionary<string, string>(StringComparer.Ordinal);
        if (!entries.TryGetValue("xl/_rels/workbook.xml.rels", out var entry))
        {
            return relationships;
        }
        var document = LoadXml(entry, MaxMetadataBytes);
        var ns = document.Root?.Name.Namespace ?? XNamespace.Get("http://schemas.openxmlformats.org/package/2006/relationships");
        foreach (var relationship in document.Root?.Elements(ns + "Relationship") ?? [])
        {
            var id = (string?)relationship.Attribute("Id");
            var type = (string?)relationship.Attribute("Type") ?? string.Empty;
            var target = (string?)relationship.Attribute("Target");
            if (!string.IsNullOrEmpty(id) && !string.IsNullOrEmpty(target) && type.EndsWith("/worksheet", StringComparison.Ordinal))
            {
                relationships[id] = target;
            }
        }
        return relationships;
    }

    private static string ResolveTargetPath(string target)
    {
        var normalized = target.Replace('\\', '/');
        if (normalized.StartsWith('/'))
        {
            return normalized.TrimStart('/');
        }
        var baseUri = new Uri("http://package/xl/");
        return new Uri(baseUri, normalized).AbsolutePath.TrimStart('/');
    }

    private static XDocument LoadXml(ZipArchiveEntry entry, long maxBytes)
    {
        if (entry.Length > maxBytes)
        {
            throw new XlsxFormatException("Tệp Excel quá lớn để xử lý.");
        }
        using var input = entry.Open();
        using var memory = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = input.Read(buffer, 0, buffer.Length)) > 0)
        {
            if (memory.Length + read > maxBytes)
            {
                throw new XlsxFormatException("Tệp Excel quá lớn để xử lý.");
            }
            memory.Write(buffer, 0, read);
        }
        memory.Position = 0;
        using var reader = XmlReader.Create(memory, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            IgnoreComments = true,
            IgnoreProcessingInstructions = true,
        });
        var document = XDocument.Load(reader, LoadOptions.None);
        if (document.Root is null)
        {
            throw new XlsxFormatException("Tệp Excel không hợp lệ hoặc bị hỏng.");
        }
        return document;
    }

    private static int ParseRowNumber(string? raw)
    {
        return int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value) && value > 0
            ? value
            : 0;
    }

    private static bool TryParseColumn(string? cellReference, out int column)
    {
        column = 0;
        if (string.IsNullOrEmpty(cellReference))
        {
            return false;
        }
        var letters = 0;
        foreach (var character in cellReference)
        {
            if (character == '$')
            {
                continue;
            }
            if (character is >= 'A' and <= 'Z')
            {
                column = column * 26 + (character - 'A' + 1);
                letters++;
            }
            else if (character is >= 'a' and <= 'z')
            {
                column = column * 26 + (character - 'a' + 1);
                letters++;
            }
            else
            {
                break;
            }
        }
        return letters is > 0 and <= 3 && column <= 16384;
    }
}
