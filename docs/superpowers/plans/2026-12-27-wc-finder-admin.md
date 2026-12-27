# WC Finder Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working internal admin console for WC Finder: a .NET 10 API sharing the existing PostgreSQL/Redis/S3/OpenSearch infrastructure and a Next.js 16 BFF/UI, without push notifications or changes to the FastAPI app.

**Architecture:** `wc-finder-admin-api/` owns `admin_*` tables via an embedded SQL migration runner, exposes JWT-protected `/api/admin/*` endpoints with RBAC + audit, and applies fail-soft side effects to Redis/OpenSearch/S3 after DB commits. `wc-finder-admin/` serves the Vietnamese UI and proxies API/media calls server-side, storing tokens in HttpOnly cookies.

**Tech Stack:** .NET 10 Minimal APIs, Dapper, Npgsql, StackExchange.Redis, AWSSDK.S3, JwtBearer, xUnit; Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, TanStack Query, Leaflet, Vitest, ESLint.

**Spec:** `docs/superpowers/specs/2026-12-27-wc-finder-admin-design.md`

## Global Constraints

- No push notifications.
- Do not modify `wc-finder-api/` or `wc-finder-app/`.
- Never read `.env` files; never print secrets.
- No git state-changing operations (no add/commit/push); commits mentioned by process skills are skipped.
- Do not use the Agent tool; execute inline.
- Admin JWT secret is separate from FastAPI `JWT_SECRET`; production startup fails fast if `ADMIN_JWT_SECRET` is missing, weak (<32 chars), or the dev default.
- All external side effects (Redis, OpenSearch, S3) are fail-soft after DB commit.
- UI copy is Vietnamese; local brand direction is “Flushy Ops Console” from the spec.
- JSON is camelCase; errors are ProblemDetails `{title, status, detail}`.

---

## Phase 1 — .NET backend

### Task 1: Solution scaffold, configuration, DB connection, migrations

**Files:**
- Create: `wc-finder-admin-api/WcFinderAdmin.sln`
- Create: `wc-finder-admin-api/.env.example`, `wc-finder-admin-api/README.md`
- Create: `wc-finder-admin-api/src/WcFinderAdmin.Api/WcFinderAdmin.Api.csproj`, `Program.cs`, `appsettings.json`
- Create: `Configuration/AdminSettings.cs`, `Data/Database.cs`, `Data/DatabaseUrl.cs`, `Data/MigrationRunner.cs`, `Data/Migrations/0001_admin_tables.sql`
- Test: `wc-finder-admin-api/tests/WcFinderAdmin.Api.Tests/{WcFinderAdmin.Api.Tests.csproj,DatabaseUrlTests.cs,AdminSettingsTests.cs}`

**Interfaces:**
- `AdminSettings.Load(IConfiguration, string environmentName)` → settings record with `DatabaseUrl`, `RedisUrl`, `JwtSecret`, `BootstrapEmail`, `BootstrapPassword`, `CorsOrigins`, `MigrateOnStart`, `ElasticsearchUrl/Username/Password/Verify`, `S3Endpoint/Bucket/AccessKey/SecretKey/Region`.
- `DatabaseUrl.Normalize(string raw)` → Npgsql connection string; accepts `postgresql+psycopg2://`, URL-encoded credentials, `sslmode` query.
- `Database` opens `NpgsqlConnection` from a singleton `NpgsqlDataSource`.
- `MigrationRunner.MigrateAsync()` applies embedded `0001_admin_tables.sql` transactionally with advisory lock and `admin_schema_migrations`.

**Steps:**
- [ ] Write failing tests for URL normalization (psycopg2 scheme, encoded password, sslmode) and production JWT fail-fast.
- [ ] Run `dotnet test` and confirm failure.
- [ ] Create solution/projects, add packages (`Dapper`, `Npgsql`, `StackExchange.Redis`, `AWSSDK.S3`, `Microsoft.AspNetCore.Authentication.JwtBearer`, `Microsoft.Extensions.Identity.Core`), implement settings/DB/migration, embedded SQL for `admin_users`, `admin_refresh_tokens`, `admin_audit_logs`.
- [ ] Run `dotnet test` (pass) and `dotnet build` (clean).

