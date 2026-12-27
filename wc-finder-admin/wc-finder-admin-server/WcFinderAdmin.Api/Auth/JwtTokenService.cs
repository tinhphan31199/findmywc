using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using WcFinderAdmin.Api.Configuration;

namespace WcFinderAdmin.Api.Auth;

public sealed class JwtTokenService
{
    public const string Issuer = "wc-finder-admin";
    public const string Audience = "wc-finder-admin";

    private readonly AdminSettings _settings;
    private readonly TimeProvider _timeProvider;

    public JwtTokenService(AdminSettings settings, TimeProvider? timeProvider = null)
    {
        _settings = settings;
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public AccessTokenResult CreateAccessToken(AdminAccount account)
    {
        var now = _timeProvider.GetUtcNow();
        var expiresAt = now.AddMinutes(AdminSettings.AccessTokenMinutes);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, account.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, account.Email),
            new Claim("name", account.Name),
            new Claim("role", account.Role),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };
        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.JwtSecret)),
            SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: Issuer,
            audience: Audience,
            claims: claims,
            notBefore: now.UtcDateTime,
            expires: expiresAt.UtcDateTime,
            signingCredentials: credentials);
        var encoded = new JwtSecurityTokenHandler().WriteToken(token);
        return new AccessTokenResult(encoded, expiresAt);
    }

    public TokenValidationParameters ValidateParameters()
    {
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_settings.JwtSecret));
        return new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = Issuer,
            ValidateAudience = true,
            ValidAudiences = [Audience],
            ValidateLifetime = true,
            RequireExpirationTime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = signingKey,
            IssuerSigningKeys = [signingKey],
            RequireSignedTokens = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            NameClaimType = "name",
            RoleClaimType = "role",
            LifetimeValidator = ValidateLifetime,
        };
    }

    private bool ValidateLifetime(
        DateTime? notBefore,
        DateTime? expires,
        SecurityToken securityToken,
        TokenValidationParameters validationParameters)
    {
        if (expires is null)
        {
            return false;
        }
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var skew = validationParameters.ClockSkew;
        if (now > expires.Value.Add(skew))
        {
            return false;
        }
        if (notBefore.HasValue && now < notBefore.Value.Subtract(skew))
        {
            return false;
        }
        return true;
    }

    public ClaimsPrincipal ValidateAccessToken(string token)
    {
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        return handler.ValidateToken(token, ValidateParameters(), out _);
    }
}
