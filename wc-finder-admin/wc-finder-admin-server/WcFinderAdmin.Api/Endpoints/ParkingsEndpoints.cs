using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class ParkingsEndpoints
{
    private const string SelectSql = """
        SELECT p.id AS Id,
               p.name AS Name,
               p.address AS Address,
               p.latitude AS Latitude,
               p.longitude AS Longitude,
               p.kind AS Kind,
               p.fee AS Fee,
               p.covered AS Covered,
               p.capacity AS Capacity,
               p.source AS Source,
               p.source_id AS SourceId,
               p.status AS Status,
               p.created_by AS CreatedBy,
               p.created_at AS CreatedAt,
               p.updated_at AS UpdatedAt
        FROM parkings p
        """;

    private const string InsertSql = """
        INSERT INTO parkings (
            id, name, address, latitude, longitude, kind, fee, covered, capacity,
            source, source_id, status, created_by, created_at, updated_at
        )
        VALUES (
            @Id, @Name, @Address, @Latitude, @Longitude, @Kind, @Fee, @Covered, @Capacity,
            @Source, @SourceId, @Status, @CreatedBy, @Now, @Now
        )
        """;

    private const string UpdateSql = """
        UPDATE parkings
        SET name = @Name,
            address = @Address,
            latitude = @Latitude,
            longitude = @Longitude,
            kind = @Kind,
            fee = @Fee,
            covered = @Covered,
            capacity = @Capacity,
            source = @Source,
            source_id = @SourceId,
            status = @Status,
            updated_at = @Now
        WHERE id = @Id
        """;

    public static void MapParkingsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/admin/parkings");

        group.MapGet("", List).RequireAuthorization(Permissions.ParkingsRead);
        group.MapGet("/{id:guid}", GetDetail).RequireAuthorization(Permissions.ParkingsRead);
        group.MapPost("", Create).RequireAuthorization(Permissions.ParkingsWrite);
        group.MapPut("/{id:guid}", Update).RequireAuthorization(Permissions.ParkingsWrite);
        group.MapDelete("/{id:guid}", Delete).RequireAuthorization(Permissions.ParkingsDelete);
    }

    private static async Task<IResult> List(
        string? q,
        string? status,
        string? kind,
        int? page,
        int? pageSize,
        Database database,
        CancellationToken ct)
    {
        var query = EndpointHelpers.Optional(q);
        var statusValue = ValidateOptionalEnum(
            status,
            "Trạng thái bãi đỗ xe",
            DomainRules.IsValidParkingStatus);
        var kindValue = ValidateOptionalKind(kind);
        var (normalizedPage, normalizedPageSize, offset) = EndpointHelpers.NormalizePaging(page, pageSize);

        var clauses = new List<string>();
        var parameters = new DynamicParameters();
        if (query is not null)
        {
            clauses.Add("(p.name ILIKE '%' || @Q || '%' OR p.address ILIKE '%' || @Q || '%' OR p.source_id ILIKE '%' || @Q || '%')");
            parameters.Add("Q", query);
        }
        if (statusValue is not null)
        {
            clauses.Add("p.status = @Status");
            parameters.Add("Status", statusValue);
        }
        if (kindValue is not null)
        {
            clauses.Add("lower(p.kind) = @Kind");
            parameters.Add("Kind", kindValue);
        }
        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);

        await using var connection = await database.OpenAsync(ct);
        var total = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
            "SELECT count(*) FROM parkings p" + whereSql,
            parameters,
            cancellationToken: ct));

        parameters.Add("Limit", normalizedPageSize);
        parameters.Add("Offset", offset);
        var items = await connection.QueryAsync<ParkingDto>(new CommandDefinition(
            SelectSql
                + whereSql
                + " ORDER BY p.updated_at DESC, p.created_at DESC, p.id ASC LIMIT @Limit OFFSET @Offset",
            parameters,
            cancellationToken: ct));

        return Results.Ok(new PagedResult<ParkingDto>(
            items.ToList(),
            total,
            normalizedPage,
            normalizedPageSize));
    }

    private static async Task<IResult> GetDetail(Guid id, Database database, CancellationToken ct)
    {
        await using var connection = await database.OpenAsync(ct);
        var parking = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy bãi đỗ xe.");
        return Results.Ok(parking);
    }

    private static async Task<IResult> Create(
        HttpContext http,
        ParkingWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = ParkingValidation.NormalizeCreate(request);
        var id = Guid.NewGuid();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);
        var createdBy = $"admin:{actor.Id}";

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        await connection.ExecuteAsync(new CommandDefinition(
            InsertSql,
            InsertParameters(input, id, now, createdBy),
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "parking.create",
            "parking",
            id.ToString(),
            $"Tạo bãi đỗ xe {Describe(input.Name, id)}",
            new
            {
                id,
                name = input.Name,
                latitude = input.Latitude,
                longitude = input.Longitude,
                kind = input.Kind,
                status = input.Status,
                source = input.Source,
                sourceId = input.SourceId,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy bãi đỗ xe.");
        return Results.Created($"/api/admin/parkings/{id}", detail);
    }

    private static async Task<IResult> Update(
        HttpContext http,
        Guid id,
        ParkingWriteRequest request,
        Database database,
        AuditService audit,
        TimeProvider timeProvider,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var now = DateTime.SpecifyKind(timeProvider.GetUtcNow().UtcDateTime, DateTimeKind.Unspecified);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ParkingGuardRow>(new CommandDefinition(
            """
            SELECT name AS Name,
                   source AS Source,
                   kind AS Kind,
                   status AS Status
            FROM parkings
            WHERE id = @Id
            FOR UPDATE
            """,
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy bãi đỗ xe.");

        var state = new ExistingParkingState(
            existing.Source ?? DomainRules.DefaultSource,
            DomainRules.NormalizeParkingKind(existing.Kind) ?? DomainRules.DefaultParkingKind,
            existing.Status ?? DomainRules.DefaultStatus);
        var input = ParkingValidation.NormalizeUpdate(request, state);
        await connection.ExecuteAsync(new CommandDefinition(
            UpdateSql,
            UpdateParameters(input, id, now),
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "parking.update",
            "parking",
            id.ToString(),
            $"Cập nhật bãi đỗ xe {Describe(input.Name, id)}",
            new
            {
                before = new
                {
                    name = existing.Name,
                    source = existing.Source,
                    kind = existing.Kind,
                    status = existing.Status,
                },
                after = new
                {
                    name = input.Name,
                    latitude = input.Latitude,
                    longitude = input.Longitude,
                    kind = input.Kind,
                    fee = input.Fee,
                    covered = input.Covered,
                    capacity = input.Capacity,
                    source = input.Source,
                    sourceId = input.SourceId,
                    status = input.Status,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        var detail = await LoadDetailAsync(connection, id, ct)
            ?? throw ApiException.NotFound("Không tìm thấy bãi đỗ xe.");
        return Results.Ok(detail);
    }

    private static async Task<IResult> Delete(
        HttpContext http,
        Guid id,
        Database database,
        AuditService audit,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ParkingGuardRow>(new CommandDefinition(
            "SELECT name AS Name FROM parkings WHERE id = @Id FOR UPDATE",
            new { Id = id },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy bãi đỗ xe.");

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM parkings WHERE id = @Id",
            new { Id = id },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "parking.delete",
            "parking",
            id.ToString(),
            $"Xoá bãi đỗ xe {Describe(existing.Name, id)}",
            new { id, name = existing.Name },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }

    private static async Task<ParkingDto?> LoadDetailAsync(
        NpgsqlConnection connection,
        Guid id,
        CancellationToken ct)
    {
        return await connection.QuerySingleOrDefaultAsync<ParkingDto>(new CommandDefinition(
            SelectSql + " WHERE p.id = @Id",
            new { Id = id },
            cancellationToken: ct));
    }

    private static string? ValidateOptionalEnum(string? raw, string label, Func<string?, bool> validator)
    {
        var value = DomainRules.NormalizeEnum(raw);
        if (value is null)
        {
            return null;
        }
        if (!validator(value))
        {
            throw ApiException.Unprocessable($"{label} không hợp lệ.");
        }
        return value;
    }

    private static string? ValidateOptionalKind(string? raw)
    {
        var value = DomainRules.NormalizeParkingKind(raw);
        if (value is null)
        {
            return null;
        }
        if (!DomainRules.IsValidParkingKind(value))
        {
            throw ApiException.Unprocessable("Loại bãi đỗ xe không hợp lệ.");
        }
        return value;
    }

    private static DynamicParameters CoreParameters(NormalizedParkingInput input)
    {
        var parameters = new DynamicParameters();
        parameters.Add("Name", input.Name);
        parameters.Add("Address", input.Address);
        parameters.Add("Latitude", input.Latitude);
        parameters.Add("Longitude", input.Longitude);
        parameters.Add("Kind", input.Kind);
        parameters.Add("Fee", input.Fee);
        parameters.Add("Covered", input.Covered);
        parameters.Add("Capacity", input.Capacity);
        parameters.Add("Source", input.Source);
        parameters.Add("SourceId", input.SourceId);
        parameters.Add("Status", input.Status);
        return parameters;
    }

    private static DynamicParameters InsertParameters(
        NormalizedParkingInput input,
        Guid id,
        DateTime now,
        string createdBy)
    {
        var parameters = CoreParameters(input);
        parameters.Add("Id", id);
        parameters.Add("Now", now);
        parameters.Add("CreatedBy", createdBy);
        return parameters;
    }

    private static DynamicParameters UpdateParameters(NormalizedParkingInput input, Guid id, DateTime now)
    {
        var parameters = CoreParameters(input);
        parameters.Add("Id", id);
        parameters.Add("Now", now);
        return parameters;
    }

    private static string Describe(string? name, Guid id) =>
        string.IsNullOrWhiteSpace(name) ? id.ToString() : $"{name} ({id})";

    private sealed class ParkingGuardRow
    {
        public string? Name { get; set; }
        public string? Source { get; set; }
        public string? Kind { get; set; }
        public string? Status { get; set; }
    }
}