### Task 2: Auth primitives — permissions, hashing, JWT, middleware, rate limit

**Files:**
- Create inside API: `Auth/Roles.cs`, `Auth/AdminPasswordHasher.cs`, `Auth/JwtTokenService.cs`, `Auth/LoginRateLimiter.cs`, `Auth/AdminContextMiddleware.cs`, `Auth/PermissionAuthorization.cs`
- Create: `Domain/ApiException.cs`, `Common/EndpointHelpers.cs` (current admin, client IP/UA, pagination helper)
- Test: `PermissionsTests.cs`, `JwtTokenServiceTests.cs`, `LoginRateLimiterTests.cs`

**Interfaces:**
- Roles: `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `VIEWER`; `Permissions.Has(role, permission)` implements spec matrix; `Permissions.All`.
- `AdminPasswordHasher.Hash/Verify` wraps `PasswordHasher<object>`.
- `JwtTokenService.CreateAccessToken(AdminAccount)` → 20-min token issuer/audience `wc-finder-admin`; `ValidateParameters` with 30s clock skew.
- `LoginRateLimiter.IsBlocked(key, now)` / `RecordFailure(key, now)` → max 5 failures in 5 minutes.
- Middleware queries `admin_users` by `sub` on every authenticated request; rejects inactive/missing; stores `AdminAccount` in `HttpContext.Items`.
- Permission policy handler checks fresh DB role via `AdminAccount`.

**Steps:**
- [ ] Write failing tests: permission matrix for all four roles, round-trip password hash, token claims/validation, 5-attempt limiter window.
- [ ] Run tests to see failure; implement; run tests pass.

### Task 3: Auth + admin account endpoints and bootstrap

**Files:**
- Create: `Endpoints/AuthEndpoints.cs`, `Endpoints/AdminsEndpoints.cs`, `Services/AuditService.cs`
- Update: `Program.cs` (DI, JWT auth, middleware, exception/ProblemDetails handling, CORS, `/health`, startup migrate + bootstrap)
- Test: extend auth tests for refresh-token hashing/rotation helper; optionally DB integration if `ADMIN_TEST_DATABASE_URL` set.

**Endpoints:**
- Auth: `POST /api/admin/auth/login`, `/refresh`, `/logout`; `GET/PATCH /api/admin/auth/me`; `POST /api/admin/auth/change-password`.
- Admins (policy `admins.manage`): `GET/POST /api/admin/admins`, `PATCH /admins/{id}`, `POST /admins/{id}/reset-password`.
- Audit in same transaction for every mutation; refresh token 32 random bytes, SHA-256 stored, 7-day expiry, rotate atomically (`WHERE revoked_at IS NULL`); password change/reset revokes all tokens; self-disable/demote and last-active-SUPER_ADMIN guards return 409.
- Bootstrap first `SUPER_ADMIN` only when `admin_users` empty; reject partial bootstrap config or password < 12.

**Steps:**
- [ ] Implement endpoints and startup wiring; `dotnet build`.
- [ ] Test login/refresh via unit-testable helpers; run `dotnet test`.

### Task 4: Domain rules + CSV engine (pure logic) with TDD

**Files:**
- Create: `Domain/DomainRules.cs` (enum sets, coordinate/range/time validation, opening-hours parser, rating calculator, source/status defaults), `Domain/WcCsv.cs` (parser, export writer, import planner)
- Test: `DomainRulesTests.cs`, `WcCsvTests.cs`

**Interfaces:**
- `DomainRules.ParseOpeningHours(string?)` → `(string? open, string? close)` supports `24/7`, `HH:MM-HH:MM`, single-digit hour, weekday prefix.
- `DomainRules.ApplyRatingAggregate(...)` → rating/cleanliness rounded 2 decimals, review count, and `UNVERIFIED → COMMUNITY_VERIFIED` when ≥3 distinct users and rating ≥3.0.
- `WcCsv.Header` exact 24-column export header from spec.
- `WcCsv.ParseFile(string text, int maxRows = 10000)` → `ParsedCsv` with headers/rows/errors (BOM, quotes, CRLF/LF, embedded newlines, max rows, missing/unknown/duplicate headers).
- `WcCsv.BuildPlan(ParsedCsv, IReadOnlyList<ExistingWcRecord>)` → `{TotalRows, Creates, Updates, Errors, Rows}` implementing id / source+source_id matching, conflict/duplicate errors, blank rules, formula-prefix stripping.
- `WcCsv.Export(IEnumerable<WcCsvRow>)` → UTF-8 BOM CSV, escaping comma/quote/newline, formula-injection prefix `'` for `= + - @`.

