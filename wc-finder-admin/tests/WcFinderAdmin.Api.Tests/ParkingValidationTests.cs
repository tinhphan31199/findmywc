using Microsoft.AspNetCore.Http;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class ParkingValidationTests
{
    [Fact]
    public void NormalizeCreate_applies_defaults_and_trims_fields()
    {
        var input = ParkingValidation.NormalizeCreate(new ParkingWriteRequest
        {
            Name = "  Bãi đỗ Chợ Bến Thành  ",
            Address = "  Lê Lợi, Quận 1  ",
            Latitude = 10.7725,
            Longitude = 106.698,
            Kind = " CAR ",
            Fee = true,
            Covered = false,
            Capacity = 120,
            Source = " ",
            SourceId = "  way/123  ",
            Status = " hidden ",
        });

        Assert.Equal("Bãi đỗ Chợ Bến Thành", input.Name);
        Assert.Equal("Lê Lợi, Quận 1", input.Address);
        Assert.Equal("car", input.Kind);
        Assert.True(input.Fee);
        Assert.False(input.Covered);
        Assert.Equal(120, input.Capacity);
        Assert.Equal(DomainRules.DefaultSource, input.Source);
        Assert.Equal("way/123", input.SourceId);
        Assert.Equal("HIDDEN", input.Status);
    }

    [Fact]
    public void NormalizeCreate_uses_mixed_kind_and_active_status_by_default()
    {
        var input = ParkingValidation.NormalizeCreate(new ParkingWriteRequest
        {
            Name = "Bãi đỗ trung tâm",
            Latitude = 10.7725,
            Longitude = 106.698,
        });

        Assert.Equal(DomainRules.DefaultParkingKind, input.Kind);
        Assert.Equal(DomainRules.DefaultStatus, input.Status);
        Assert.Null(input.Address);
        Assert.Null(input.Fee);
        Assert.Null(input.Covered);
        Assert.Null(input.Capacity);
        Assert.Null(input.SourceId);
    }

    [Fact]
    public void NormalizeCreate_rejects_missing_name_and_invalid_coordinates()
    {
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(new ParkingWriteRequest
        {
            Name = "   ",
            Latitude = 10.7725,
            Longitude = 106.698,
        }));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(new ParkingWriteRequest
        {
            Name = "Bãi đỗ",
            Latitude = 91,
            Longitude = 106.698,
        }));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(new ParkingWriteRequest
        {
            Name = "Bãi đỗ",
            Latitude = 10.7725,
            Longitude = -181,
        }));
    }

    [Fact]
    public void NormalizeCreate_rejects_invalid_enums_capacity_and_lengths()
    {
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Kind = "bus")));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Status = "DELETED")));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Capacity = 0)));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Capacity = 100001)));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Name = new string('a', DomainRules.MaxNameLength + 1))));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Address = new string('a', DomainRules.MaxAddressLength + 1))));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.Source = new string('s', DomainRules.MaxSourceLength + 1))));
        AssertUnprocessable(() => ParkingValidation.NormalizeCreate(
            ValidRequest(request => request.SourceId = new string('i', DomainRules.MaxSourceIdLength + 1))));
    }

    [Fact]
    public void NormalizeUpdate_preserves_existing_source_kind_and_status_when_blank()
    {
        var existing = new ExistingParkingState("OSM", "car", "HIDDEN");
        var input = ParkingValidation.NormalizeUpdate(new ParkingWriteRequest
        {
            Name = "  Tên mới  ",
            Latitude = 10.5,
            Longitude = 106.7,
            Address = "",
            Kind = " ",
            Source = " ",
            Status = "",
            SourceId = " ",
        }, existing);

        Assert.Equal("Tên mới", input.Name);
        Assert.Null(input.Address);
        Assert.Equal("OSM", input.Source);
        Assert.Equal("car", input.Kind);
        Assert.Equal("HIDDEN", input.Status);
        Assert.Null(input.SourceId);
    }

    [Fact]
    public void NormalizeUpdate_allows_explicit_fields_to_override_existing()
    {
        var existing = new ExistingParkingState("OSM", "car", "HIDDEN");
        var input = ParkingValidation.NormalizeUpdate(new ParkingWriteRequest
        {
            Name = "Bãi đỗ mới",
            Latitude = 10.5,
            Longitude = 106.7,
            Kind = " MOTORBIKE ",
            Source = " COMMUNITY ",
            Status = " active ",
            Fee = false,
            Covered = true,
            Capacity = 50,
        }, existing);

        Assert.Equal("motorbike", input.Kind);
        Assert.Equal("COMMUNITY", input.Source);
        Assert.Equal("ACTIVE", input.Status);
        Assert.False(input.Fee);
        Assert.True(input.Covered);
        Assert.Equal(50, input.Capacity);
    }

    private static ParkingWriteRequest ValidRequest(Action<ParkingWriteRequest>? configure = null)
    {
        var request = new ParkingWriteRequest
        {
            Name = "Bãi đỗ",
            Latitude = 10.7725,
            Longitude = 106.698,
        };
        configure?.Invoke(request);
        return request;
    }

    private static void AssertUnprocessable(Action action)
    {
        var error = Assert.Throws<ApiException>(action);
        Assert.Equal(StatusCodes.Status422UnprocessableEntity, error.StatusCode);
    }
}
