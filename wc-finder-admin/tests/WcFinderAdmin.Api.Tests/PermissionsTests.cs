using WcFinderAdmin.Api.Auth;

namespace WcFinderAdmin.Api.Tests;

public class PermissionsTests
{
    private static readonly string[] ViewerPermissions =
    [
        Permissions.DashboardRead,
        Permissions.ToiletsRead,
        Permissions.ParkingsRead,
        Permissions.AffiliateRead,
        Permissions.ReportsRead,
        Permissions.ReviewsRead,
        Permissions.ProvincesRead,
    ];

    private static readonly string[] ModeratorPermissions =
    [
        .. ViewerPermissions,
        Permissions.ToiletsModerate,
        Permissions.PhotosModerate,
        Permissions.ReportsWrite,
        Permissions.ReviewsDelete,
        Permissions.UsersRead,
    ];

    private static readonly string[] AdminPermissions =
    [
        .. ModeratorPermissions,
        Permissions.SessionsManage,
        Permissions.ToiletsWrite,
        Permissions.ToiletsDelete,
        Permissions.ParkingsWrite,
        Permissions.ParkingsDelete,
        Permissions.AffiliateWrite,
        Permissions.AffiliateDelete,
        Permissions.ProvincesWrite,
        Permissions.ImportRun,
        Permissions.ExportRun,
        Permissions.AuditRead,
    ];

    private static readonly string[] SuperAdminPermissions =
    [
        .. AdminPermissions,
        Permissions.AdminsManage,
    ];

    public static IEnumerable<object[]> Matrix()
    {
        foreach (var role in Roles.All)
        {
            var expected = role switch
            {
                Roles.Viewer => ViewerPermissions,
                Roles.Moderator => ModeratorPermissions,
                Roles.Admin => AdminPermissions,
                Roles.SuperAdmin => SuperAdminPermissions,
                _ => [],
            };
            yield return [role, expected];
        }
    }

    [Theory]
    [MemberData(nameof(Matrix))]
    public void Has_matches_role_permission_matrix(string role, string[] expected)
    {
        var expectedSet = expected.ToHashSet(StringComparer.Ordinal);
        foreach (var permission in Permissions.All)
        {
            Assert.Equal(expectedSet.Contains(permission), Permissions.Has(role, permission));
        }
    }

    [Theory]
    [MemberData(nameof(Matrix))]
    public void For_returns_exactly_expected_permissions(string role, string[] expected)
    {
        var actual = Permissions.For(role);
        Assert.Equal(expected.OrderBy(x => x), actual.OrderBy(x => x));
    }

    [Fact]
    public void All_contains_exactly_the_twenty_four_defined_permissions()
    {
        Assert.Equal(24, Permissions.All.Length);
        Assert.Equal(Permissions.All.Length, Permissions.All.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void Unknown_role_has_no_permissions()
    {
        Assert.False(Permissions.Has("UNKNOWN", Permissions.ToiletsRead));
        Assert.Empty(Permissions.For("UNKNOWN"));
    }
}