**Steps:**
- [ ] Write failing tests covering: opening-hours parse, rating recalculation/community verification, quote/newline CSV parse, BOM, formula escape, dry plan for create/update/conflict/duplicate/blank defaults.
- [ ] Run tests fail; implement minimal logic; run pass.

### Task 5: Fail-soft integrations + side-effect coordinator

**Files:**
- Create: `Services/RedisInvalidator.cs`, `Services/OpenSearchClient.cs`, `Services/S3Storage.cs`, `Services/SideEffects.cs`
- Test: `S3MagicBytesTests.cs` (pure magic-byte detector) / `PostgresArray` no.

**Interfaces:**
- `IRedisInvalidator.BumpNearbyAsync()`, `InvalidateProvincesAsync()` (`SCAN` + `DEL` `provinces:*`, `wards:*`).
- `IOpenSearchClient.ReindexToiletAsync(Guid)`, `ReindexToiletsAsync(IEnumerable<Guid>)` (bulk), `DeleteDocAsync(Guid)`; index `toilets` with FastAPI-equivalent mapping; URL credentials/userinfo supported; cooldown 60s; no-op when unset.
- `IS3Storage.UploadAsync(key, bytes, contentType)`, `DeleteAsync(keys)`; magic bytes JPEG/PNG/WEBP; no-op/failure surfaced for upload endpoint.
- `SideEffects` fire-and-forget methods `ToiletChanged(Guid)`, `ToiletDeleted(Guid, IEnumerable<string> urls)`, `ProvincesChanged()`; all exceptions logged/swallowed.

**Steps:**
- [x] Write failing tests for magic-byte detector.
- [x] Implement integrations and coordinator; `dotnet build`; tests pass.

### Task 6: Dashboard, toilets CRUD/status, export/import, photos

**Files:**
- Create: `Endpoints/DashboardEndpoints.cs`, `Endpoints/ToiletsEndpoints.cs`, `Endpoints/PhotosEndpoints.cs`
- Create: `Domain/Dtos.cs` (all request/response records)

**Endpoints:**
- `GET /api/admin/dashboard` (`dashboard.read`): stats + recent open reports (5) + recent updated toilets (5).
- `GET /api/admin/toilets` (`toilets.read`): filters `q,status,verificationStatus,toiletType,gender,sort,order,page,pageSize`; returns `{items,total,page,pageSize}` with active photo count.
- `GET /toilets/{id}`: full toilet + all photos + reviews (with user display name) + reports.
- `POST /toilets` (`toilets.write`), `PUT /toilets/{id}` (`toilets.write`), `DELETE /toilets/{id}` (`toilets.delete`), `POST /toilets/{id}/status` (`toilets.moderate`).
- `GET /toilets/export` (`export.run`): same filters, BOM CSV with content-disposition; `POST /toilets/import?dryRun=true|false` (`import.run`): multipart `file`, ≤5MB, validation/apply transaction, audit, invalidation + reindex after commit.
- `POST /toilets/{id}/photos` (`toilets.write`): multipart `file` ≤5MB, magic bytes, S3 key `toilets/<uuid>.<ext>`, DB row `url=key`, `user_id="admin:<id>"`, `review_id=NULL`, `status=ACTIVE`; `PATCH /photos/{id}` (`photos.moderate`) status `ACTIVE|HIDDEN|DELETED`.

**Rules:** naive UTC for toilets timestamps (`DateTime.SpecifyKind(..., Unspecified)`); `ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography`; defaults + `created_by="admin:<id>"`; side effects after commit; audit same DB transaction; 404/409/422 ProblemDetails Vietnamese.

