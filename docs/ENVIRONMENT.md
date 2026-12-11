# Server Environment Configuration

DevFlow validates all server environment variables at startup in [`server/src/config/env.js`](../server/src/config/env.js) using [`validateEnv`](../server/src/config/env.schema.js). If a required variable is missing or an invalid/weak value is provided, the server **fails fast** before binding a port or connecting to PostgreSQL, and **never prints secret values** in error output.

## Quick Local Setup

1. Copy [`server/.env.example`](../server/.env.example) to `server/.env`:
   ```bash
   cp server/.env.example server/.env
   ```
2. Start the local PostgreSQL container defined in [`docker-compose.yml`](../docker-compose.yml):
   ```bash
   docker compose up -d
   ```
3. Generate a strong `JWT_SECRET` (recommended locally, mandatory in production):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. Replace `JWT_SECRET` in `server/.env` with the generated value. Never commit `server/.env` (it is ignored by [`.gitignore`](../.gitignore)).

---

## Server Environment Variables

| Variable | Required | Format / Constraints | Safe Local Default | Production Requirement | Used In |
| --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | Optional | `'development'`, `'test'`, or `'production'` | `'development'` | Must be `'production'` | [`env.schema.js`](../server/src/config/env.schema.js), [`app.js`](../server/src/app.js), [`database.js`](../server/src/config/database.js), [`error-handler.js`](../server/src/middleware/error-handler.js) |
| `PORT` | Optional | Integer between `1` and `65535` | `5000` | Set explicitly by host/platform or `5000` | [`server.js`](../server/src/server.js) |
| `CLIENT_URL` | Required in production; optional locally | One HTTP(S) origin or a comma-separated list of HTTP(S) origins | `'http://localhost:5173'` | **Required**; every origin must point to a deployed frontend (HTTPS recommended) and **must not** use `localhost`, `127.0.0.1`, `::1`, or `0.0.0.0` | [`env.schema.js`](../server/src/config/env.schema.js), [`app.js`](../server/src/app.js) (CORS origins) |
| `DATABASE_URL` | **Required** | Valid `postgresql://` or `postgres://` connection URL including host and database name | `postgresql://devflow:devflow_local_password@localhost:5432/devflow?schema=public` | Must point to a managed/secured PostgreSQL instance with unique credentials (TLS such as `?sslmode=require` recommended) and **must not** use `devflow_local_password` | [`schema.prisma`](../server/prisma/schema.prisma), [`database.js`](../server/src/config/database.js) |
| `JWT_SECRET` | **Required** | At least 32 characters, no leading/trailing whitespace, high entropy (>= 8 unique characters), no predictable words (`changeme`, `password`, `qwerty`, etc.) | Placeholder in `server/.env.example` (replace before production) | Must be a unique, cryptographically random secret (>= 32 chars) and **must not** use the `replace_this_...` placeholder | [`env.schema.js`](../server/src/config/env.schema.js) |
| `TEST_DATABASE_URL` | Tests only | PostgreSQL connection URL with all migrations applied | Unset (integration tests are skipped) | Never set in production; integration tests create and delete rows | [`time-entry.integration.test.js`](../server/test/time-entry.integration.test.js) |
| `JWT_EXPIRES_IN` | Optional | Positive duration (`15m`, `1h`, `1d`, `7d`) or positive integer seconds (`3600`) | `'1d'` | Use a short-lived token lifetime appropriate for your session policy (e.g. `15m`–`1d`) | [`env.schema.js`](../server/src/config/env.schema.js) |
| `EMAIL_PROVIDER` | Optional | `'smtp'` or `'fake'` | `'smtp'` | Use `'smtp'` in production | [`env.schema.js`](../server/src/config/env.schema.js), [`email.service.js`](../server/src/services/email.service.js) |
| `MAIL_FROM` | Optional (required to send email) | Non-empty sender address without line breaks | Unset | Set to a verified sender address (e.g. `DevFlow <no-reply@example.com>`) | [`email.service.js`](../server/src/services/email.service.js) |
| `SMTP_HOST` | Optional (required for SMTP) | Hostname without line breaks | Unset | Set to your SMTP relay host | [`smtp.provider.js`](../server/src/email/providers/smtp.provider.js) |
| `SMTP_PORT` | Optional | Integer between `1` and `65535` | `587` | Match your SMTP provider port (`465` or `587`) | [`smtp.provider.js`](../server/src/email/providers/smtp.provider.js) |
| `SMTP_SECURE` | Optional | `'true'` or `'false'` | `'false'` | `'true'` for implicit TLS (port `465`), `'false'` for STARTTLS | [`smtp.provider.js`](../server/src/email/providers/smtp.provider.js) |
| `SMTP_USER` / `SMTP_PASSWORD` | Optional (must be paired) | Both set or both unset; never logged | Unset | Set dedicated SMTP credentials in secret manager | [`smtp.provider.js`](../server/src/email/providers/smtp.provider.js) |
| `PASSWORD_RESET_URL` | Optional | Valid `http://` or `https://` URL | `CLIENT_URL/reset-password` | Must use `https://` in production if explicitly set | [`password-reset.service.js`](../server/src/services/password-reset.service.js) |

