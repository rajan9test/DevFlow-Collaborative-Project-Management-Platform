# Deployment and Release Guide

This guide documents how to prepare, configure, migrate, build, deploy, monitor, and roll back **DevFlow** (`client/` React + Vite SPA, `server/` Express API, and PostgreSQL via Prisma) in production.

---

## 1. Architecture Overview

In production, DevFlow runs as three coordinated layers:

```text
Browser (HTTPS)
   │
   ▼
Reverse Proxy / Load Balancer (TLS Termination, HTTPS Redirect, HSTS)
   ├── Static assets (client/dist/) ──► React + Vite SPA
   └── /api/* requests              ──► Express API (server/src/server.js, Node.js 20+)
                                             │
                                             ▼
                                        PostgreSQL 16 (Prisma ORM)
```

- **Frontend (`client/`)**: Built into static assets under `client/dist/` via `vite build`.
- **Backend (`server/`)**: Node.js (`>= 20`) Express server listening on `PORT` (default `5000`), mounting versioned endpoints under `/api/v1` (with `/api/health` preserved as a compatibility alias).
- **Database**: PostgreSQL 16 managed via Prisma migrations under `server/prisma/migrations`.
- **Attachments**: private local files live under `server/uploads` by default. Docker Compose mounts a persistent `devflow_uploads` volume; production hosts must provision a private persistent volume or object storage.

---

## 2. Production Environment Setup

Server startup imports [`server/src/config/env.js`](../server/src/config/env.js) first, calling [`validateEnv`](../server/src/config/env.schema.js) before Express middleware or Prisma initialize. Invalid or incomplete configurations fail fast without printing secret values.

### Required & Optional Production Variables

| Variable | Production Status | Requirements & Guidance |
| --- | --- | --- |
| `NODE_ENV` | **Required** | Must be `production`. Enables production error masking in [`errorHandler`](../server/src/middleware/error-handler.js) and restricts Prisma logging to `['error']` in [`database.js`](../server/src/config/database.js). |
| `PORT` | Recommended | Integer `1`–`65535` (defaults to `5000` if omitted, or set by your platform). |
| `CLIENT_URL` | **Required** | Must be a valid `https://` **origin** without a path, query, fragment, or trailing slash (e.g., `https://app.example.com`) and **must not** point to `localhost`, `127.0.0.1`, `::1`, or `0.0.0.0` (enforced as a hard failure by `npm run release:check -w server`). Used by the CORS allowlist in [`server/src/app.js`](../server/src/app.js). |
| `DATABASE_URL` | **Required** | Valid `postgresql://` or `postgres://` connection URL with dedicated production credentials (must **not** use `devflow_local_password`). TLS (`?sslmode=require`) is recommended; omitting `sslmode` emits a non-blocking warning in `npm run release:check -w server`. |
| `JWT_SECRET` | **Required** | At least 32 characters, no leading/trailing whitespace, `>= 8` unique characters, and no placeholder/predictable substrings (`replace_this_`, `changeme`, `password`, `qwerty`, etc.). |
| `JWT_EXPIRES_IN` | Optional | Positive duration (`15m`, `1h`, `1d`, `7d`) or integer seconds (`3600`). Defaults to `1d`. Prefer short lifetimes (`15m`–`1d`). |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS` | Optional | Configurable `/api` rate limit in [`server/src/app.js`](../server/src/app.js) (defaults: `300` requests per `900000` ms / 15 min). |
| `ATTACHMENT_MAX_SIZE_BYTES` | Optional | Maximum uploaded file size in bytes (default `10485760`, or 10 MiB). Enforced by the streaming multipart parser and file validator. |
| `LOCAL_STORAGE_DIR` | Optional | Private attachment storage directory (default `server/uploads` from the server runtime). Mount persistent storage here; never expose it as a static web root.
| `PASSWORD_RESET_URL`, `SMTP_*`, `MAIL_FROM` | Required for email reset | Configure HTTPS `PASSWORD_RESET_URL` and SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`) when password reset delivery is enabled. |

See [`docs/ENVIRONMENT.md`](./ENVIRONMENT.md) and [`server/.env.example`](../server/.env.example) for full variable validation rules.

### Production Preflight Check

