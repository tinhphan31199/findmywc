using System.Net;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;
using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Configuration;
using WcFinderAdmin.Api.Data;

namespace WcFinderAdmin.Api.Services;

public sealed record OpenSearchSyncResult(int Indexed, int Batches, DateTimeOffset SyncedAt);

public enum OpenSearchSyncFailure
{
    NotConfigured,
    Unavailable,
}

public sealed class OpenSearchSyncException : Exception
{
    public OpenSearchSyncFailure Failure { get; }

    public OpenSearchSyncException(
        OpenSearchSyncFailure failure,
        string message,
        Exception? innerException = null)
        : base(message, innerException)
    {
        Failure = failure;
    }
}

public interface IOpenSearchClient
{
    Task ReindexToiletAsync(Guid id, CancellationToken cancellationToken = default);
    Task ReindexToiletsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default);
    Task DeleteDocAsync(Guid id, CancellationToken cancellationToken = default);
    Task<OpenSearchSyncResult> ReindexAllAsync(CancellationToken cancellationToken = default);
}

public sealed class OpenSearchClient : IOpenSearchClient, IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All),
    };

    private const string IndexName = "toilets";
    private const int CooldownSeconds = 60;
    private const int BulkBatchSize = 500;

    internal const string IndexMappingJson = """
    {
      "settings": {
        "number_of_shards": 1,
        "number_of_replicas": 0,
        "analysis": {
          "analyzer": {
            "vi_fold": {
              "type": "custom",
              "tokenizer": "standard",
              "filter": ["lowercase", "asciifolding"]
            }
          }
        }
      },
      "mappings": {
        "properties": {
          "name": {"type": "text", "analyzer": "vi_fold"},
          "address": {"type": "text", "analyzer": "vi_fold"},
          "ward": {"type": "text", "analyzer": "vi_fold"},
          "landmarks": {"type": "text", "analyzer": "vi_fold"},
          "toilet_type": {"type": "keyword"},
          "gender": {"type": "keyword"},
          "is_free": {"type": "boolean"},
          "wheelchair": {"type": "boolean"},
          "baby_changing": {"type": "boolean"},
          "bidet": {"type": "boolean"},
          "shower": {"type": "boolean"},
          "has_parking": {"type": "boolean"},
          "rating": {"type": "float"},
          "review_count": {"type": "integer"},
          "verification_status": {"type": "keyword"},
          "is_open_24h": {"type": "boolean"},
          "opening_hours": {"type": "keyword"},
          "location": {"type": "geo_point"}
        }
      }
    }
    """;

    internal const string ContextMappingJson = """
    {
      "properties": {
        "ward": {"type": "text", "analyzer": "vi_fold"},
        "landmarks": {"type": "text", "analyzer": "vi_fold"},
        "has_parking": {"type": "boolean"}
      }
    }
    """;

    private const string ToiletSyncSelectSql = """
        SELECT id AS Id,
               name AS Name,
               address AS Address,
               ward AS Ward,
               landmarks AS Landmarks,
               toilet_type AS ToiletType,
               gender AS Gender,
               is_free AS IsFree,
               wheelchair AS Wheelchair,
               baby_changing AS BabyChanging,
               bidet AS Bidet,
               shower AS Shower,
               has_parking AS HasParking,
               rating AS Rating,
               review_count AS ReviewCount,
               verification_status AS VerificationStatus,
               is_open_24h AS IsOpen24h,
               opening_hours AS OpeningHours,
               ST_Y(location::geometry) AS Latitude,
               ST_X(location::geometry) AS Longitude
        FROM toilets
        """;

    private const string ToiletSyncSql = ToiletSyncSelectSql + "\nWHERE id = ANY(@Ids)";
    private const string FirstSyncBatchSql = ToiletSyncSelectSql + "\nORDER BY id\nLIMIT @Limit";
    private const string NextSyncBatchSql = ToiletSyncSelectSql + "\nWHERE id > @AfterId\nORDER BY id\nLIMIT @Limit";

    private readonly Database _database;
    private readonly ILogger<OpenSearchClient> _logger;
    private readonly TimeProvider _timeProvider;
    private readonly SemaphoreSlim _ensureLock = new(1, 1);
    private readonly SemaphoreSlim _syncLock = new(1, 1);
    private readonly bool _enabled;
    private readonly HttpClient? _http;
    private readonly string? _baseUrl;
    private volatile bool _indexEnsured;
    private long _downUntilTicks;

    public OpenSearchClient(
        AdminSettings settings,
        Database database,
        ILogger<OpenSearchClient> logger,
        TimeProvider timeProvider)
    {
        _database = database;
        _logger = logger;
        _timeProvider = timeProvider;

        var rawUrl = settings.ElasticsearchUrl;
        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            return;
        }

        var normalized = rawUrl.Trim();
        if (!normalized.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            && !normalized.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
        {
            normalized = "https://" + normalized;
        }

        if (!Uri.TryCreate(normalized, UriKind.Absolute, out var uri))
        {
            _logger.LogWarning("Invalid ELASTICSEARCH_URL; OpenSearch side effects disabled.");
            return;
        }

        var builder = new UriBuilder(uri)
        {
            UserName = string.Empty,
            Password = string.Empty,
        };
        _baseUrl = builder.Uri.ToString().TrimEnd('/');

        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        _enabled = true;
    }

    public async Task ReindexToiletAsync(Guid id, CancellationToken cancellationToken = default)
    {
        if (!_enabled || IsDown())
        {
            return;
        }

        try
        {
            var documents = await LoadDocumentsAsync([id], cancellationToken);
            if (documents.Count == 0)
            {
                return;
            }

            await EnsureIndexAsync(cancellationToken);
            await IndexDocumentAsync(documents[0], cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("OpenSearch reindex failed (fail-soft): {Message}", ex.Message);
        }
    }

    public async Task ReindexToiletsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default)
    {
        if (!_enabled || IsDown())
        {
            return;
        }

        try
        {
            var distinctIds = ids.Distinct().ToArray();
            if (distinctIds.Length == 0)
            {
                return;
            }

            foreach (var batch in distinctIds.Chunk(BulkBatchSize))
            {
                var documents = await LoadDocumentsAsync(batch, cancellationToken);
                if (documents.Count == 0)
                {
                    continue;
                }

                await EnsureIndexAsync(cancellationToken);
                await BulkIndexDocumentsAsync(documents, failOnItemErrors: false, cancellationToken);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("OpenSearch bulk reindex failed (fail-soft): {Message}", ex.Message);
        }
    }

    public async Task<OpenSearchSyncResult> ReindexAllAsync(CancellationToken cancellationToken = default)
    {
        if (!_enabled || _http is null)
        {
            throw new OpenSearchSyncException(
                OpenSearchSyncFailure.NotConfigured,
                "OpenSearch chưa được cấu hình.");
        }

        // Đồng bộ tường minh luôn thử lại dù side effect trước đó đã đánh dấu down.
        Interlocked.Exchange(ref _downUntilTicks, 0);
        await _syncLock.WaitAsync(cancellationToken);
        try
        {
            try
            {
                await EnsureIndexAsync(cancellationToken, forceMappingUpdate: true);

                var indexed = 0;
                var batches = 0;
                Guid? afterId = null;

                await using var connection = await _database.OpenAsync(cancellationToken);
                while (true)
                {
                    var rows = (afterId is null
                        ? await connection.QueryAsync<ToiletDocRow>(new CommandDefinition(
                            FirstSyncBatchSql,
                            new { Limit = BulkBatchSize },
                            cancellationToken: cancellationToken))
                        : await connection.QueryAsync<ToiletDocRow>(new CommandDefinition(
                            NextSyncBatchSql,
                            new { AfterId = afterId.Value, Limit = BulkBatchSize },
                            cancellationToken: cancellationToken))).ToList();
                    if (rows.Count == 0)
                    {
                        break;
                    }

                    var documents = rows.Select(ToDocument).ToList();
                    await BulkIndexDocumentsAsync(documents, failOnItemErrors: true, cancellationToken);
                    indexed += documents.Count;
                    batches++;
                    afterId = rows[^1].Id;

                    if (rows.Count < BulkBatchSize)
                    {
                        break;
                    }
                }

                await RefreshIndexAsync(cancellationToken);
                return new OpenSearchSyncResult(indexed, batches, _timeProvider.GetUtcNow());
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (OpenSearchSyncException ex)
            {
                MarkDown();
                _logger.LogWarning("OpenSearch full reindex failed: {Message}", ex.Message);
                throw;
            }
            catch (Exception ex) when (ex is not NpgsqlException)
            {
                MarkDown();
                _logger.LogWarning("OpenSearch full reindex failed: {Message}", ex.Message);
                throw new OpenSearchSyncException(
                    OpenSearchSyncFailure.Unavailable,
                    "OpenSearch không phản hồi hoặc trả về lỗi.",
                    ex);
            }
        }
        finally
        {
            _syncLock.Release();
        }
    }

    public async Task DeleteDocAsync(Guid id, CancellationToken cancellationToken = default)
    {
        if (!_enabled || IsDown())
        {
            return;
        }

        try
        {
            await EnsureIndexAsync(cancellationToken);
            using var request = CreateRequest(HttpMethod.Delete, $"/{IndexName}/_doc/{id:D}");
            using var response = await _http!.SendAsync(request, cancellationToken);
            if (response.IsSuccessStatusCode || response.StatusCode == HttpStatusCode.NotFound)
            {
                return;
            }

            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"OpenSearch delete returned {(int)response.StatusCode}: {Truncate(body)}");
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            MarkDown();
            _logger.LogWarning("OpenSearch delete failed (fail-soft): {Message}", ex.Message);
        }
    }

    public void Dispose()
    {
        _http?.Dispose();
        _ensureLock.Dispose();
        _syncLock.Dispose();
    }

    private async Task<List<SearchDocument>> LoadDocumentsAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken cancellationToken)
    {
        await using var connection = await _database.OpenAsync(cancellationToken);
        var rows = await connection.QueryAsync<ToiletDocRow>(new CommandDefinition(
            ToiletSyncSql,
            new { Ids = ids.ToArray() },
            cancellationToken: cancellationToken));

        return rows.Select(ToDocument).ToList();
    }

    internal static SearchDocument ToDocument(ToiletDocRow row)
    {
        var body = new Dictionary<string, object?>
        {
            ["name"] = row.Name,
            ["address"] = row.Address,
            ["ward"] = row.Ward,
            ["landmarks"] = row.Landmarks,
            ["toilet_type"] = row.ToiletType,
            ["gender"] = row.Gender,
            ["is_free"] = row.IsFree,
            ["wheelchair"] = row.Wheelchair,
            ["baby_changing"] = row.BabyChanging,
            ["bidet"] = row.Bidet,
            ["shower"] = row.Shower,
            ["has_parking"] = row.HasParking,
            ["rating"] = row.Rating.HasValue ? (double?)Convert.ToDouble(row.Rating.Value) : null,
            ["review_count"] = row.ReviewCount,
            ["verification_status"] = row.VerificationStatus,
            ["is_open_24h"] = row.IsOpen24h,
            ["opening_hours"] = row.OpeningHours,
            ["location"] = new Dictionary<string, double>
            {
                ["lat"] = row.Latitude,
                ["lon"] = row.Longitude,
            },
        };

        return new SearchDocument(row.Id, body);
    }

    internal static string BuildBulkNdjson(IReadOnlyList<SearchDocument> documents)
    {
        var ndjson = new StringBuilder();
        foreach (var document in documents)
        {
            ndjson.Append("{\"index\":{\"_index\":\"")
                .Append(IndexName)
                .Append("\",\"_id\":\"")
                .Append(document.Id.ToString("D"))
                .Append("\"}}\n");
            ndjson.Append(JsonSerializer.Serialize(document.Body, JsonOptions)).Append('\n');
        }

        return ndjson.ToString();
    }

    internal static int CountBulkErrors(string responseBody)
    {
        if (string.IsNullOrWhiteSpace(responseBody))
        {
            return 0;
        }

        try
        {
            using var document = JsonDocument.Parse(responseBody);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !root.TryGetProperty("errors", out var errors)
                || errors.ValueKind != JsonValueKind.True)
            {
                return 0;
            }

            var failed = 0;
            if (root.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in items.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object)
                    {
                        continue;
                    }

                    foreach (var operation in item.EnumerateObject())
                    {
                        if (operation.Value.ValueKind == JsonValueKind.Object
                            && operation.Value.TryGetProperty("error", out var error)
                            && error.ValueKind != JsonValueKind.Null)
                        {
                            failed++;
                        }
                        break;
                    }
                }
            }

            return failed > 0 ? failed : 1;
        }
        catch (JsonException)
        {
            return responseBody.Contains("\"errors\":true", StringComparison.Ordinal) ? 1 : 0;
        }
    }

    private async Task BulkIndexDocumentsAsync(
        IReadOnlyList<SearchDocument> documents,
        bool failOnItemErrors,
        CancellationToken cancellationToken)
    {
        if (documents.Count == 0)
        {
            return;
        }

        var ndjson = BuildBulkNdjson(documents);
        using var request = CreateRequest(HttpMethod.Post, "/_bulk", ndjson, "application/x-ndjson");
        using var response = await _http!.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new OpenSearchSyncException(
                OpenSearchSyncFailure.Unavailable,
                $"OpenSearch bulk returned {(int)response.StatusCode}: {Truncate(body)}");
        }

        var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);
        var failedItems = CountBulkErrors(responseBody);
        if (failedItems > 0)
        {
            if (failOnItemErrors)
            {
                throw new OpenSearchSyncException(
                    OpenSearchSyncFailure.Unavailable,
                    $"OpenSearch bulk returned {failedItems} item errors for {documents.Count} documents.");
            }

            _logger.LogWarning(
                "OpenSearch bulk returned {Failed}/{Count} item errors (fail-soft).",
                failedItems,
                documents.Count);
        }
    }

    private async Task RefreshIndexAsync(CancellationToken cancellationToken)
    {
        using var request = CreateRequest(HttpMethod.Post, $"/{IndexName}/_refresh");
        using var response = await _http!.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new OpenSearchSyncException(
                OpenSearchSyncFailure.Unavailable,
                $"OpenSearch refresh returned {(int)response.StatusCode}: {Truncate(body)}");
        }
    }

    private async Task IndexDocumentAsync(SearchDocument document, CancellationToken cancellationToken)
    {
        var json = JsonSerializer.Serialize(document.Body, JsonOptions);
        using var request = CreateRequest(HttpMethod.Put, $"/{IndexName}/_doc/{document.Id:D}", json, "application/json");
        using var response = await _http!.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"OpenSearch index doc returned {(int)response.StatusCode}: {Truncate(body)}");
        }
    }

    private async Task EnsureIndexAsync(
        CancellationToken cancellationToken,
        bool forceMappingUpdate = false)
    {
        if (_indexEnsured)
        {
            if (forceMappingUpdate)
            {
                await TryUpdateContextMappingAsync(cancellationToken);
            }
            return;
        }

        await _ensureLock.WaitAsync(cancellationToken);
        try
        {
            if (_indexEnsured)
            {
                return;
            }

            using (var headRequest = CreateRequest(HttpMethod.Head, $"/{IndexName}"))
            using (var headResponse = await _http!.SendAsync(headRequest, cancellationToken))
            {
                if (headResponse.IsSuccessStatusCode)
                {
                    _indexEnsured = true;
                    await TryUpdateContextMappingAsync(cancellationToken);
                    return;
                }

                if (headResponse.StatusCode != HttpStatusCode.NotFound)
                {
                    var body = await headResponse.Content.ReadAsStringAsync(cancellationToken);
                    throw new HttpRequestException(
                        $"OpenSearch HEAD index returned {(int)headResponse.StatusCode}: {Truncate(body)}");
                }
            }

            using var putRequest = CreateRequest(HttpMethod.Put, $"/{IndexName}", IndexMappingJson, "application/json");
            using var putResponse = await _http!.SendAsync(putRequest, cancellationToken);
            var indexCreated = putResponse.IsSuccessStatusCode;
            if (!indexCreated)
            {
                var body = await putResponse.Content.ReadAsStringAsync(cancellationToken);
                if (!body.Contains("resource_already_exists_exception", StringComparison.OrdinalIgnoreCase))
                {
                    throw new HttpRequestException(
                        $"OpenSearch create index returned {(int)putResponse.StatusCode}: {Truncate(body)}");
                }
            }

            _indexEnsured = true;
            if (!indexCreated)
            {
                await TryUpdateContextMappingAsync(cancellationToken);
            }
        }
        finally
        {
            _ensureLock.Release();
        }
    }

    private async Task TryUpdateContextMappingAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var request = CreateRequest(
                HttpMethod.Put,
                $"/{IndexName}/_mapping",
                ContextMappingJson,
                "application/json");
            using var response = await _http!.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogWarning(
                    "OpenSearch context mapping update failed (fail-soft): HTTP {Status} {Body}",
                    (int)response.StatusCode,
                    Truncate(body));
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                "OpenSearch context mapping update failed (fail-soft): {Message}",
                ex.Message);
        }
    }

    private HttpRequestMessage CreateRequest(
        HttpMethod method,
        string path,
        string? body = null,
        string? contentType = null)
    {
        var request = new HttpRequestMessage(method, _baseUrl + path);

        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, contentType ?? "application/json");
        }

        return request;
    }

    private static string Truncate(string value)
    {
        return value.Length <= 300 ? value : value[..300];
    }

    private void MarkDown()
    {
        Interlocked.Exchange(
            ref _downUntilTicks,
            _timeProvider.GetUtcNow().AddSeconds(CooldownSeconds).UtcTicks);
    }

    private bool IsDown()
    {
        return _timeProvider.GetUtcNow().UtcTicks < Interlocked.Read(ref _downUntilTicks);
    }
}

internal sealed record SearchDocument(Guid Id, Dictionary<string, object?> Body);

internal sealed class ToiletDocRow
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public string? Address { get; set; }
    public string? Ward { get; set; }
    public string? Landmarks { get; set; }
    public string? ToiletType { get; set; }
    public string? Gender { get; set; }
    public bool? IsFree { get; set; }
    public bool? Wheelchair { get; set; }
    public bool? BabyChanging { get; set; }
    public bool? Bidet { get; set; }
    public bool? Shower { get; set; }
    public bool? HasParking { get; set; }
    public decimal? Rating { get; set; }
    public int ReviewCount { get; set; }
    public string? VerificationStatus { get; set; }
    public bool? IsOpen24h { get; set; }
    public string? OpeningHours { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
}