**Steps:**
- [x] Implement DTOs/endpoints with Dapper; `dotnet build`.
- [x] Add unit tests for domain validation helpers used by DTO validation; `dotnet test`.

### Task 7: Reports, reviews, users, provinces/wards, audit endpoints

**Files:**
- Create: `Endpoints/ReportsEndpoints.cs`, `Endpoints/ReviewsEndpoints.cs`, `Endpoints/UsersEndpoints.cs`, `Endpoints/ProvincesEndpoints.cs`, `Endpoints/AuditEndpoints.cs`

**Endpoints:**
- Reports: `GET /reports`, `PATCH /reports/{id}` (`status` OPEN/RESOLVED/DISMISSED + optional `note` stored in audit metadata).
- Reviews: `GET /reviews`, `DELETE /reviews/{id}`: lock toilet row, mark review photos `DELETED`, delete review, recalc aggregate + community verification rule, audit, nearby bump + ES reindex.
- Users: `GET /users` (counts + search + pagination), `GET /users/{id}` (profile + stats + recent reviews/reports).
- Provinces/wards CRUD per spec; 409 deleting province with wards; Redis invalidation after commit.
- Audit: `GET /audit-logs` (filters + pagination) and `GET /audit-logs/entities/{entityType}/{entityId}` (`audit.read`).

**Steps:**
- [x] Implement endpoints; map all routes in `Program.cs`; `dotnet build`.
- [x] Run full `dotnet test`; fix clean.

---

## Phase 2 — Next.js admin app

### Task 8: Scaffold Next.js 16, design system, BFF auth/proxy/media

**Files:**
- Create in `wc-finder-admin/`: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `.env.local.example`, `README.md`
- Create: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/api/auth/{login,refresh,logout}/route.ts`, `src/app/api/admin/[...path]/route.ts`, `src/app/api/media/photos/route.ts`
- Create: `src/lib/server/{config,session,origin,upstream}.ts`, `src/lib/{types,format,permissions,client}.ts`, `src/components/{QueryProvider,ToastProvider}.tsx`
- Test: `tests/{session,origin,format,permissions}.test.ts`

**Interfaces:**
- Cookie names `wc_admin_at` / `wc_admin_rt`, HttpOnly, SameSite=Lax, Path=/, Secure per env/production.
- Proxy: origin check on mutating methods; attaches Bearer; proactive refresh when token expires within 30s or on upstream 401; retry once with buffered body; single-flight refresh keyed by refresh token; rotate cookies; clear on invalid refresh; preserve upstream content-type/content-disposition; 502 on upstream network error without clearing cookies.
- Media proxy validates `toilets/<uuid>.(jpg|jpeg|png|webp)` + size `thumb|full`, forwards to FastAPI `/api/v1/photos/view`.
- Client `adminFetch<T>` maps 401 to `wc-admin-unauthorized` event and parses ProblemDetails.

**Steps:**
- [x] Write failing Vitest tests for cookie options, JWT-exp parsing, origin validation, format/status labels, permission map.
- [x] Scaffold deps (`next@16.5.3`, react, react-dom, @tanstack/react-query, leaflet, lucide-react? use inline SVG instead, tailwindcss/@tailwindcss/postcss, typescript, eslint + eslint-config-next, vitest, @types/leaflet).
- [x] Implement design tokens/global CSS + BFF routes/helpers; run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` until clean.

### Task 9: App shell, login, dashboard

**Files:**
- Create: `src/components/{AuthProvider,AppShell,PageHeader,StatusBadge,ConfirmDialog,AccountDialog,EmptyState,ErrorState,Skeleton}.tsx`
- Create: `src/app/login/page.tsx`, `src/app/(admin)/layout.tsx`, `src/app/(admin)/dashboard/page.tsx`

