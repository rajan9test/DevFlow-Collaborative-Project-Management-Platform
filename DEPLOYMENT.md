# Deployment Guide

This guide records the production requirements visible from the current repository. It does not describe a configured hosting platform: the repository has no deployment manifests, Dockerfile, CI workflow, or production service definitions.

## Production prerequisites

- Node.js 20+ and npm 10+, matching the versions listed in `README.md`.
- A production PostgreSQL database reachable by the API.
- A deployment environment that can run the Node.js server and serve the built static client.
- A secure HTTPS endpoint for browser and API traffic. The application does not configure TLS itself; terminate HTTPS at the chosen hosting or reverse-proxy layer.
- The production schema migration files must be committed before deploying database changes. There is currently only `server/prisma/schema.prisma`; no `server/prisma/migrations/` directory exists.

No hosting provider, process manager, reverse proxy, or infrastructure is selected in this repository. Configure those in the chosen environment without treating the local Compose service as production infrastructure.

## Environment configuration and secrets

The API loads environment variables through `dotenv/config`. For production, supply configuration through the runtime environment or its secret manager; do not commit `.env` files or place secret values in build logs.

| Variable | Required by code | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma. |
| `JWT_SECRET` | Yes | Secret required by server configuration; must contain at least 32 characters. |
| `NODE_ENV` | No | Defaults to `development`; set to `production` for production error handling and logging behavior. |
| `PORT` | No | API listen port; defaults to `5000`. |
| `CLIENT_URL` | No | Allowed CORS origin; defaults to `http://localhost:5173`. Set it to the deployed frontend origin. |

`JWT_EXPIRES_IN` appears in `server/.env.example` but is not currently read by server code. The frontend has no configured `VITE_*` environment variables or API base URL in the checked-in source.

Use unique, strong production credentials and a randomly generated `JWT_SECRET` of at least 32 characters. Keep them in the deployment platform's secret storage, restrict access to the API runtime and migration operator, rotate them through a controlled change, and never reuse the local Compose password or the example JWT placeholder.

## PostgreSQL

Provision PostgreSQL separately for production. Require authenticated, encrypted connections where supported, limit network access to the API and authorized operators, and use a dedicated application role with only the privileges it needs. Keep database credentials in `DATABASE_URL` via secret storage.

`docker-compose.yml` defines PostgreSQL 16 with a local named volume, a published port, and a hard-coded development password. The README uses it for local development. Do not expose or reuse that service configuration for production.

## Database migrations

The current package script `npm run db:migrate` invokes `prisma migrate dev`; this is a development command and must not be used for production. The repository currently has no committed Prisma migration files, so it does not yet have a production migration history to apply. Do not deploy schema changes to a production database until migration files have been generated in development, reviewed, and committed.

Once committed migrations exist, generate the Prisma client and apply the committed migration history with Prisma's production deployment command from the repository root:

```sh
npm run db:generate
npx prisma migrate deploy --schema server/prisma/schema.prisma
```

The first command is a repository script. The second invokes the Prisma CLI dependency declared by `server/package.json`; it is not currently exposed as a package script. Run it only in a controlled migration step with production `DATABASE_URL` configured and after reviewing the migrations and backup. The command cannot provide a useful initial deployment today because this repository contains no migrations.

## Frontend build and serving

The frontend build command verified in `client/package.json` is:

```sh
npm run build -w client
```

It runs `vite build` and writes the static bundle to Vite's default `client/dist` output. Serve that output with the static-file capability of the deployment environment, and configure SPA fallback to `client/index.html` for client-side routes. No static web server or hosting configuration is included here. The root `npm run build` also runs the client build followed by the backend syntax check.

The client source currently has no API URL configuration. The displayed `/api-docs` link is not backed by a route in the current server. Confirm the intended production frontend/API routing before release; do not infer a separate API origin from this repository.

## Backend build and start

There is no separate backend compilation/bundle step. The root production validation/build command is:

```sh
npm run build
```

The server package's production start command is:

```sh
npm start -w server
```

This runs `node src/server.js`. Provide production environment variables to the process and ensure dependencies and the generated Prisma client are present in the runtime image/environment. `npm run dev -w server` uses nodemon and is for development; the root `npm run dev` starts both development servers and is not a production command.

## HTTPS

The Express server calls `app.listen` and contains no TLS certificate or HTTPS listener configuration. Provide HTTPS at the selected hosting ingress or reverse proxy, redirect HTTP to HTTPS there, and set `CLIENT_URL` to the browser-visible HTTPS frontend origin. No proxy or certificate setup is specified in this repository.

## Backups and restore readiness

The repository does not configure production backups. Configure automated PostgreSQL backups with the database operator or hosting environment, choose retention and recovery-point objectives appropriate to the service, restrict and encrypt backup access, and periodically verify restores into a separate environment. Take or confirm a current recoverable backup before applying a production migration. Keep backup storage and credentials separate from the application deployment.

## Logging, monitoring, and health checks

The server uses Morgan's `dev` format for HTTP request logs except when `NODE_ENV=test`. Prisma logs warnings and errors in development and errors otherwise. The error handler omits stack traces from responses in production. Send process output to the deployment environment's centralized log collection, restrict log access, and avoid recording secrets.

The server exposes `GET /api/health`, returning HTTP 200 and JSON with a healthy status, timestamp, and uptime. Configure the hosting environment to probe this path and alert on failed probes, process exits, sustained errors, and database connectivity issues. The health handler currently returns healthy without checking the database, so it confirms the HTTP process responds but does not prove PostgreSQL is available. No monitoring provider or alert policy is configured in the repository.

## Rollback

Prepare an application rollback artifact/version and verify a recent database backup before release. If verification fails, stop or roll back application traffic using the selected hosting environment's deployment controls, then restore the previous application version. Database migrations may not be safely reversible automatically; assess the specific migration before release and use a tested database restore or a reviewed forward-fix when schema rollback is unsafe. The repository defines no automatic rollback command or infrastructure, so document the operator-specific steps alongside the deployment environment.
