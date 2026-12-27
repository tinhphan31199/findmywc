using System.Text.Json;
using Dapper;
using Npgsql;
using WcFinderAdmin.Api.Auth;

namespace WcFinderAdmin.Api.Services;

public sealed record AuditActor(Guid? Id, string? Email)
{
    public static AuditActor From(AdminAccount account) => new(account.Id, account.Email);
}

public sealed class AuditService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task WriteAsync(
        NpgsqlConnection connection,
        NpgsqlTransaction transaction,
        AuditActor actor,
        string action,
        string entityType,
        string? entityId,
        string? summary,
        object? metadata,
        string? ip,
        string? userAgent,
        CancellationToken cancellationToken = default)
    {
        var json = metadata is null ? null : JsonSerializer.Serialize(metadata, JsonOptions);
        var parameters = new DynamicParameters();
        parameters.Add("AdminUserId", actor.Id);
        parameters.Add("AdminEmail", actor.Email);
        parameters.Add("Action", action);
        parameters.Add("EntityType", entityType);
        parameters.Add("EntityId", entityId);
        parameters.Add("Summary", summary);
        parameters.Add("Metadata", json, System.Data.DbType.String);
        parameters.Add("Ip", ip);
        parameters.Add("UserAgent", userAgent);

        await connection.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO admin_audit_logs
                (admin_user_id, admin_email, action, entity_type, entity_id, summary, metadata, ip, user_agent)
            VALUES
                (@AdminUserId, @AdminEmail, @Action, @EntityType, @EntityId, @Summary, CAST(@Metadata AS jsonb), @Ip, @UserAgent)
            """,
            parameters,
            transaction,
            cancellationToken: cancellationToken));
    }
}
