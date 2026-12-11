# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo

- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup, [environment configuration](docs/ENVIRONMENT.md), [deployment and release guide](docs/DEPLOYMENT_AND_RELEASE_GUIDE.md), [frontend design refresh](docs/frontend-design-refresh.md), [project overview API](docs/api/projects.md), [task import](docs/TASK_IMPORT.md), [task comments](docs/COMMENTS.md), [task attachments](docs/ATTACHMENTS.md), [pagination](docs/PAGINATION.md), and contribution guides
- `docker-compose.yml`: local PostgreSQL

## Prerequisites

Node.js 20+, npm 10+, Docker Desktop (recommended).

## Quick start

1. Copy the root `.env.example` to `.env` and set a local PostgreSQL password; copy `server/.env.example` to `server/.env` and use matching database credentials (see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md)).
2. Start PostgreSQL only: `docker compose up -d postgres`.
3. Install dependencies: `npm install`.
4. Generate Prisma client and migrate: `npm run db:generate && npm run db:migrate`.
5. Start both apps: `npm run dev`.

Frontend: http://localhost:5173  
API base for new routes: http://localhost:5000/api/v1  
Health: http://localhost:5000/api/v1/health (legacy alias: /api/health)

## API versioning

New API routes must be registered under `/api/v1`. Keep existing unversioned routes available as
compatibility aliases while clients migrate. Introduce `/api/v2` only for intentionally breaking API
changes; do not silently change the contract of an existing version.

## Frontend preferences

Users can configure language/locale, date format, first day of the week, and IANA timezone at
`/settings/preferences`. Preferences are stored locally in the browser under the
`devflow-preferences` `localStorage` key (they persist across sessions on the same browser/device
and do not sync across devices). Shared formatting helpers live in `client/src/utils/dateTime.js`
and `client/src/context/PreferencesContext.jsx`.

## Code quality

The repository uses a shared ESLint flat configuration and Prettier configuration for the client
and server workspaces. Run these commands from the repository root:

| Command                | Purpose                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `npm run lint`         | Check JavaScript and JSX files with ESLint                        |
| `npm run lint:fix`     | Automatically fix supported ESLint issues                         |
| `npm run format`       | Format supported files with Prettier                              |
| `npm run format:check` | Check tooling configuration, documentation and QA test formatting |
| `npm run build`        | Build the client and run the server syntax check                  |
| `npm test`             | Run available workspace tests                                     |

The formatting check covers the tooling configuration, contributor guidance, and QA test files.
ESLint checks JavaScript and JSX files throughout the repository.
Run `npm install` after pulling changes so the root development tools are installed.

Generated output, dependencies, coverage reports and Prisma migrations are excluded from formatting
and linting where appropriate.

## Project task listing API

List tasks for a project with authenticated, organization-scoped access:

```http
GET /api/v1/projects/:projectId/tasks?page=1&limit=20&sortBy=dueDate&sortOrder=asc&status=TODO,IN_PROGRESS
Authorization: Bearer <JWT>
```

- `page` is one-based; `limit` defaults to 100 and is capped at 100.
- `sortBy` accepts `createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, or `status`; `sortOrder` is `asc` or `desc`.
- `status` is an optional comma-separated list of the canonical task statuses: `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, and `BLOCKED`. Duplicate values are removed; empty or unknown values are rejected.
- The API verifies project access using the authenticated user's current organization membership, excludes soft-deleted tasks, and applies the same project/status scope to both rows and total count.
- The response uses the standard success envelope and paginated `data.items` / `data.pagination`. The task response includes only the assignee's ID and name.

The default order is due date ascending, then creation time ascending, with task ID as a deterministic final tie-breaker. Sorting fields are allowlisted; client-supplied Prisma field names are never used directly. For `sortBy=priority`, the database applies the canonical rank `URGENT`, `HIGH`, `MEDIUM`, `LOW` before pagination, then sorts by creation time and ID for deterministic results; `sortOrder=desc` reverses the priority rank.

## Notifications API
Apply the server Prisma migrations before using the endpoints (`npm run db:migrate`). The notification schema is added by an additive migration after the canonical `0_init` baseline. All notification endpoints require an `Authorization: Bearer <JWT>` header. They use the shared `requireAuth` middleware, which validates HS256 tokens using `JWT_SECRET`, requires the authenticated user ID in `sub` and a future `exp` claim, and reloads the active user from the database. This repository does not yet include login/token-issuing routes, so a trusted auth provider must issue the access token.

- `GET /api/v1/notifications?page=1&limit=20` returns the signed-in user's notifications in organizations where they are a current member. `page` starts at 1; `limit` defaults to 20 and must be between 1 and 100. The standard success envelope contains `success`, `message`, and `data`; `data` includes `notifications` and `pagination` (`page`, `limit`, `total`, `totalPages`).
- `GET /api/v1/notifications/unread-count` returns the unread count in `data.count` of the standard success envelope.
- `PATCH /api/v1/notifications/:id/read` marks an owned notification as read. Repeated requests are successful and preserve the original read timestamp. Invalid IDs return 400; missing, other-user, and non-member-organization notifications return the same 404 error envelope.

