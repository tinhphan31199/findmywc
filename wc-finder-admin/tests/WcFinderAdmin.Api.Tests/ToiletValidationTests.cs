using Microsoft.AspNetCore.Http;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class ToiletValidationTests
{
    [Fact]
    public void NormalizeCreate_applies_defaults_trims_and_parses_opening_hours()
    {
        var input = ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Name = "  Bãi biển  ",
            Latitude = 10.5,
            Longitude = 106.7,
            ToiletType = " public ",
            Gender = "unisex",
            OpeningHours = "07:00-19:30",
            Source = " ",
            SourceId = "  ",
            Status = "",
            VerificationStatus = " ",
            Rating = 4.336m,
            CleanlinessScore = 4.444m,
        });

        Assert.Equal("Bãi biển", input.Name);
        Assert.Equal("PUBLIC", input.ToiletType);
        Assert.Equal("UNISEX", input.Gender);
        Assert.Equal(DomainRules.DefaultSource, input.Source);
        Assert.Null(input.SourceId);
        Assert.Equal(DomainRules.DefaultStatus, input.Status);
        Assert.Equal(DomainRules.DefaultVerificationStatus, input.VerificationStatus);
        Assert.Equal("07:00", input.OpeningTime);
        Assert.Equal("19:30", input.ClosingTime);
        Assert.Equal(4.34m, input.Rating);
        Assert.Equal(4.44m, input.CleanlinessScore);
        Assert.Equal(0, input.ReviewCount);
    }

    [Fact]
    public void NormalizeCreate_respects_explicit_times_and_24_7_hours()
    {
        var input = ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            OpeningHours = "24/7",
            OpeningTime = "06:00",
        });

        Assert.Equal("06:00", input.OpeningTime);
        Assert.Equal("23:59", input.ClosingTime);
    }

    [Fact]
    public void Normalize_carries_has_parking_tri_state()
    {
        var created = ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            HasParking = true,
        });
        Assert.True(created.HasParking);

        var updated = ToiletValidation.NormalizeUpdate(
            new ToiletWriteRequest
            {
                Latitude = 10.5,
                Longitude = 106.7,
                HasParking = false,
            },
            new ExistingToiletState("COMMUNITY", "ACTIVE", "UNVERIFIED"));
        Assert.False(updated.HasParking);

        var unknown = ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
        });
        Assert.Null(unknown.HasParking);
    }

    [Fact]
    public void NormalizeCreate_rejects_invalid_coordinates_and_enum_values()
    {
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 91,
            Longitude = 106.7,
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = -181,
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            ToiletType = "SPACESHIP",
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Gender = "ROBOT",
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Status = "DELETED",
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            VerificationStatus = "TRUSTED",
        }));
    }

    [Fact]
    public void NormalizeCreate_rejects_invalid_time_lenghts_and_numeric_ranges()
    {
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            OpeningTime = "25:00",
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Rating = 5.01m,
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            CleanlinessScore = -0.1m,
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            ReviewCount = -1,
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Name = new string('a', DomainRules.MaxNameLength + 1),
        }));
        AssertUnprocessable(() => ToiletValidation.NormalizeCreate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Source = new string('s', DomainRules.MaxSourceLength + 1),
        }));
    }

    [Fact]
    public void NormalizeUpdate_preserves_existing_source_status_and_verification_when_blank()
    {
        var existing = new ExistingToiletState("OSM", "HIDDEN", "ADMIN_VERIFIED");
        var input = ToiletValidation.NormalizeUpdate(new ToiletWriteRequest
        {
            Name = "  Tên mới  ",
            Latitude = 10.5,
            Longitude = 106.7,
            Address = "",
            Source = " ",
            Status = "",
            VerificationStatus = "",
            Rating = 4.555m,
        }, existing);

        Assert.Equal("OSM", input.Source);
        Assert.Equal("HIDDEN", input.Status);
        Assert.Equal("ADMIN_VERIFIED", input.VerificationStatus);
        Assert.Equal("Tên mới", input.Name);
        Assert.Null(input.Address);
        Assert.Equal(4.56m, input.Rating);
        Assert.Equal(0, input.ReviewCount);
    }

    [Fact]
    public void NormalizeUpdate_allows_explicit_identity_fields_to_override_existing()
    {
        var existing = new ExistingToiletState("OSM", "HIDDEN", "ADMIN_VERIFIED");
        var input = ToiletValidation.NormalizeUpdate(new ToiletWriteRequest
        {
            Latitude = 10.5,
            Longitude = 106.7,
            Source = " COMMUNITY ",
            Status = " active ",
            VerificationStatus = "community_verified",
        }, existing);

        Assert.Equal("COMMUNITY", input.Source);
        Assert.Equal("ACTIVE", input.Status);
        Assert.Equal("COMMUNITY_VERIFIED", input.VerificationStatus);
    }

    [Fact]
    public void ValidateStatusChange_requires_a_valid_field()
    {
        AssertUnprocessable(() => ToiletValidation.ValidateStatusChange(new ToiletStatusRequest()));
        AssertUnprocessable(() => ToiletValidation.ValidateStatusChange(new ToiletStatusRequest
        {
            Status = "DELETED",
        }));
        AssertUnprocessable(() => ToiletValidation.ValidateStatusChange(new ToiletStatusRequest
        {
            VerificationStatus = "TRUSTED",
        }));

        var result = ToiletValidation.ValidateStatusChange(new ToiletStatusRequest
        {
            Status = " hidden ",
            VerificationStatus = "community_verified",
        });

        Assert.Equal("HIDDEN", result.Status);
        Assert.Equal("COMMUNITY_VERIFIED", result.VerificationStatus);
    }

    [Fact]
    public void ValidatePhotoStatus_normalizes_and_rejects_unknown()
    {
        Assert.Equal("HIDDEN", ToiletValidation.ValidatePhotoStatus(" hidden "));
        AssertUnprocessable(() => ToiletValidation.ValidatePhotoStatus(null));
        AssertUnprocessable(() => ToiletValidation.ValidatePhotoStatus("ARCHIVED"));
    }

    [Fact]
    public void UserDisplay_resolves_stored_name_and_google_fallback()
    {
        Assert.Equal("Nguyễn An", UserDisplay.Resolve("abc", "Nguyễn An"));
        Assert.Equal("an@example.com", UserDisplay.Resolve("google:an@example.com", null));
        Assert.Null(UserDisplay.Resolve("123e4567-e89b-12d3-a456-426614174000", null));
        Assert.Null(UserDisplay.Resolve("google:  ", null));
    }

    private static void AssertUnprocessable(Action action)
    {
        var error = Assert.Throws<ApiException>(action);
        Assert.Equal(StatusCodes.Status422UnprocessableEntity, error.StatusCode);
    }
}
