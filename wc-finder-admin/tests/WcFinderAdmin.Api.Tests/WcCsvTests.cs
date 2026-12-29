using System.Text;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class WcCsvTests
{
    private const string FullHeader =
        "id,name,latitude,longitude,address,ward,landmarks,content,toilet_type,gender,is_free,is_open_24h,opening_hours,opening_time,closing_time,wheelchair,baby_changing,bidet,shower,has_parking,source,source_id,status,verification_status,rating,cleanliness_score,review_count";

    [Fact]
    public void Header_is_the_exact_twenty_seven_column_contract()
    {
        Assert.Equal(FullHeader, WcCsv.Header);
        Assert.Equal(27, WcCsv.Columns.Length);
        Assert.Equal(
            [
                "id", "name", "latitude", "longitude", "address", "ward", "landmarks", "content",
                "toilet_type", "gender", "is_free", "is_open_24h", "opening_hours",
                "opening_time", "closing_time", "wheelchair", "baby_changing",
                "bidet", "shower", "has_parking", "source", "source_id", "status",
                "verification_status", "rating", "cleanliness_score", "review_count",
            ],
            WcCsv.Columns);
    }

    [Fact]
    public void ParseFile_handles_bom_crlf_quotes_commas_and_embedded_newlines()
    {
        var csv = "\uFEFFname,latitude,longitude,content\r\n"
                  + "\"WC \"\"A\"\", near park\",21.0,105.8,\"line1\nline2\"\r\n";

        var parsed = WcCsv.ParseFile(csv);

        Assert.Empty(parsed.Errors);
        Assert.Equal(["name", "latitude", "longitude", "content"], parsed.Headers);
        var row = Assert.Single(parsed.Rows);
        Assert.Equal(2, row.RowNumber);
        Assert.Equal("WC \"A\", near park", row.Values["name"]);
        Assert.Equal("21.0", row.Values["latitude"]);
        Assert.Equal("105.8", row.Values["longitude"]);
        Assert.Equal("line1\nline2", row.Values["content"]);
    }

    [Fact]
    public void ParseFile_skips_blank_lines_but_keeps_row_numbers()
    {
        var csv = "latitude,longitude\n\n21.0,105.8\n3.0,106.0\n";
        var parsed = WcCsv.ParseFile(csv);

        Assert.Empty(parsed.Errors);
        Assert.Equal(2, parsed.Rows.Count);
        Assert.Equal(3, parsed.Rows[0].RowNumber);
        Assert.Equal(4, parsed.Rows[1].RowNumber);
    }

    [Fact]
    public void ParseFile_reports_missing_unknown_and_duplicate_headers()
    {
        var missing = WcCsv.ParseFile("name,longitude\nA,105");
        Assert.Contains(missing.Errors, e => e.Row == 1 && e.Field == "latitude");

        var unknown = WcCsv.ParseFile("latitude,longitude,foo\n1,2,3");
        Assert.Contains(unknown.Errors, e => e.Row == 1 && e.Field == "foo");

        var duplicate = WcCsv.ParseFile("latitude,longitude,LATITUDE\n1,2,3");
        Assert.Contains(duplicate.Errors, e => e.Row == 1 && e.Field == "latitude");
    }

    [Fact]
    public void ParseFile_reports_unclosed_quote_and_extra_cells()
    {
        var unclosed = WcCsv.ParseFile("latitude,longitude,name\n1,2,\"abc");
        Assert.Contains(unclosed.Errors, e => e.Row == 2);
        Assert.Empty(unclosed.Rows);

        var extra = WcCsv.ParseFile("latitude,longitude,name\n1,2,A,extra");
        Assert.Contains(extra.Errors, e => e.Row == 2 && e.Message.Contains("cột", StringComparison.OrdinalIgnoreCase));
        Assert.Empty(extra.Rows);
    }

    [Fact]
    public void ParseFile_enforces_max_rows_limit()
    {
        var csv = "latitude,longitude\n1,2\n3,4\n5,6";
        var parsed = WcCsv.ParseFile(csv, maxRows: 2);

        Assert.Equal(2, parsed.Rows.Count);
        Assert.Contains(parsed.Errors, e => e.Row == 4 && e.Message.Contains("2"));
    }

    [Fact]
    public void BuildPlan_updates_by_id_preserves_selected_blank_fields_and_nulls_the_rest()
    {
        var id = Guid.NewGuid();
        var existing = new ExistingWcRecord(id, "OSM", "node/1", "HIDDEN", "ADMIN_VERIFIED");
        var csv = Csv(Row(
            ("id", id.ToString()),
            ("name", ""),
            ("latitude", "21.0285"),
            ("longitude", "105.8542"),
            ("address", ""),
            ("source", ""),
            ("status", ""),
            ("verification_status", "")));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), [existing]);

        Assert.Empty(plan.Errors);
        Assert.Equal(1, plan.TotalRows);
        Assert.Equal(0, plan.Creates);
        Assert.Equal(1, plan.Updates);
        var planRow = Assert.Single(plan.Rows);
        Assert.Equal(ImportOperation.Update, planRow.Operation);
        Assert.Equal(2, planRow.RowNumber);
        Assert.Equal(id, planRow.TargetId);
        Assert.Equal(id, planRow.Values.Id);
        Assert.Null(planRow.Values.Name);
        Assert.Null(planRow.Values.Address);
        Assert.Equal(21.0285, planRow.Values.Latitude);
        Assert.Equal(105.8542, planRow.Values.Longitude);
        Assert.Equal("OSM", planRow.Values.Source);
        Assert.Null(planRow.Values.SourceId);
        Assert.Equal("HIDDEN", planRow.Values.Status);
        Assert.Equal("ADMIN_VERIFIED", planRow.Values.VerificationStatus);
        Assert.Null(planRow.Values.Rating);
    }

    [Fact]
    public void BuildPlan_matches_source_pair_creates_new_with_defaults_and_handles_minimal_header()
    {
        var id = Guid.NewGuid();
        var existing = new ExistingWcRecord(id, "OSM", "node/1", "HIDDEN", "ADMIN_VERIFIED");
        var csv = Csv(
            Row(("latitude", "21"), ("longitude", "105"), ("source", "OSM"), ("source_id", "node/1"), ("name", "Updated")),
            Row(("latitude", "10"), ("longitude", "106"), ("name", "New WC"), ("source_id", "fresh/1"), ("toilet_type", "mall")));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), [existing]);

        Assert.Empty(plan.Errors);
        Assert.Equal(2, plan.TotalRows);
        Assert.Equal(1, plan.Creates);
        Assert.Equal(1, plan.Updates);

        var update = plan.Rows.Single(r => r.Operation == ImportOperation.Update);
        Assert.Equal(id, update.TargetId);
        Assert.Equal("Updated", update.Values.Name);
        Assert.Equal("OSM", update.Values.Source);
        Assert.Equal("node/1", update.Values.SourceId);
        Assert.Equal("HIDDEN", update.Values.Status);
        Assert.Equal("ADMIN_VERIFIED", update.Values.VerificationStatus);

        var create = plan.Rows.Single(r => r.Operation == ImportOperation.Create);
        Assert.Null(create.TargetId);
        Assert.Null(create.Values.Id);
        Assert.Equal("New WC", create.Values.Name);
        Assert.Equal("COMMUNITY", create.Values.Source);
        Assert.Equal("fresh/1", create.Values.SourceId);
        Assert.Equal("ACTIVE", create.Values.Status);
        Assert.Equal("UNVERIFIED", create.Values.VerificationStatus);
        Assert.Equal("MALL", create.Values.ToiletType);
        Assert.Null(create.Values.Rating);

        var minimal = WcCsv.BuildPlan(WcCsv.ParseFile("latitude,longitude\n10,106"), []);
        Assert.Empty(minimal.Errors);
        var minimalRow = Assert.Single(minimal.Rows);
        Assert.Equal("COMMUNITY", minimalRow.Values.Source);
        Assert.Equal("ACTIVE", minimalRow.Values.Status);
        Assert.Equal("UNVERIFIED", minimalRow.Values.VerificationStatus);
    }

    [Fact]
    public void BuildPlan_strips_exported_formula_prefix_and_parses_opening_hours()
    {
        var csv = Csv(Row(
            ("latitude", "21"),
            ("longitude", "105"),
            ("name", "'=SUM(A1:A2)"),
            ("address", "'+84"),
            ("content", "'-content"),
            ("opening_hours", "Mo-Fr 08:00-17:30"),
            ("source_id", "'@source")));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), []);
        Assert.Empty(plan.Errors);
        var row = Assert.Single(plan.Rows).Values;
        Assert.Equal("=SUM(A1:A2)", row.Name);
        Assert.Equal("+84", row.Address);
        Assert.Equal("-content", row.Content);
        Assert.Equal("@source", row.SourceId);
        Assert.Equal("08:00", row.OpeningTime);
        Assert.Equal("17:30", row.ClosingTime);
    }

    [Fact]
    public void BuildPlan_reports_unknown_id_and_duplicate_id_in_file()
    {
        var missingId = Guid.NewGuid();
        var missingCsv = Csv(Row(("id", missingId.ToString()), ("latitude", "21"), ("longitude", "105")));
        var missingPlan = WcCsv.BuildPlan(WcCsv.ParseFile(missingCsv), []);
        Assert.Empty(missingPlan.Rows);
        Assert.Equal(0, missingPlan.Updates);
        Assert.Equal(0, missingPlan.Creates);
        Assert.Contains(missingPlan.Errors, e => e.Row == 2 && e.Field == "id" && e.Message.Contains("Không tìm thấy"));

        var id = Guid.NewGuid();
        var existing = new ExistingWcRecord(id, "COMMUNITY", null, "ACTIVE", "UNVERIFIED");
        var duplicateCsv = Csv(
            Row(("id", id.ToString()), ("latitude", "21"), ("longitude", "105")),
            Row(("id", id.ToString()), ("latitude", "21"), ("longitude", "105")));
        var duplicatePlan = WcCsv.BuildPlan(WcCsv.ParseFile(duplicateCsv), [existing]);
        Assert.Equal(1, duplicatePlan.Updates);
        Assert.Contains(duplicatePlan.Errors, e => e.Row == 3 && e.Field == "id" && e.Message.Contains("Trùng"));
    }

    [Fact]
    public void BuildPlan_reports_duplicate_pair_and_ambiguous_existing_pair()
    {
        var duplicateCsv = Csv(
            Row(("latitude", "21"), ("longitude", "105"), ("source", "OSM"), ("source_id", "node/1")),
            Row(("latitude", "21"), ("longitude", "105"), ("source", "OSM"), ("source_id", "node/1")));
        var duplicatePlan = WcCsv.BuildPlan(WcCsv.ParseFile(duplicateCsv), []);
        Assert.Equal(1, duplicatePlan.Creates);
        Assert.Contains(duplicatePlan.Errors, e => e.Row == 3 && e.Field == "source_id" && e.Message.Contains("Trùng"));

        var ambiguousExisting = new[]
        {
            new ExistingWcRecord(Guid.NewGuid(), "OSM", "node/1", "ACTIVE", "UNVERIFIED"),
            new ExistingWcRecord(Guid.NewGuid(), "OSM", "node/1", "ACTIVE", "UNVERIFIED"),
        };
        var ambiguousCsv = Csv(Row(("latitude", "21"), ("longitude", "105"), ("source", "OSM"), ("source_id", "node/1")));
        var ambiguousPlan = WcCsv.BuildPlan(WcCsv.ParseFile(ambiguousCsv), ambiguousExisting);
        Assert.Empty(ambiguousPlan.Rows);
        Assert.Contains(ambiguousPlan.Errors, e => e.Row == 2 && e.Field == "source_id" && e.Message.Contains("khớp nhiều"));
    }

    [Fact]
    public void BuildPlan_reports_two_rows_targeting_the_same_existing_wc()
    {
        var id = Guid.NewGuid();
        var existing = new ExistingWcRecord(id, "OSM", "node/1", "ACTIVE", "UNVERIFIED");
        var csv = Csv(
            Row(("id", id.ToString()), ("latitude", "21"), ("longitude", "105")),
            Row(("latitude", "21"), ("longitude", "105"), ("source", "OSM"), ("source_id", "node/1")));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), [existing]);

        Assert.Equal(1, plan.Updates);
        Assert.Contains(plan.Errors, e => e.Row == 3 && e.Message.Contains("Nhiều dòng cùng cập nhật"));
    }

    [Fact]
    public void BuildPlan_validates_required_and_typed_fields_with_row_and_field()
    {
        var csv = Csv(Row(
            ("latitude", "91"),
            ("longitude", ""),
            ("toilet_type", "BAD"),
            ("gender", "X"),
            ("is_free", "maybe"),
            ("has_parking", "maybe"),
            ("opening_time", "9:00"),
            ("status", "WRONG"),
            ("verification_status", "NOPE"),
            ("rating", "6"),
            ("cleanliness_score", "-1"),
            ("review_count", "-2"),
            ("source", new string('a', 51))));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), []);

        Assert.Empty(plan.Rows);
        Assert.Equal(0, plan.Creates);
        Assert.Equal(0, plan.Updates);
        var fields = plan.Errors.Where(e => e.Row == 2).Select(e => e.Field).ToHashSet();
        Assert.Contains("latitude", fields);
        Assert.Contains("longitude", fields);
        Assert.Contains("toilet_type", fields);
        Assert.Contains("gender", fields);
        Assert.Contains("is_free", fields);
        Assert.Contains("has_parking", fields);
        Assert.Contains("opening_time", fields);
        Assert.Contains("status", fields);
        Assert.Contains("verification_status", fields);
        Assert.Contains("rating", fields);
        Assert.Contains("cleanliness_score", fields);
        Assert.Contains("review_count", fields);
        Assert.Contains("source", fields);
    }

    [Fact]
    public void BuildPlan_parses_has_parking_tri_state()
    {
        var csv = Csv(
            Row(("latitude", "10"), ("longitude", "106"), ("has_parking", "true")),
            Row(("latitude", "11"), ("longitude", "107"), ("has_parking", "false")),
            Row(("latitude", "12"), ("longitude", "108")));

        var plan = WcCsv.BuildPlan(WcCsv.ParseFile(csv), []);

        Assert.Empty(plan.Errors);
        Assert.True(plan.Rows[0].Values.HasParking);
        Assert.False(plan.Rows[1].Values.HasParking);
        Assert.Null(plan.Rows[2].Values.HasParking);
    }

    [Fact]
    public void Export_writes_bom_header_escaping_and_formula_prefixes()
    {
        var id = Guid.Parse("11111111-1111-1111-1111-111111111111");
        var row = new WcCsvRow
        {
            Id = id,
            Name = "=SUM(A1:A2)",
            Latitude = 21.0285,
            Longitude = 105.8542,
            Address = "+84, \"Hà Nội\"\nLine2",
            Ward = "Phường Bến Nghé",
            Landmarks = "=landmark",
            Content = "-content",
            ToiletType = "MALL",
            Gender = "UNISEX",
            IsFree = true,
            IsOpen24h = false,
            OpeningHours = "@hours",
            OpeningTime = "08:00",
            ClosingTime = "17:30",
            Wheelchair = true,
            BabyChanging = false,
            Bidet = null,
            Shower = true,
            HasParking = true,
            Source = "COMMUNITY",
            SourceId = "=id",
            Status = "ACTIVE",
            VerificationStatus = "UNVERIFIED",
            Rating = 4.5m,
            CleanlinessScore = 4.25m,
            ReviewCount = 7,
        };

        var bytes = WcCsv.Export([row]);

        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var text = Encoding.UTF8.GetString(bytes[3..]);
        Assert.StartsWith(FullHeader + "\r\n", text);

        var parsed = WcCsv.ParseFile(text);
        Assert.Empty(parsed.Errors);
        var values = Assert.Single(parsed.Rows).Values;
        Assert.Equal(id.ToString(), values["id"]);
        Assert.Equal("'=SUM(A1:A2)", values["name"]);
        Assert.Equal("21.0285", values["latitude"]);
        Assert.Equal("105.8542", values["longitude"]);
        Assert.Equal("'+84, \"Hà Nội\"\nLine2", values["address"]);
        Assert.Equal("Phường Bến Nghé", values["ward"]);
        Assert.Equal("'=landmark", values["landmarks"]);
        Assert.Equal("'-content", values["content"]);
        Assert.Equal("MALL", values["toilet_type"]);
        Assert.Equal("UNISEX", values["gender"]);
        Assert.Equal("true", values["is_free"]);
        Assert.Equal("false", values["is_open_24h"]);
        Assert.Equal("'@hours", values["opening_hours"]);
        Assert.Equal("08:00", values["opening_time"]);
        Assert.Equal("17:30", values["closing_time"]);
        Assert.Equal("true", values["wheelchair"]);
        Assert.Equal("false", values["baby_changing"]);
        Assert.Equal("", values["bidet"]);
        Assert.Equal("true", values["shower"]);
        Assert.Equal("true", values["has_parking"]);
        Assert.Equal("COMMUNITY", values["source"]);
        Assert.Equal("'=id", values["source_id"]);
        Assert.Equal("ACTIVE", values["status"]);
        Assert.Equal("UNVERIFIED", values["verification_status"]);
        Assert.Equal("4.5", values["rating"]);
        Assert.Equal("4.25", values["cleanliness_score"]);
        Assert.Equal("7", values["review_count"]);
    }

    private static Dictionary<string, string> Row(params (string Key, string Value)[] cells)
    {
        return cells.ToDictionary(c => c.Key, c => c.Value);
    }

    private static string Csv(params Dictionary<string, string>[] rows)
    {
        var builder = new StringBuilder();
        builder.Append(WcCsv.Header).Append("\r\n");
        foreach (var row in rows)
        {
            var cells = WcCsv.Columns.Select(column =>
            {
                row.TryGetValue(column, out var value);
                return EscapeCsvCell(value ?? string.Empty);
            });
            builder.Append(string.Join(",", cells)).Append("\r\n");
        }
        return builder.ToString();
    }

    private static string EscapeCsvCell(string value)
    {
        if (value.Contains(',') || value.Contains('"') || value.Contains('\n') || value.Contains('\r'))
        {
            return "\"" + value.Replace("\"", "\"\"") + "\"";
        }
        return value;
    }
}