The legacy `/api/notifications` routes remain available as aliases.

The list and unread count include notifications only when the recipient is still a member of the notification's organization. This also applies when marking a notification as read. Pagination rejects invalid values instead of silently coercing them.

## Student contribution

Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature
branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another
student.

## Project status

This repository contains the initial working foundation. Features are intentionally divided into
GitHub issues for student implementation.

## Request IDs and structured logging

Every API response includes an `X-Request-ID` header. Valid incoming IDs are preserved; invalid or
missing values are replaced with a generated UUID. Use the value to correlate client reports with
server logs.

Server logs are structured JSON and include request ID, method, path (without query parameters),
status, and duration. Request bodies, authorization headers, cookies, and sensitive metadata are
redacted. Production error responses include the request ID but do not expose internal 5xx messages
or stack traces.

## Password reset API

The password reset endpoints are mounted under `/api/v1/auth`. The legacy `/api/auth` paths
remain available during client migration.

Request a reset (always returns the same accepted response, whether the email exists or not):

```http
POST /api/v1/auth/password-reset-requests
Content-Type: application/json

{"email":"person@example.com"}
```

Confirm using the one-time token delivered by email:

```http
POST /api/v1/auth/password-resets/confirm
Content-Type: application/json

{"token":"<reset-token>","newPassword":"NewSecurePassword!42"}
```

Tokens are stored as SHA-256 hashes, expire after 30 minutes, and are atomically consumed when a
password is changed. Reset requests and confirmations have separate rate limits. Configure
`PASSWORD_RESET_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
`SMTP_PASSWORD`, and `MAIL_FROM` in `server/.env` to enable delivery. Production delivery
requires SMTP and an HTTPS reset URL.

## Running DevFlow with Docker

Docker Compose can run PostgreSQL, the Express API, and the React frontend as a connected stack.

### Prerequisites

- Docker Desktop or Docker Engine
- Docker Compose v2

### Environment setup

Copy the root example file and set a strong JWT secret (at least 32 characters) and a PostgreSQL
password. Use URL-safe characters in the database password because Compose builds the database URL.

```bash
cp .env.example .env
```

Never commit the generated `.env` file. The Docker build context excludes environment files and
local secrets.

### Build and start

```bash
docker compose up --build -d --wait
```

The startup order is deliberate:

1. PostgreSQL starts and must pass its readiness check.
2. The one-shot `migrate` service runs `prisma migrate deploy` against the committed migration
   history.
3. The API starts only after migrations complete successfully.
4. The frontend starts only after the API health check passes.

The Dockerfiles install workspace dependencies during the image build; they do not require a
committed root `package-lock.json`. Do not use `prisma db push` or generate migrations at runtime.

### Application URLs

| Service              | URL                                 |
| -------------------- | ----------------------------------- |
| Frontend             | http://localhost:8080               |
| Express API          | http://localhost:5000               |
| API health           | http://localhost:5000/api/health    |
| Versioned API health | http://localhost:5000/api/v1/health |
| Frontend health      | http://localhost:8080/health        |
| Proxied API health   | http://localhost:8080/api/health    |

The PostgreSQL and direct API ports are bound to localhost. The frontend port is published for
browser access; configure the host port with `FRONTEND_PORT`.

### Run the containers individually

```bash
docker build -f server/Dockerfile -t devflow-api .
docker build -f client/Dockerfile -t devflow-frontend .
```

### Validate the deployment

Check Compose configuration:

```bash
docker compose config --quiet
```

On Windows PowerShell, run the end-to-end smoke test:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/docker-smoke-test.ps1
```

### Logs and shutdown

```bash
docker compose ps
docker compose logs -f
docker compose logs migrate
docker compose down
```

PostgreSQL data is stored in the named `devflow_pgdata` volume and is preserved by
`docker compose down`. Do not use `docker compose down -v` unless you intentionally want to
delete the database volume.

### Existing databases

If tables already exist but Prisma migration history has not been recorded, verify that the live
schema exactly matches the canonical baseline before marking it applied. A maintainer may then run
`npx prisma migrate resolve --applied 0_init` from the server workspace. Never mark an
incompatible schema as applied, reset production data, or delete migration records blindly.



## Time tracking API

Organization members can start and stop timers on tasks, add manual entries, and view task and project totals under `/api/v1/organizations/:organizationId`. Authors edit their own entries; organization owners and admins can correct any entry. See [docs/TIME_TRACKING.md](docs/TIME_TRACKING.md) for endpoints, validation rules, and tests.


## Audit log retention

Organization owners and admins can inspect retention policy, retention runs, and legal holds through the organization-scoped retention API. Run a bounded maintenance pass with `npm run retention:run -w server -- --mode ARCHIVE --dry-run`; see [docs/RETENTION_POLICY.md](docs/RETENTION_POLICY.md) before enabling archival or purge in production.


## Recovering from a page error

If a page cannot render, use **Try again** to retry it or **Go back** to return to the previous browser page. The recovery screen does not display technical error details.
