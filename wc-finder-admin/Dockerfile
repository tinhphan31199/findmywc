# Build từ thư mục wc-finder-admin:
#   cd wc-finder-admin
#   docker build -t wc-finder-admin .

FROM node:22-bookworm-slim AS web-build
WORKDIR /web
ENV NEXT_TELEMETRY_DISABLED=1

COPY wc-finder-admin-client/package.json wc-finder-admin-client/package-lock.json ./
RUN npm ci

COPY wc-finder-admin-client/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src

COPY wc-finder-admin-server/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj wc-finder-admin-server/WcFinderAdmin.Api/
RUN dotnet restore wc-finder-admin-server/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj

COPY wc-finder-admin-server/WcFinderAdmin.Api/ wc-finder-admin-server/WcFinderAdmin.Api/
RUN dotnet publish wc-finder-admin-server/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj \
    -c Release \
    -o /app/api \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

ENV ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_PRINT_TELEMETRY_MESSAGE=false \
    NEXT_TELEMETRY_DISABLED=1

COPY --from=web-build /usr/local/bin/node /usr/local/bin/node
COPY --from=api-build /app/api ./api
COPY --from=web-build /web/.next/standalone ./web
COPY --from=web-build /web/.next/static ./web/.next/static
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod 755 /usr/local/bin/docker-entrypoint.sh \
    && chown -R "$APP_UID:$APP_UID" /app/web

EXPOSE 8080
USER $APP_UID

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
