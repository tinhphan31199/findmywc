using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Dapper;
using WcFinderAdmin.Api.Configuration;
using WcFinderAdmin.Api.Data;

namespace WcFinderAdmin.Api.Services;

public interface IOpenSearchClient
{
    Task ReindexToiletAsync(Guid id, CancellationToken cancellationToken = default);
    Task ReindexToiletsAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken = default);
    Task DeleteDocAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed class OpenSearchClient : IOpenSearchClient, IDisposable
{
    private const string IndexName = "toilets";
    private const int CooldownSeconds = 60;
    private const int BulkBatchSize = 500;

    private const string IndexMappingJson = """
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
          "toilet_type": {"type": "keyword"},
          "gender": {"type": "keyword"},
          "is_free": {"type": "boolean"},
          "wheelchair": {"type": "boolean"},
          "baby_changing": {"type": "boolean"},
          "bidet": {"type": "boolean"},
          "shower": {"type": "boolean"},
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

    private const string ToiletSyncSql = """
        SELECT id AS Id,
               name AS Name,
               address AS Address,
               toilet_type AS ToiletType,
               gender AS Gender,
               is_free AS IsFree,
               wheelchair AS Wheelchair,
               baby_changing AS BabyChanging,
               bidet AS Bidet,
               shower AS Shower,
               rating AS Rating,
               review_count AS ReviewCount,
               verification_status AS VerificationStatus,
               is_open_24h AS IsOpen24h,
               opening_hours AS OpeningHours,
               ST_Y(location::geometry) AS Latitude,
               ST_X(location::geometry) AS Longitude
        FROM toilets
        WHERE id = ANY(@Ids)
        """;

    private readonly Database _database;
    private readonly ILogger<OpenSearchClient> _logger;
    private readonly TimeProvider _timeProvider;
    private readonly SemaphoreSlim _ensureLock = new(1, 1);
    private readonly bool _enabled;
    private readonly HttpClient? _http;
    private readonly string? _baseUrl;
    private readonly AuthenticationHeaderValue? _authorization;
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

        var user = settings.ElasticsearchUsername;
        var password = settings.ElasticsearchPassword;
        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            var parts = uri.UserInfo.Split(':', 2);
            user = Uri.UnescapeDataString(parts[0]);
            password = parts.Length == 2 ? Uri.UnescapeDataString(parts[1]) : null;
        }

        var builder = new UriBuilder(uri)
        {
            UserName = string.Empty,
            Password = string.Empty,
        };
        _baseUrl = builder.Uri.ToString().TrimEnd('/');

        if (!string.IsNullOrEmpty(user))
        {
            var token = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{user}:{password ?? string.Empty}"));
            _authorization = new AuthenticationHeaderValue("Basic", token);
        }

        var handler = new HttpClientHandler();
        if (!settings.ElasticsearchVerify)
        {
            handler.ServerCertificateCustomValidationCallback =
                HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
        }

        _http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) };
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
                var ndjson = new StringBuilder();
                foreach (var document in documents)
                {
                    ndjson.Append("{\"index\":{\"_index\":\"")
                        .Append(IndexName)
                        .Append("\",\"_id\":\"")
                        .Append(document.Id.ToString("D"))
                        .Append("\"}}\n");
                    ndjson.Append(JsonSerializer.Serialize(document.Body)).Append('\n');
                }

                using var request = CreateRequest(HttpMethod.Post, "/_bulk", ndjson.ToString(), "application/x-ndjson");
                using var response = await _http!.SendAsync(request, cancellationToken);
                if (!response.IsSuccessStatusCode)
                {
                    var body = await response.Content.ReadAsStringAsync(cancellationToken);
                    throw new HttpRequestException(
                        $"OpenSearch bulk returned {(int)response.StatusCode}: {Truncate(body)}");
                }

                var responseBody = await response.Content.ReadAsStringAsync(cancellationToken);
                if (responseBody.Contains("\"errors\":true", StringComparison.Ordinal))
                {
                    _logger.LogWarning(
                        "OpenSearch bulk returned item errors for {Count} documents (fail-soft).",
                        documents.Count);
                }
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

    private static SearchDocument ToDocument(ToiletDocRow row)
    {
        var body = new Dictionary<string, object?>
        {
            ["name"] = row.Name,
            ["address"] = row.Address,
            ["toilet_type"] = row.ToiletType,
            ["gender"] = row.Gender,
            ["is_free"] = row.IsFree,
            ["wheelchair"] = row.Wheelchair,
            ["baby_changing"] = row.BabyChanging,
            ["bidet"] = row.Bidet,
            ["shower"] = row.Shower,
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

    private async Task IndexDocumentAsync(SearchDocument document, CancellationToken cancellationToken)
    {
        var json = JsonSerializer.Serialize(document.Body);
        using var request = CreateRequest(HttpMethod.Put, $"/{IndexName}/_doc/{document.Id:D}", json, "application/json");
        using var response = await _http!.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new HttpRequestException(
                $"OpenSearch index doc returned {(int)response.StatusCode}: {Truncate(body)}");
        }
    }

    private async Task EnsureIndexAsync(CancellationToken cancellationToken)
    {
        if (_indexEnsured)
        {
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
            if (!putResponse.IsSuccessStatusCode)
            {
                var body = await putResponse.Content.ReadAsStringAsync(cancellationToken);
                if (!body.Contains("resource_already_exists_exception", StringComparison.OrdinalIgnoreCase))
                {
                    throw new HttpRequestException(
                        $"OpenSearch create index returned {(int)putResponse.StatusCode}: {Truncate(body)}");
                }
            }

            _indexEnsured = true;
        }
        finally
        {
            _ensureLock.Release();
        }
    }

    private HttpRequestMessage CreateRequest(
        HttpMethod method,
        string path,
        string? body = null,
        string? contentType = null)
    {
        var request = new HttpRequestMessage(method, _baseUrl + path);
        if (_authorization is not null)
        {
            request.Headers.Authorization = _authorization;
        }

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

    private sealed record SearchDocument(Guid Id, Dictionary<string, object?> Body);
}

internal sealed class ToiletDocRow
{
    public Guid Id { get; set; }
    public string? Name { get; set; }
    public string? Address { get; set; }
    public string? ToiletType { get; set; }
    public string? Gender { get; set; }
    public bool? IsFree { get; set; }
    public bool? Wheelchair { get; set; }
    public bool? BabyChanging { get; set; }
    public bool? Bidet { get; set; }
    public bool? Shower { get; set; }
    public decimal? Rating { get; set; }
    public int ReviewCount { get; set; }
    public string? VerificationStatus { get; set; }
    public bool? IsOpen24h { get; set; }
    public string? OpeningHours { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
}
