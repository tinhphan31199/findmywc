using System.Text.Json;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Tests;

public class OpenSearchSyncTests
{
    [Fact]
    public void IndexMappingIncludesWardAndLandmarksWithVietnameseAnalyzer()
    {
        using var mapping = JsonDocument.Parse(OpenSearchClient.IndexMappingJson);
        var properties = mapping.RootElement.GetProperty("mappings").GetProperty("properties");

        AssertContextField(properties, "ward");
        AssertContextField(properties, "landmarks");
    }

    [Fact]
    public void ContextMappingUpdatesWardAndLandmarksWithVietnameseAnalyzer()
    {
        using var mapping = JsonDocument.Parse(OpenSearchClient.ContextMappingJson);
        var properties = mapping.RootElement.GetProperty("properties");

        AssertContextField(properties, "ward");
        AssertContextField(properties, "landmarks");
    }

    [Fact]
    public void MappingsIncludeHasParkingBoolean()
    {
        using var mapping = JsonDocument.Parse(OpenSearchClient.IndexMappingJson);
        var properties = mapping.RootElement.GetProperty("mappings").GetProperty("properties");
        Assert.Equal("boolean", properties.GetProperty("has_parking").GetProperty("type").GetString());

        using var context = JsonDocument.Parse(OpenSearchClient.ContextMappingJson);
        var contextProperties = context.RootElement.GetProperty("properties");
        Assert.Equal("boolean", contextProperties.GetProperty("has_parking").GetProperty("type").GetString());
    }

    [Fact]
    public void ToDocumentIncludesNewContextFields()
    {
        var id = Guid.NewGuid();
        var document = OpenSearchClient.ToDocument(new ToiletDocRow
        {
            Id = id,
            Name = "WC Sạch",
            Address = "12 Lê Lợi",
            Ward = "Phường Bến Nghé",
            Landmarks = "Công viên Tao Đàn",
            HasParking = true,
            Latitude = 10.7769,
            Longitude = 106.7009,
        });

        Assert.Equal(id, document.Id);
        Assert.Equal("Phường Bến Nghé", document.Body["ward"]);
        Assert.Equal("Công viên Tao Đàn", document.Body["landmarks"]);
        Assert.Equal(true, document.Body["has_parking"]);
    }

    [Fact]
    public void BulkPayloadContainsActionAndDocumentWithContextFields()
    {
        var id = Guid.Parse("8f1c2e7a-6b1e-4e0e-9d9c-1a2b3c4d5e6f");
        var document = new SearchDocument(id, new Dictionary<string, object?>
        {
            ["name"] = "WC Sạch",
            ["ward"] = "Phường Bến Nghé",
            ["landmarks"] = "Công viên Tao Đàn",
        });

        var payload = OpenSearchClient.BuildBulkNdjson([document]);
        var lines = payload.Split('\n', StringSplitOptions.RemoveEmptyEntries);

        Assert.Equal(2, lines.Length);
        using var action = JsonDocument.Parse(lines[0]);
        var index = action.RootElement.GetProperty("index");
        Assert.Equal("toilets", index.GetProperty("_index").GetString());
        Assert.Equal(id.ToString("D"), index.GetProperty("_id").GetString());
        Assert.Contains("\"ward\":\"Phường Bến Nghé\"", lines[1]);
        Assert.Contains("\"landmarks\":\"Công viên Tao Đàn\"", lines[1]);
    }

    [Fact]
    public void CountBulkErrorsReadsItemErrors()
    {
        Assert.Equal(0, OpenSearchClient.CountBulkErrors("{\"took\":1,\"errors\":false,\"items\":[]}"));
        Assert.Equal(0, OpenSearchClient.CountBulkErrors("not-json"));
        Assert.Equal(
            1,
            OpenSearchClient.CountBulkErrors(
                "{\"errors\":true,\"items\":[{\"index\":{\"_id\":\"1\",\"status\":201}},{\"index\":{\"_id\":\"2\",\"status\":400,\"error\":{\"type\":\"mapper_parsing_exception\"}}}]}"));
    }

    private static void AssertContextField(JsonElement properties, string field)
    {
        var property = properties.GetProperty(field);
        Assert.Equal("text", property.GetProperty("type").GetString());
        Assert.Equal("vi_fold", property.GetProperty("analyzer").GetString());
    }
}
