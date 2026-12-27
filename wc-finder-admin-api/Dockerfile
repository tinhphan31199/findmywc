FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["src/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj", "src/WcFinderAdmin.Api/"]
RUN dotnet restore "src/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj"

COPY . .
WORKDIR /src/src/WcFinderAdmin.Api
RUN dotnet publish "WcFinderAdmin.Api.csproj" \
    -c Release \
    -o /app/publish \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_PRINT_TELEMETRY_MESSAGE=false

EXPOSE 8080
USER $APP_UID

COPY --from=build /app/publish .

ENTRYPOINT ["dotnet", "WcFinderAdmin.Api.dll"]