**Behavior:**
- Login page uses ops-console split layout, validates email/password, calls `/api/auth/login`, redirects `/dashboard`; if already authenticated redirects.
- Shell: dark teal sidebar with ops rail, nav filtered by permissions, topbar with admin name/role/account dialog/logout, unauthorized event redirects `/login`.
- Dashboard: stat cards, priority report queue, recent toilets, quick actions; loading/empty/error Vietnamese.
- Account dialog: update name (`PATCH /auth/me`), change password (then logout/redirect login), logout.

**Steps:**
- [x] Implement components/pages; `npm run typecheck`/`npm run lint`; render check in browser later.

### Task 10: Toilets list + create/edit/detail with map, photos, reviews, reports

**Files:**
- Create: `src/components/{MapPicker,ToiletForm,PhotoManager,ModerationPanel}.tsx`
- Create: `src/app/(admin)/toilets/page.tsx`, `toilets/new/page.tsx`, `toilets/[id]/page.tsx`

**Behavior:**
- List: sticky filter bar (q, status, verification, type, gender), table, pagination, export button, empty/error states; permission-gated create/edit/export.
- Form: all fields, validation, Leaflet OSM map picker (client-only dynamic import, custom div pin, click to set lat/lng), create `POST /toilets`, edit `PUT /toilets/{id}` with success refresh + toast.
- Detail: moderation status panel (`POST /toilets/{id}/status`), delete with typed-name confirm (`DELETE`), photos upload/manage (`POST /toilets/{id}/photos`, `PATCH /photos/{id}`), related reviews (delete if allowed) and reports links.
- Map/photo URLs: absolute URLs direct; keys via `/api/media/photos`.

**Steps:**
- [x] Implement; `npm run typecheck`, `npm run lint`.

### Task 11: Reports, reviews, users pages

**Files:**
- Create: `src/app/(admin)/reports/page.tsx`, `reviews/page.tsx`, `users/page.tsx`, `users/[id]/page.tsx`

**Behavior:**
- Reports queue: filter status/type/q; process modal with status + note; history via audit entity API when `audit.read`; link to toilet.
- Reviews: filter q/rating; delete confirm; refresh list/dashboard.
- Users: searchable list + detail profile/stats/recent activity; no edit/delete controls.

**Steps:**
- [x] Implement; typecheck/lint.

### Task 12: Provinces/wards, import/export, admins, audit pages

**Files:**
- Create: `src/app/(admin)/provinces/page.tsx`, `import-export/page.tsx`, `admins/page.tsx`, `audit/page.tsx`

**Behavior:**
- Provinces: two-pane province/ward CRUD with modals, delete guards, cache-backed data refresh.
- Import/export: export with filters; CSV file select → dry-run summary/errors table → apply button enabled only when valid; show totals and refresh.
- Admins (SUPER_ADMIN only): list/create/edit/reset password, self-protection hints, role labels.
- Audit: filters, pagination, metadata expandable.

**Steps:**
- [x] Implement; run full `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` to clean.

---

## Phase 3 — Docs & verification

### Task 13: README/env docs and end-to-end smoke check

**Files:**
- Update: `wc-finder-admin-api/README.md`, `.env.example`; `wc-finder-admin/README.md`, `.env.local.example`
- Optional: `docs/superpowers/plans/...` checklist update.

**Steps:**
- [x] Verify no secrets in tracked files; `.env*` ignored.
- [x] If local Docker daemon/Postgres/Redis/MinIO can be started from existing `wc-finder-api/docker-compose.yml` without building, run DB/Redis/MinIO, run FastAPI if available, seed sample rows, start .NET + Next, and browser-test login/dashboard/toilet CRUD/photo/report/review/province/import-export/admin/audit. If infrastructure is unavailable, record exact verification limits.
- [x] Fresh evidence: `dotnet build`, `dotnet test`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

## Self-review notes

- Spec §4–§5 covered by Tasks 1–3; §6 by Tasks 4, 6, 7; §7 by Tasks 3, 6, 7; §8–§9 by Tasks 1, 5, 8, 13; §10 by Tasks 8–12; §11 by Tasks 4–13.
- API field names are camelCase in JSON and match `src/lib/types.ts` created in Task 8; backend DTO records are the source of truth.
- No push notifications, FastAPI changes, or git write operations are included.
