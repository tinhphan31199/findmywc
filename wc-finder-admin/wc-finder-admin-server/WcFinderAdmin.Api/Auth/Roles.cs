namespace WcFinderAdmin.Api.Auth;

public static class Roles
{
    public const string SuperAdmin = "SUPER_ADMIN";
    public const string Admin = "ADMIN";
    public const string Moderator = "MODERATOR";
    public const string Viewer = "VIEWER";

    public static readonly string[] All = [SuperAdmin, Admin, Moderator, Viewer];

    public static bool IsValid(string? role) => role is not null && All.Contains(role, StringComparer.Ordinal);
}

public static class Permissions
{
    public const string DashboardRead = "dashboard.read";
    public const string ToiletsRead = "toilets.read";
    public const string ToiletsWrite = "toilets.write";
    public const string ToiletsDelete = "toilets.delete";
    public const string ToiletsModerate = "toilets.moderate";
    public const string ParkingsRead = "parkings.read";
    public const string ParkingsWrite = "parkings.write";
    public const string ParkingsDelete = "parkings.delete";
    public const string AffiliateRead = "affiliate.read";
    public const string AffiliateWrite = "affiliate.write";
    public const string AffiliateDelete = "affiliate.delete";
    public const string PhotosModerate = "photos.moderate";
    public const string ReportsRead = "reports.read";
    public const string ReportsWrite = "reports.write";
    public const string ReviewsRead = "reviews.read";
    public const string ReviewsDelete = "reviews.delete";
    public const string UsersRead = "users.read";
    public const string SessionsManage = "sessions.manage";
    public const string ProvincesRead = "provinces.read";
    public const string ProvincesWrite = "provinces.write";
    public const string ImportRun = "import.run";
    public const string ExportRun = "export.run";
    public const string AdminsManage = "admins.manage";
    public const string AuditRead = "audit.read";

    public static readonly string[] All =
    [
        DashboardRead,
        ToiletsRead,
        ToiletsWrite,
        ToiletsDelete,
        ToiletsModerate,
        ParkingsRead,
        ParkingsWrite,
        ParkingsDelete,
        AffiliateRead,
        AffiliateWrite,
        AffiliateDelete,
        PhotosModerate,
        ReportsRead,
        ReportsWrite,
        ReviewsRead,
        ReviewsDelete,
        UsersRead,
        SessionsManage,
        ProvincesRead,
        ProvincesWrite,
        ImportRun,
        ExportRun,
        AdminsManage,
        AuditRead,
    ];

    private static readonly Dictionary<string, HashSet<string>> ByRole = new(StringComparer.Ordinal)
    {
        [Roles.Viewer] =
        [
            DashboardRead,
            ToiletsRead,
            ParkingsRead,
            AffiliateRead,
            ReportsRead,
            ReviewsRead,
            ProvincesRead,
        ],
        [Roles.Moderator] =
        [
            DashboardRead,
            ToiletsRead,
            ParkingsRead,
            AffiliateRead,
            ReportsRead,
            ReviewsRead,
            ProvincesRead,
            ToiletsModerate,
            PhotosModerate,
            ReportsWrite,
            ReviewsDelete,
            UsersRead,
        ],
        [Roles.Admin] =
        [
            DashboardRead,
            ToiletsRead,
            ParkingsRead,
            AffiliateRead,
            ReportsRead,
            ReviewsRead,
            ProvincesRead,
            ToiletsModerate,
            PhotosModerate,
            ReportsWrite,
            ReviewsDelete,
            UsersRead,
            SessionsManage,
            ToiletsWrite,
            ToiletsDelete,
            ParkingsWrite,
            ParkingsDelete,
            AffiliateWrite,
            AffiliateDelete,
            ProvincesWrite,
            ImportRun,
            ExportRun,
            AuditRead,
        ],
        [Roles.SuperAdmin] =
        [
            DashboardRead,
            ToiletsRead,
            ParkingsRead,
            AffiliateRead,
            ReportsRead,
            ReviewsRead,
            ProvincesRead,
            ToiletsModerate,
            PhotosModerate,
            ReportsWrite,
            ReviewsDelete,
            UsersRead,
            SessionsManage,
            ToiletsWrite,
            ToiletsDelete,
            ParkingsWrite,
            ParkingsDelete,
            AffiliateWrite,
            AffiliateDelete,
            ProvincesWrite,
            ImportRun,
            ExportRun,
            AuditRead,
            AdminsManage,
        ],
    };

    public static bool Has(string role, string permission)
    {
        return ByRole.TryGetValue(role, out var permissions) && permissions.Contains(permission);
    }

    public static string[] For(string role)
    {
        if (!ByRole.TryGetValue(role, out var permissions))
        {
            return [];
        }
        return All.Where(permissions.Contains).ToArray();
    }
}
