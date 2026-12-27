using WcFinderAdmin.Api.Domain;

namespace WcFinderAdmin.Api.Tests;

public class DomainRulesTests
{
    [Theory]
    [InlineData(null, null, null)]
    [InlineData("", null, null)]
    [InlineData("24/7", "00:00", "23:59")]
    [InlineData("24h", "00:00", "23:59")]
    [InlineData("24 hours", "00:00", "23:59")]
    [InlineData("open", "00:00", "23:59")]
    [InlineData("closed", null, null)]
    [InlineData("off", null, null)]
    [InlineData("Mo-Fr 07:00-19:30", "07:00", "19:30")]
    [InlineData("7:05 - 8:30", "07:05", "08:30")]
    [InlineData("Mo-Fr 08:00-12:00; Sa 09:00-10:00", null, null)]
    [InlineData("25:00-26:00", null, null)]
    [InlineData("not a time", null, null)]
    public void ParseOpeningHours_matches_fastapi_behavior(string? input, string? expectedOpen, string? expectedClose)
    {
        var (open, close) = DomainRules.ParseOpeningHours(input);

        Assert.Equal(expectedOpen, open);
        Assert.Equal(expectedClose, close);
    }

    [Fact]
    public void ResolveOpeningTimes_fills_missing_times_and_keeps_explicit_values()
    {
        Assert.Equal(("07:00", "19:30"), DomainRules.ResolveOpeningTimes("Mo-Fr 07:00-19:30", null, null));
        Assert.Equal(("06:00", "19:30"), DomainRules.ResolveOpeningTimes("Mo-Fr 07:00-19:30", "06:00", null));
        Assert.Equal(("06:00", "18:00"), DomainRules.ResolveOpeningTimes("Mo-Fr 07:00-19:30", "06:00", "18:00"));
        Assert.Equal((null, null), DomainRules.ResolveOpeningTimes(null, null, null));
    }

    [Fact]
    public void ApplyRatingAggregate_rounds_and_promotes_unverified_toilet()
    {
        var result = DomainRules.ApplyRatingAggregate(4.333m, 3, 4.666m, 3, "UNVERIFIED");

        Assert.Equal(4.33m, result.Rating);
        Assert.Equal(4.67m, result.CleanlinessScore);
        Assert.Equal(3, result.ReviewCount);
        Assert.Equal("COMMUNITY_VERIFIED", result.VerificationStatus);
        Assert.True(result.PromotedToCommunityVerified);
    }

    [Fact]
    public void ApplyRatingAggregate_requires_three_distinct_users_and_average_at_least_three()
    {
        var tooFewUsers = DomainRules.ApplyRatingAggregate(4.5m, 2, 4.5m, 2, "UNVERIFIED");
        Assert.Equal("UNVERIFIED", tooFewUsers.VerificationStatus);
        Assert.False(tooFewUsers.PromotedToCommunityVerified);

        var lowRating = DomainRules.ApplyRatingAggregate(2.5m, 4, 2.5m, 4, "UNVERIFIED");
        Assert.Equal("UNVERIFIED", lowRating.VerificationStatus);
        Assert.False(lowRating.PromotedToCommunityVerified);

        var existingVerified = DomainRules.ApplyRatingAggregate(4.8m, 5, 4.9m, 5, "ADMIN_VERIFIED");
        Assert.Equal("ADMIN_VERIFIED", existingVerified.VerificationStatus);
        Assert.False(existingVerified.PromotedToCommunityVerified);

        var alreadyCommunity = DomainRules.ApplyRatingAggregate(3.0m, 3, 3.0m, 3, "COMMUNITY_VERIFIED");
        Assert.Equal("COMMUNITY_VERIFIED", alreadyCommunity.VerificationStatus);
        Assert.False(alreadyCommunity.PromotedToCommunityVerified);
    }

    [Fact]
    public void ApplyRatingAggregate_handles_no_reviews()
    {
        var result = DomainRules.ApplyRatingAggregate(null, 0, null, 0, "UNVERIFIED");

        Assert.Null(result.Rating);
        Assert.Null(result.CleanlinessScore);
        Assert.Equal(0, result.ReviewCount);
        Assert.Equal("UNVERIFIED", result.VerificationStatus);
        Assert.False(result.PromotedToCommunityVerified);
    }

