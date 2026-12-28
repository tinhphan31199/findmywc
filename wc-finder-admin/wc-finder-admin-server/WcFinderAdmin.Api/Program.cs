using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using WcFinderAdmin.Api.Auth;
using WcFinderAdmin.Api.Common;
using WcFinderAdmin.Api.Configuration;
using WcFinderAdmin.Api.Data;
using WcFinderAdmin.Api.Endpoints;
using WcFinderAdmin.Api.Services;

var builder = WebApplication.CreateBuilder(args);
var settings = AdminSettings.Load(builder.Configuration, builder.Environment.EnvironmentName);

builder.Services.AddSingleton(settings);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(new Database(DatabaseUrl.Normalize(settings.DatabaseUrl)));
builder.Services.AddSingleton<MigrationRunner>();
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<LoginRateLimiter>();
builder.Services.AddSingleton<AuditService>();
builder.Services.AddSingleton<AdminBootstrap>();
builder.Services.AddSingleton<IRedisInvalidator, RedisInvalidator>();
builder.Services.AddSingleton<IOpenSearchClient, OpenSearchClient>();
builder.Services.AddSingleton<IS3Storage, S3Storage>();
builder.Services.AddSingleton<SideEffects>();
builder.Services.AddAdminAuthorization();

var validation = new JwtTokenService(settings).ValidateParameters();
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = validation;
    });

if (settings.CorsOrigins.Length > 0)
{
    builder.Services.AddCors(options =>
    {
        options.AddDefaultPolicy(policy =>
            policy.WithOrigins(settings.CorsOrigins).AllowAnyHeader().AllowAnyMethod());
    });
}

var app = builder.Build();

app.UseMiddleware<ExceptionHandlingMiddleware>();
if (settings.CorsOrigins.Length > 0)
{
    app.UseCors();
}
app.UseAuthentication();
app.UseMiddleware<AdminContextMiddleware>();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "wc-finder-admin-api" }));
app.MapAuthEndpoints();
app.MapAdminsEndpoints();
app.MapDashboardEndpoints();
app.MapToiletsEndpoints();
app.MapParkingsEndpoints();
app.MapAffiliateEndpoints();
app.MapPhotosEndpoints();
app.MapReportsEndpoints();
app.MapReviewsEndpoints();
app.MapUsersEndpoints();
app.MapSessionsEndpoints();
app.MapProvincesEndpoints();
app.MapAuditEndpoints();

if (settings.MigrateOnStart)
{
    await app.Services.GetRequiredService<MigrationRunner>().MigrateAsync();
}
await app.Services.GetRequiredService<AdminBootstrap>().RunAsync();

app.Run();

public partial class Program
{
}