---

## Fail-Fast Validation & Secret Protection

- **Startup ordering**: [`server/src/server.js`](../server/src/server.js) imports `./config/env.js` first so `.env` loading (`dotenv/config`) and schema validation execute before Express middleware or Prisma initialize.
- **No secret leakage**: Validation failures list only the variable name and the violated rule:
  ```text
  Error: Invalid environment configuration:
  - DATABASE_URL: must be a valid PostgreSQL connection URL (postgresql://...)
  - JWT_SECRET: must contain at least 32 characters
  ```
  Raw values for `JWT_SECRET`, `DATABASE_URL`, or `process.env` are never included in thrown errors or logs.
- **Error responses in production**: When `NODE_ENV=production`, [`errorHandler`](../server/src/middleware/error-handler.js) hides stack traces and returns `'Internal server error'` for `5xx` responses, and [`prisma`](../server/src/config/database.js) restricts query logging to `['error']`.

## Production Checklist

Before deploying with `NODE_ENV=production`:

- [ ] `NODE_ENV=production` is set.
- [ ] `CLIENT_URL` is explicitly set to the deployed frontend origin (not `localhost` or a loopback IP).
- [ ] `DATABASE_URL` uses dedicated production credentials (not `devflow_local_password`) and TLS where supported.
- [ ] `JWT_SECRET` is freshly generated with at least 32 random characters (not the `server/.env.example` placeholder).
- [ ] `PORT` and `JWT_EXPIRES_IN` are configured for your deployment environment.
- [ ] `.env` files are stored in the deployment platform's secret manager and never committed to git.


## Audit retention settings

- `AUDIT_RETENTION_DAYS`: age in days before active audit records are eligible for archival (default 90).
- `AUDIT_ARCHIVE_RETENTION_DAYS`: age in days before archived records are eligible for purge (default 365).
- `AUDIT_RETENTION_BATCH_SIZE`: maximum records per transaction batch (default 100; max 1000).
- `AUDIT_RETENTION_MAX_BATCHES_PER_RUN`: maximum bounded batches per run (default 100; max 10000).
- `AUDIT_RETENTION_DRY_RUN`: default dry-run mode (`true` or `false`).

See [RETENTION_POLICY.md](RETENTION_POLICY.md) for legal-hold and operational requirements.

## Frontend development proxy

The Vite development server proxies API requests matching `^/api(/|$)` to the backend. Configure `VITE_API_PROXY` when the API is not running at the default `http://localhost:5000`. The path is preserved, so both `/api` and `/api/v1/...` reach Express; routes such as `/api-docs` remain client-side SPA routes.
