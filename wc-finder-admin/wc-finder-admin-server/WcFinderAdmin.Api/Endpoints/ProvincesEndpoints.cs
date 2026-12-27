using System.Globalization;
using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Domain;
using WcFinderAdmin.Api.Services;

namespace WcFinderAdmin.Api.Endpoints;

public static class ProvincesEndpoints
{
    private const string ProvinceSelectSql = """
        SELECT p.code AS Code,
               p.name AS Name,
               p.codename AS Codename,
               p.division_type AS DivisionType,
               p.phone_code AS PhoneCode,
               p.latitude AS Latitude,
               p.longitude AS Longitude,
               (SELECT count(*) FROM wards w WHERE w.province_code = p.code)::int AS WardCount
        FROM provinces p
        """;

    private const string WardSelectSql = """
        SELECT w.code AS Code,
               w.name AS Name,
               w.codename AS Codename,
               w.division_type AS DivisionType,
               w.province_code AS ProvinceCode,
               w.latitude AS Latitude,
               w.longitude AS Longitude
        FROM wards w
        """;

    public static void MapProvincesEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/provinces", ListProvinces)
            .RequireAuthorization(Permissions.ProvincesRead);
        app.MapPost("/api/admin/provinces", CreateProvince)
            .RequireAuthorization(Permissions.ProvincesWrite);
        app.MapPut("/api/admin/provinces/{code:int}", UpdateProvince)
            .RequireAuthorization(Permissions.ProvincesWrite);
        app.MapDelete("/api/admin/provinces/{code:int}", DeleteProvince)
            .RequireAuthorization(Permissions.ProvincesWrite);
        app.MapGet("/api/admin/provinces/{code:int}/wards", ListWards)
            .RequireAuthorization(Permissions.ProvincesRead);
        app.MapPost("/api/admin/provinces/{code:int}/wards", CreateWard)
            .RequireAuthorization(Permissions.ProvincesWrite);
        app.MapPut("/api/admin/wards/{code:int}", UpdateWard)
            .RequireAuthorization(Permissions.ProvincesWrite);
        app.MapDelete("/api/admin/wards/{code:int}", DeleteWard)
            .RequireAuthorization(Permissions.ProvincesWrite);
    }

    private static async Task<IResult> ListProvinces(
        string? q,
        Database database,
        CancellationToken ct)
    {
        var parameters = new DynamicParameters();
        var clauses = new List<string>();
        if (EndpointHelpers.Optional(q) is { } query)
        {
            clauses.Add("(p.name ILIKE '%' || @Q || '%' OR p.codename ILIKE '%' || @Q || '%')");
            parameters.Add("Q", query);
        }
        var whereSql = clauses.Count == 0 ? string.Empty : " WHERE " + string.Join(" AND ", clauses);

        await using var connection = await database.OpenAsync(ct);
        var items = (await connection.QueryAsync<ProvinceDto>(new CommandDefinition(
            ProvinceSelectSql + whereSql + " ORDER BY p.name ASC, p.code ASC",
            parameters,
            cancellationToken: ct))).ToList();
        return Results.Ok(items);
    }

    private static async Task<IResult> CreateProvince(
        HttpContext http,
        ProvinceCreateRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = NormalizeCreate(request);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var inserted = await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO provinces (code, name, codename, division_type, phone_code, latitude, longitude)
            VALUES (@Code, @Name, @Codename, @DivisionType,
                    CAST(@PhoneCode AS integer), CAST(@Latitude AS double precision), CAST(@Longitude AS double precision))
            ON CONFLICT (code) DO NOTHING
            """,
            new
            {
                input.Code,
                input.Name,
                input.Codename,
                input.DivisionType,
                input.PhoneCode,
                input.Latitude,
                input.Longitude,
            },
            transaction,
            cancellationToken: ct));
        if (inserted == 0)
        {
            throw ApiException.Conflict("Mã tỉnh/thành đã tồn tại.");
        }

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "province.create",
            "province",
            input.Code.ToString(CultureInfo.InvariantCulture),
            $"Tạo tỉnh/thành {input.Name} ({input.Code})",
            new
            {
                code = input.Code,
                name = input.Name,
                codename = input.Codename,
                divisionType = input.DivisionType,
                phoneCode = input.PhoneCode,
                latitude = input.Latitude,
                longitude = input.Longitude,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        var created = new ProvinceDto
        {
            Code = input.Code,
            Name = input.Name,
            Codename = input.Codename,
            DivisionType = input.DivisionType,
            PhoneCode = input.PhoneCode,
            Latitude = input.Latitude,
            Longitude = input.Longitude,
            WardCount = 0,
        };
        return Results.Created($"/api/admin/provinces/{input.Code}", created);
    }

    private static async Task<IResult> UpdateProvince(
        HttpContext http,
        int code,
        ProvinceUpdateRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = NormalizeUpdate(request);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ProvinceRow>(new CommandDefinition(
            """
            SELECT code AS Code,
                   name AS Name,
                   codename AS Codename,
                   division_type AS DivisionType,
                   phone_code AS PhoneCode,
                   latitude AS Latitude,
                   longitude AS Longitude
            FROM provinces
            WHERE code = @Code
            FOR UPDATE
            """,
            new { Code = code },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy tỉnh/thành.");

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE provinces
            SET name = @Name,
                codename = @Codename,
                division_type = @DivisionType,
                phone_code = CAST(@PhoneCode AS integer),
                latitude = CAST(@Latitude AS double precision),
                longitude = CAST(@Longitude AS double precision)
            WHERE code = @Code
            """,
            new
            {
                Code = code,
                input.Name,
                input.Codename,
                input.DivisionType,
                input.PhoneCode,
                input.Latitude,
                input.Longitude,
            },
            transaction,
            cancellationToken: ct));

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "province.update",
            "province",
            code.ToString(CultureInfo.InvariantCulture),
            $"Cập nhật tỉnh/thành {input.Name} ({code})",
            new
            {
                code,
                before = new
                {
                    name = existing.Name,
                    codename = existing.Codename,
                    divisionType = existing.DivisionType,
                    phoneCode = existing.PhoneCode,
                    latitude = existing.Latitude,
                    longitude = existing.Longitude,
                },
                after = new
                {
                    name = input.Name,
                    codename = input.Codename,
                    divisionType = input.DivisionType,
                    phoneCode = input.PhoneCode,
                    latitude = input.Latitude,
                    longitude = input.Longitude,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        var updated = await LoadProvinceAsync(connection, code, ct)
            ?? throw ApiException.NotFound("Không tìm thấy tỉnh/thành.");
        return Results.Ok(updated);
    }

    private static async Task<IResult> DeleteProvince(
        HttpContext http,
        int code,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<ProvinceRow>(new CommandDefinition(
            "SELECT code AS Code, name AS Name FROM provinces WHERE code = @Code FOR UPDATE",
            new { Code = code },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy tỉnh/thành.");

        var wardCount = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
            "SELECT count(*)::int FROM wards WHERE province_code = @Code",
            new { Code = code },
            transaction,
            cancellationToken: ct));
        if (wardCount > 0)
        {
            throw ApiException.Conflict($"Không thể xoá tỉnh/thành {existing.Name}: còn {wardCount} phường/xã.");
        }

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM provinces WHERE code = @Code",
            new { Code = code },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "province.delete",
            "province",
            code.ToString(CultureInfo.InvariantCulture),
            $"Xoá tỉnh/thành {existing.Name} ({code})",
            new { code, name = existing.Name, wardCount },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        return Results.NoContent();
    }

    private static async Task<IResult> ListWards(
        int code,
        string? q,
        Database database,
        CancellationToken ct)
    {
        var parameters = new DynamicParameters();
        parameters.Add("ProvinceCode", code);
        var clauses = new List<string> { "w.province_code = @ProvinceCode" };
        if (EndpointHelpers.Optional(q) is { } query)
        {
            clauses.Add("(w.name ILIKE '%' || @Q || '%' OR w.codename ILIKE '%' || @Q || '%')");
            parameters.Add("Q", query);
        }

        await using var connection = await database.OpenAsync(ct);
        var provinceExists = await connection.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS(SELECT 1 FROM provinces WHERE code = @Code)",
            new { Code = code },
            cancellationToken: ct));
        if (!provinceExists)
        {
            throw ApiException.NotFound("Không tìm thấy tỉnh/thành.");
        }

        var items = (await connection.QueryAsync<WardDto>(new CommandDefinition(
            WardSelectSql + " WHERE " + string.Join(" AND ", clauses) + " ORDER BY w.name ASC, w.code ASC",
            parameters,
            cancellationToken: ct))).ToList();
        return Results.Ok(items);
    }

    private static async Task<IResult> CreateWard(
        HttpContext http,
        int code,
        WardCreateRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = NormalizeCreate(request);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var province = await connection.QuerySingleOrDefaultAsync<ProvinceRow>(new CommandDefinition(
            "SELECT code AS Code, name AS Name FROM provinces WHERE code = @Code FOR UPDATE",
            new { Code = code },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy tỉnh/thành.");

        var inserted = await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO wards (code, name, codename, division_type, province_code, latitude, longitude)
            VALUES (@Code, @Name, @Codename, @DivisionType, @ProvinceCode,
                    CAST(@Latitude AS double precision), CAST(@Longitude AS double precision))
            ON CONFLICT (code) DO NOTHING
            """,
            new
            {
                input.Code,
                input.Name,
                input.Codename,
                input.DivisionType,
                ProvinceCode = code,
                input.Latitude,
                input.Longitude,
            },
            transaction,
            cancellationToken: ct));
        if (inserted == 0)
        {
            throw ApiException.Conflict("Mã phường/xã đã tồn tại.");
        }

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "ward.create",
            "ward",
            input.Code.ToString(CultureInfo.InvariantCulture),
            $"Tạo phường/xã {input.Name} thuộc {province.Name} ({code})",
            new
            {
                code = input.Code,
                name = input.Name,
                codename = input.Codename,
                divisionType = input.DivisionType,
                provinceCode = code,
                latitude = input.Latitude,
                longitude = input.Longitude,
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        var created = new WardDto
        {
            Code = input.Code,
            Name = input.Name,
            Codename = input.Codename,
            DivisionType = input.DivisionType,
            ProvinceCode = code,
            Latitude = input.Latitude,
            Longitude = input.Longitude,
        };
        return Results.Created($"/api/admin/provinces/{code}/wards", created);
    }

    private static async Task<IResult> UpdateWard(
        HttpContext http,
        int code,
        WardUpdateRequest request,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();
        var input = NormalizeUpdate(request);

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<WardRow>(new CommandDefinition(
            """
            SELECT code AS Code,
                   name AS Name,
                   codename AS Codename,
                   division_type AS DivisionType,
                   province_code AS ProvinceCode,
                   latitude AS Latitude,
                   longitude AS Longitude
            FROM wards
            WHERE code = @Code
            FOR UPDATE
            """,
            new { Code = code },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy phường/xã.");

        await connection.ExecuteAsync(new CommandDefinition(
            """
            UPDATE wards
            SET name = @Name,
                codename = @Codename,
                division_type = @DivisionType,
                latitude = CAST(@Latitude AS double precision),
                longitude = CAST(@Longitude AS double precision)
            WHERE code = @Code
            """,
            new
            {
                Code = code,
                input.Name,
                input.Codename,
                input.DivisionType,
                input.Latitude,
                input.Longitude,
            },
            transaction,
            cancellationToken: ct));

        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "ward.update",
            "ward",
            code.ToString(CultureInfo.InvariantCulture),
            $"Cập nhật phường/xã {input.Name} ({code})",
            new
            {
                code,
                provinceCode = existing.ProvinceCode,
                before = new
                {
                    name = existing.Name,
                    codename = existing.Codename,
                    divisionType = existing.DivisionType,
                    latitude = existing.Latitude,
                    longitude = existing.Longitude,
                },
                after = new
                {
                    name = input.Name,
                    codename = input.Codename,
                    divisionType = input.DivisionType,
                    latitude = input.Latitude,
                    longitude = input.Longitude,
                },
            },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        return Results.Ok(new WardDto
        {
            Code = code,
            Name = input.Name,
            Codename = input.Codename,
            DivisionType = input.DivisionType,
            ProvinceCode = existing.ProvinceCode,
            Latitude = input.Latitude,
            Longitude = input.Longitude,
        });
    }

    private static async Task<IResult> DeleteWard(
        HttpContext http,
        int code,
        Database database,
        AuditService audit,
        SideEffects sideEffects,
        CancellationToken ct)
    {
        var actor = http.RequireAdmin();

        await using var connection = await database.OpenAsync(ct);
        await using var transaction = await connection.BeginTransactionAsync(ct);
        var existing = await connection.QuerySingleOrDefaultAsync<WardRow>(new CommandDefinition(
            "SELECT code AS Code, name AS Name, province_code AS ProvinceCode FROM wards WHERE code = @Code FOR UPDATE",
            new { Code = code },
            transaction,
            cancellationToken: ct))
            ?? throw ApiException.NotFound("Không tìm thấy phường/xã.");

        await connection.ExecuteAsync(new CommandDefinition(
            "DELETE FROM wards WHERE code = @Code",
            new { Code = code },
            transaction,
            cancellationToken: ct));
        await audit.WriteAsync(
            connection,
            transaction,
            AuditActor.From(actor),
            "ward.delete",
            "ward",
            code.ToString(CultureInfo.InvariantCulture),
            $"Xoá phường/xã {existing.Name} ({code})",
            new { code, name = existing.Name, provinceCode = existing.ProvinceCode },
            http.ClientIp(),
            http.UserAgent(),
            ct);
        await transaction.CommitAsync(ct);

        sideEffects.ProvincesChanged();
        return Results.NoContent();
    }

    private static async Task<ProvinceDto?> LoadProvinceAsync(
        NpgsqlConnection connection,
        int code,
        CancellationToken ct)
    {
        return await connection.QuerySingleOrDefaultAsync<ProvinceDto>(new CommandDefinition(
            ProvinceSelectSql + " WHERE p.code = @Code",
            new { Code = code },
            cancellationToken: ct));
    }

    private static ProvinceInput NormalizeCreate(ProvinceCreateRequest request)
    {
        var code = RequireCode(request.Code, "Mã tỉnh/thành");
        var (name, codename, divisionType, phoneCode, latitude, longitude) = NormalizeProvinceFields(
            request.Name,
            request.Codename,
            request.DivisionType,
            request.PhoneCode,
            request.Latitude,
            request.Longitude);
        return new ProvinceInput(code, name, codename, divisionType, phoneCode, latitude, longitude);
    }

    private static ProvinceUpdateInput NormalizeUpdate(ProvinceUpdateRequest request)
    {
        var (name, codename, divisionType, phoneCode, latitude, longitude) = NormalizeProvinceFields(
            request.Name,
            request.Codename,
            request.DivisionType,
            request.PhoneCode,
            request.Latitude,
            request.Longitude);
        return new ProvinceUpdateInput(name, codename, divisionType, phoneCode, latitude, longitude);
    }

    private static (string Name, string? Codename, string? DivisionType, int? PhoneCode, double? Latitude, double? Longitude)
        NormalizeProvinceFields(
            string? name,
            string? codename,
            string? divisionType,
            int? phoneCode,
            double? latitude,
            double? longitude)
    {
        var normalizedName = EndpointHelpers.RequireText(name, "Tên tỉnh/thành", 255);
        var normalizedCodename = OptionalLimited(codename, "Codename", 255);
        var normalizedDivision = OptionalLimited(divisionType, "Loại đơn vị hành chính", 100);
        if (phoneCode is < 0)
        {
            throw ApiException.Unprocessable("Mã điện thoại không hợp lệ.");
        }
        ValidateCoordinates(latitude, longitude);
        return (normalizedName, normalizedCodename, normalizedDivision, phoneCode, latitude, longitude);
    }

    private static WardInput NormalizeCreate(WardCreateRequest request)
    {
        var code = RequireCode(request.Code, "Mã phường/xã");
        var (name, codename, divisionType, latitude, longitude) = NormalizeWardFields(
            request.Name,
            request.Codename,
            request.DivisionType,
            request.Latitude,
            request.Longitude);
        return new WardInput(code, name, codename, divisionType, latitude, longitude);
    }

    private static WardUpdateInput NormalizeUpdate(WardUpdateRequest request)
    {
        var (name, codename, divisionType, latitude, longitude) = NormalizeWardFields(
            request.Name,
            request.Codename,
            request.DivisionType,
            request.Latitude,
            request.Longitude);
        return new WardUpdateInput(name, codename, divisionType, latitude, longitude);
    }

    private static (string Name, string? Codename, string? DivisionType, double? Latitude, double? Longitude)
        NormalizeWardFields(
            string? name,
            string? codename,
            string? divisionType,
            double? latitude,
            double? longitude)
    {
        var normalizedName = EndpointHelpers.RequireText(name, "Tên phường/xã", 255);
        var normalizedCodename = OptionalLimited(codename, "Codename", 255);
        var normalizedDivision = OptionalLimited(divisionType, "Loại đơn vị hành chính", 100);
        ValidateCoordinates(latitude, longitude);
        return (normalizedName, normalizedCodename, normalizedDivision, latitude, longitude);
    }

    private static int RequireCode(int? code, string label)
    {
        if (code is null)
        {
            throw ApiException.Unprocessable($"{label} không được để trống.");
        }
        if (code.Value <= 0)
        {
            throw ApiException.Unprocessable($"{label} phải là số nguyên dương.");
        }
        return code.Value;
    }

    private static string? OptionalLimited(string? value, string label, int maxLength)
    {
        var trimmed = EndpointHelpers.Optional(value);
        if (trimmed is not null && trimmed.Length > maxLength)
        {
            throw ApiException.Unprocessable($"{label} tối đa {maxLength} ký tự.");
        }
        return trimmed;
    }

    private static void ValidateCoordinates(double? latitude, double? longitude)
    {
        if (latitude.HasValue && !DomainRules.IsValidLatitude(latitude.Value))
        {
            throw ApiException.Unprocessable("Vĩ độ phải trong khoảng -90 đến 90.");
        }
        if (longitude.HasValue && !DomainRules.IsValidLongitude(longitude.Value))
        {
            throw ApiException.Unprocessable("Kinh độ phải trong khoảng -180 đến 180.");
        }
    }

    private sealed record ProvinceInput(
        int Code,
        string Name,
        string? Codename,
        string? DivisionType,
        int? PhoneCode,
        double? Latitude,
        double? Longitude);

    private sealed record ProvinceUpdateInput(
        string Name,
        string? Codename,
        string? DivisionType,
        int? PhoneCode,
        double? Latitude,
        double? Longitude);

    private sealed record WardInput(
        int Code,
        string Name,
        string? Codename,
        string? DivisionType,
        double? Latitude,
        double? Longitude);

    private sealed record WardUpdateInput(
        string Name,
        string? Codename,
        string? DivisionType,
        double? Latitude,
        double? Longitude);

    private sealed class ProvinceRow
    {
        public int Code { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Codename { get; set; }
        public string? DivisionType { get; set; }
        public int? PhoneCode { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
    }

    private sealed class WardRow
    {
        public int Code { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Codename { get; set; }
        public string? DivisionType { get; set; }
        public int ProvinceCode { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
    }
}