Before starting or releasing the backend, validate target production environment variables with the preflight check (never echoes secret values):

```bash
NODE_ENV=production \
CLIENT_URL=https://app.example.com \
DATABASE_URL="postgresql://user:strong_pass@db.example.com:5432/devflow?sslmode=require" \
JWT_SECRET="<generated-64-hex-secret>" \
npm run release:check -w server
```

---

## 3. Secret Management

- **Never commit secrets**: `.env` and `.env.*` (except `server/.env.example`) are ignored by [`.gitignore`](../.gitignore). Never commit credentials, private keys, database dumps, or populated `.env` files.
- **Use a secret manager**: Inject `DATABASE_URL` and `JWT_SECRET` at runtime from your hosting platform's encrypted secret store (e.g., AWS Secrets Manager, GCP Secret Manager, GitHub Actions/Environment secrets, Render/Railway/Fly encrypted env vars) rather than baking them into images or client bundles.
- **Never expose server secrets to the frontend**: Vite only embeds variables prefixed with `VITE_` into `client/dist/`. Never expose `JWT_SECRET` or `DATABASE_URL` to `client/`.
- **Generate strong `JWT_SECRET` values**:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- **Credential rotation**:
  - Rotate `DATABASE_URL` passwords using dual-user or scheduled maintenance windows so active connections drain cleanly.
  - Note that rotating `JWT_SECRET` immediately invalidates existing signed JWTs (users will need to sign in again); schedule rotation during low-traffic windows unless responding to a suspected compromise, in which case rotate immediately.

---

## 4. Database Migration

DevFlow follows an incremental Prisma migration model documented in [`docs/architecture/database-migrations.md`](./architecture/database-migrations.md):