    [Fact]
    public void Enum_sets_match_specification()
    {
        Assert.Equal(
            [
                "PUBLIC", "MALL", "RESTAURANT", "CAFE", "CONVENIENCE_STORE",
                "GAS_STATION", "TRANSPORT", "PARK", "HOSPITAL", "OTHER",
            ],
            DomainRules.ToiletTypes);
        Assert.Equal(["MALE", "FEMALE", "UNISEX"], DomainRules.Genders);
        Assert.Equal(["ACTIVE", "HIDDEN"], DomainRules.ToiletStatuses);
        Assert.Equal(
            ["UNVERIFIED", "COMMUNITY_VERIFIED", "ADMIN_VERIFIED", "REPORTED", "CLOSED"],
            DomainRules.VerificationStatuses);
        Assert.Equal(["ACTIVE", "HIDDEN", "DELETED"], DomainRules.PhotoStatuses);
        Assert.Equal(
            [
                "CLOSED", "WRONG_LOCATION", "WRONG_INFORMATION", "NO_TOILET",
                "DIRTY", "NOT_ACCESSIBLE", "DUPLICATE", "OTHER",
            ],
            DomainRules.ReportTypes);
        Assert.Equal(["OPEN", "RESOLVED", "DISMISSED"], DomainRules.ReportStatuses);
    }

    [Theory]
    [InlineData("PUBLIC", true)]
    [InlineData("mall", true)]
    [InlineData("  OTHER  ", true)]
    [InlineData("INVALID", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsValidToiletType_accepts_case_insensitive_values(string? value, bool expected)
    {
        Assert.Equal(expected, DomainRules.IsValidToiletType(value));
    }

    [Theory]
    [InlineData("MALE", true)]
    [InlineData("unisex", true)]
    [InlineData("OTHER", false)]
    [InlineData(null, false)]
    public void IsValidGender_validates_enum(string? value, bool expected)
    {
        Assert.Equal(expected, DomainRules.IsValidGender(value));
    }

    [Fact]
    public void Status_and_report_validators_reject_unknown_values()
    {
        Assert.True(DomainRules.IsValidToiletStatus("active"));
        Assert.False(DomainRules.IsValidToiletStatus("DELETED"));
        Assert.True(DomainRules.IsValidVerificationStatus("community_verified"));
        Assert.False(DomainRules.IsValidVerificationStatus("ADMIN"));
        Assert.True(DomainRules.IsValidPhotoStatus("DELETED"));
        Assert.False(DomainRules.IsValidPhotoStatus("REMOVED"));
        Assert.True(DomainRules.IsValidReportType("wrong_location"));
        Assert.False(DomainRules.IsValidReportType("SPAM"));
        Assert.True(DomainRules.IsValidReportStatus("DISMISSED"));
        Assert.False(DomainRules.IsValidReportStatus("CLOSED"));
    }

    [Fact]
    public void NormalizeEnum_trims_and_uppercases()
    {
        Assert.Equal("MALL", DomainRules.NormalizeEnum("  mall "));
        Assert.Null(DomainRules.NormalizeEnum("   "));
        Assert.Null(DomainRules.NormalizeEnum(null));
    }

    [Theory]
    [InlineData("00:00", true)]
    [InlineData("09:05", true)]
    [InlineData("23:59", true)]
    [InlineData("24:00", false)]
    [InlineData("9:00", false)]
    [InlineData("09:60", false)]
    [InlineData("09:00:00", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsValidTime_requires_HH_MM(string? value, bool expected)
    {
        Assert.Equal(expected, DomainRules.IsValidTime(value));
    }

    [Fact]
    public void Coordinate_and_range_validators_enforce_bounds()
    {
        Assert.True(DomainRules.IsValidLatitude(-90));
        Assert.True(DomainRules.IsValidLatitude(90));
        Assert.False(DomainRules.IsValidLatitude(90.0001));
        Assert.False(DomainRules.IsValidLatitude(double.NaN));
        Assert.False(DomainRules.IsValidLatitude(double.PositiveInfinity));
        Assert.True(DomainRules.IsValidLongitude(-180));
        Assert.True(DomainRules.IsValidLongitude(180));
        Assert.False(DomainRules.IsValidLongitude(-180.1));
        Assert.False(DomainRules.IsValidLongitude(double.NegativeInfinity));

        Assert.True(DomainRules.IsValidRating(0m));
        Assert.True(DomainRules.IsValidRating(5m));
        Assert.False(DomainRules.IsValidRating(5.01m));
        Assert.False(DomainRules.IsValidRating(-0.1m));
        Assert.True(DomainRules.IsValidReviewCount(0));
        Assert.False(DomainRules.IsValidReviewCount(-1));
    }
}