1. **Preserve the baseline**: `server/prisma/migrations/0_init` defines the baseline tables. Never modify or regenerate already-applied migrations.
2. **Pre-migration backup**: Always capture a fresh PostgreSQL backup before applying migrations in production (see [Section 7](#7-backups-and-restore-verification)).
3. **Apply pending migrations** (production-safe, non-interactive):
   ```bash
   npx prisma migrate deploy --schema server/prisma/schema.prisma
   ```
4. **Verify migration state**:
   ```bash
   npx prisma migrate status --schema server/prisma/schema.prisma
   ```
5. **Rules for production**:
   - **Never** run `prisma migrate dev` or `prisma migrate reset` against production databases.
   - Prefer **additive, backward-compatible** schema changes (nullable columns, new tables/indexes) so old and new app instances can coexist during rolling deploys.
   - Use `prisma migrate resolve --applied <migration>` only after confirming the live schema matches and following a reviewed change plan.

---

## 5. Frontend & Backend Build and Start

Run these steps from a clean checkout at the repository root (Node.js `20+`, npm `10+`):

```bash
# 1. Install workspace dependencies cleanly
npm install --no-audit --no-fund

# 2. Generate Prisma Client for the target platform
npm run db:generate -w server

# 3. Validate backend syntax and Prisma schema
npm run check -w server
DATABASE_URL="postgresql://ci:ci@localhost:5432/devflow?schema=public" npm run db:validate -w server

# 4. Run repository lint, formatting, and automated tests
npm run lint
npm run format:check
npm run test -w server

# 5. Build the React frontend into client/dist/
npm run build -w client
```

### Starting in Production

- **Backend**:
  ```bash
  npm run start -w server
  ```
  This executes `node src/server.js` inside `server/`. [`server/src/server.js`](../server/src/server.js) handles `SIGTERM` and `SIGINT` by closing the HTTP server and calling `prisma.$disconnect()` before exiting cleanly.
  - Ensure your process supervisor (systemd, container orchestrator, or PaaS) sends `SIGTERM` on stop/deploy and allows a reasonable grace period (e.g., `10–30s`) for in-flight requests to finish.
- **Frontend**:
  - Serve the generated static bundle in `client/dist/` via Nginx, Caddy, or a CDN with SPA fallback (`try_files $uri $uri/ /index.html;`) so client-side routes handled by `react-router-dom` resolve correctly.

---

## 6. HTTPS & Reverse Proxy Configuration

Terminate TLS at a reverse proxy or managed load balancer in front of the Express API and static frontend:

- Enforce **HTTPS only** (`301` redirect from port `80` to `443`).
- Use TLS 1.2+ (prefer TLS 1.3) with automated certificate renewal (e.g., Let's Encrypt / ACM).
- Enable HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`) once HTTPS is verified across all subdomains.
- [`server/src/app.js`](../server/src/app.js) enables `helmet()` security headers and `cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' })`; set `CLIENT_URL` to the exact `https://` frontend origin.
- Forward `X-Forwarded-For`, `X-Forwarded-Proto`, and `Host` headers from the proxy. Note: [`server/src/app.js`](../server/src/app.js) applies `express-rate-limit` (`300` requests per `15` minutes on `/api`); when deploying behind a reverse proxy, ensure your proxy architecture or future `trust proxy` setting aligns so client IPs are distinguished accurately rather than throttled as one proxy IP.

### Example Nginx Site Configuration

```nginx
server {
    listen 80;
    server_name app.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name app.example.com;

    ssl_certificate     /etc/letsencrypt/live/app.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/app.example.com/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;

    client_max_body_size 1m;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    root /var/www/devflow/client/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

---

## 7. Backups and Restore Verification

- **Automated schedule**: Configure daily automated snapshots/backups on managed PostgreSQL (or scheduled `pg_dump` jobs) with point-in-time recovery (PITR) where supported.
- **Pre-release manual snapshot**: Before any schema migration, capture a dump using a `libpq`-compatible PostgreSQL URI that preserves all existing connection and SSL options while removing only Prisma's `schema` parameter (because `pg_dump`/`pg_restore` reject `?schema=`):
  ```bash
  PG_BACKUP_URL=$(node -e 'const u = new URL(process.env.DATABASE_URL); u.searchParams.delete("schema"); console.log(u.toString());')
  pg_dump --format=custom --no-owner --no-privileges \
    --file="devflow-pre-release-$(date -u +%Y%m%dT%H%M%SZ).dump" \
    "$PG_BACKUP_URL"
  ```
- **Storage & retention**: Encrypt backups at rest, store them off-host (separate region/bucket from the primary DB), and enforce retention windows (e.g., 7–30 daily backups).
- **Restore drills**: Regularly verify backup integrity by restoring into an isolated disposable database (again removing only `?schema=` if present) and confirming schema/data readiness:
  ```bash
  PG_RESTORE_URL=$(node -e 'const u = new URL(process.env.RESTORE_TEST_DATABASE_URL); u.searchParams.delete("schema"); console.log(u.toString());')
  pg_restore --clean --if-exists --no-owner --dbname="$PG_RESTORE_URL" devflow-pre-release.dump
  DATABASE_URL="$RESTORE_TEST_DATABASE_URL" npx prisma migrate status --schema server/prisma/schema.prisma
  ```

---

### Attachment storage backup

Uploaded files are stored separately from PostgreSQL. Back up the attachment volume as well as the database; a database restore without the matching files leaves attachment records that cannot be downloaded.

For the Docker Compose named volume, create a compressed backup before maintenance:

```bash
mkdir -p backups
docker run --rm \
  -v devflow_uploads:/source:ro \
  -v "$PWD/backups:/backup" \
  alpine sh -c 'tar -czf /backup/devflow-uploads.tar.gz -C /source .'
```

Restore the archive into the named volume only after stopping the API and confirming the target volume:

```bash
docker run --rm \
  -v devflow_uploads:/target \
  -v "$PWD/backups:/backup:ro" \
  alpine sh -c 'tar -xzf /backup/devflow-uploads.tar.gz -C /target'
```

Store backups outside the host and encrypt them. Do not run `docker compose down -v` on production; it removes named volumes, including PostgreSQL data and attachments.

## 8. Logging

Current application logging behavior in the repository:

- **Request correlation & HTTP logs**: [`server/src/app.js`](../server/src/app.js) attaches [`requestIdMiddleware`](../server/src/middleware/request-id.js) (`X-Request-ID`) and [`createRequestLogger`](../server/src/middleware/request-logger.js) whenever `NODE_ENV !== 'test'`, emitting structured JSON logs with `requestId`, `method`, sanitized `path` (query parameters stripped), `status`, and `durationMs`.
- **Database logs**: [`server/src/config/database.js`](../server/src/config/database.js) limits Prisma logging to `['error']` when `NODE_ENV !== 'development'`.
- **Error response safety & redaction**: [`logger.js`](../server/src/utils/logger.js) redacts sensitive headers, cookies, tokens, and credentials. When `NODE_ENV=production`, [`errorHandler`](../server/src/middleware/error-handler.js) omits stack traces, returns `'Internal server error'` for `5xx` errors, and includes `requestId` for log correlation.
- **Operational requirements**:
  - Stream container/process `stdout` and `stderr` to a centralized log aggregator (CloudWatch, Datadog, Loki, etc.) with retention and search.
  - **Never log secrets**: Do not log `Authorization` headers, JWT tokens, passwords, `JWT_SECRET`, or full `DATABASE_URL` strings containing credentials.

---

## 9. Monitoring and Alerting

- **Liveness / Readiness Health Endpoint**:
  - Primary route: `GET /api/v1/health` (legacy alias: `GET /api/health`).
  - Expected HTTP `200` JSON response from [`health.controller.js`](../server/src/controllers/health.controller.js):
    ```json
    {
      "success": true,
      "message": "DevFlow API is running",
      "data": {
        "status": "healthy",
        "timestamp": "2026-12-10T00:00:00.000Z",
        "uptime": 123.45
      }
    }
    ```
  - Configure load-balancer / uptime probes to poll `GET /api/v1/health` (e.g., every `15–30s` with `5s` timeout).
- **Key Metrics & Alerts**:
  - **Availability**: Non-200 health probe responses or sustained `5xx` error rate (`> 1%`).
  - **Latency**: Elevated p95/p99 API response times.
  - **Rate Limiting**: Spikes in `429` responses from `/api` (`300` req / `15` min window).
  - **Database**: Connection failures, high connection count, slow queries, and storage utilization (`> 80%`).
  - **Process Health**: Container/process restarts, memory/CPU saturation, and unexpected exit codes.

---

## 10. Release and Rollback Checklist

### Pre-Release Checklist

- [ ] CI checks pass on the release commit (`check`, `db:validate`, `db:generate`, `migrate deploy`, `test`, `build`).
- [ ] Release notes / changelog identify any schema changes, new env vars, or breaking changes.
- [ ] All required production env vars are present in the secret manager and pass `npm run release:check -w server`.
- [ ] Fresh pre-release PostgreSQL backup captured and verified.
- [ ] Rollback target (previous artifact/commit tag and backup file) is recorded before starting deployment.

### Release Execution Steps

1. Build and verify artifacts (`npm install --no-audit --no-fund`, `db:generate`, `build -w client`).
2. Run database migrations: `npx prisma migrate deploy --schema server/prisma/schema.prisma`.
3. Deploy the new `server/` process and `client/dist/` static bundle.
4. Run post-deploy smoke verification:
   - `GET https://<api-or-app-domain>/api/v1/health` returns `200` with `data.status === "healthy"`.
   - Frontend root URL loads with valid TLS certificate and zero browser console/CORS errors.
   - Logs show clean startup with no environment validation or Prisma connection errors.

### Rollback Checklist

Choose the path matching whether a database migration ran:

- **Case A — No schema migration (or purely additive, backward-compatible migration)**:
  1. Re-deploy / switch traffic back to the previous known-good release tag/container image and previous `client/dist/` bundle.
  2. Verify `GET /api/v1/health` returns `200` and error rates return to baseline.
  3. Investigate logs from the failed release before attempting another rollout.

- **Case B — Breaking or destructive schema migration already applied**:
  1. **Do not** run `prisma migrate reset` or manually edit applied migration files.
  2. Put the app in maintenance mode (or stop writes) to prevent partial/inconsistent data.
  3. Either:
     - **Preferred when data created post-deploy must be kept**: Roll back the app only if compatible, or ship a tested **forward-fix migration**; OR
     - **Full state rollback**: Restore the pre-release PostgreSQL backup using `pg_restore`, then re-deploy the previous application version.
  4. Verify `npx prisma migrate status --schema server/prisma/schema.prisma`, `GET /api/v1/health`, and core user flows.
  5. Document the incident root cause and update runbooks before re-attempting the release.
