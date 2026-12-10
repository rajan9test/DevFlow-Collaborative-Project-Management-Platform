# Release Guide

Use this checklist for a release of the current DevFlow repository. Hosting, CI, and release automation are not configured here, so deployment actions depend on the selected runtime environment.

## Pre-release checklist

- [ ] Confirm the change is reviewed and the release commit is identified.
- [ ] Confirm the target runtime uses Node.js 20+ and npm 10+ as listed in `README.md`.
- [ ] Confirm production values for `DATABASE_URL`, `JWT_SECRET` (at least 32 characters), `NODE_ENV=production`, `PORT` if needed, and `CLIENT_URL` are supplied securely.
- [ ] Confirm no `.env` file, password, token, or other secret is included in the release.
- [ ] Confirm the target frontend/API URLs and SPA routing are understood; the repository does not configure hosting or a frontend API base URL.

## Testing and validation

Run the repository's configured build and test commands from the repository root:

```sh
npm run build
npm test
```

`npm run build` builds the client and runs `node --check src/server.js` through the server `check` script. `npm test` invokes the workspace test scripts where present; the current server script is `node --test`, while the client defines no test script. These commands validate the checked-in code, not the external hosting environment.

## Database migration checks

- [ ] Inspect the Prisma schema change and review its operational impact.
- [ ] Confirm migration files exist under `server/prisma/migrations/`, are committed, and have been reviewed.
- [ ] Confirm a current database backup and a tested recovery plan.
- [ ] Plan a controlled migration step using production `DATABASE_URL`.
- [ ] Do not run `npm run db:migrate` in production: it runs `prisma migrate dev`.

There are no Prisma migration files in the repository at present. A production database migration cannot be released from this repository until migration files have been created in development, reviewed, and committed. After that prerequisite is met, the production apply command is:

```sh
npx prisma migrate deploy --schema server/prisma/schema.prisma
```

This uses the Prisma CLI dependency declared by the server package; it is not an existing npm script. Generate the Prisma client with the existing repository script when needed:

```sh
npm run db:generate
```

## Release preparation

- [ ] Build the frontend using `npm run build -w client` (or the root `npm run build` for build plus backend syntax check).
- [ ] Ensure the static output at `client/dist` is included in the frontend deployment artifact.
- [ ] Ensure the backend runtime has installed dependencies, a generated Prisma client, and the production environment configuration.
- [ ] Confirm HTTPS terminates at the configured hosting ingress or reverse proxy; TLS is not configured by the application.
- [ ] Record the release identifier, deployment operator, migration plan, and rollback version in the team's release record.

## Deployment checklist

- [ ] Confirm production PostgreSQL is reachable from the API and credentials are provided through secret storage.
- [ ] Confirm a recent recoverable backup before schema changes.
- [ ] Apply committed migrations in the controlled migration step, if applicable.
- [ ] Deploy the backend with `npm start -w server` as its start command and `NODE_ENV=production`.
- [ ] Deploy the built frontend from `client/dist` using the selected static hosting configuration.
- [ ] Confirm the configured `CLIENT_URL` matches the frontend origin and HTTPS is active.
- [ ] Confirm the runtime's logs and health probe are connected to operational monitoring.

The commands above describe repository commands and entry points; actual traffic switching, artifact handling, and migration orchestration depend on deployment infrastructure that this repository does not define.

## Post-deployment verification

- [ ] Request `GET /api/health` from the deployed API and confirm HTTP 200 with a healthy status.
- [ ] Load the deployed frontend over HTTPS and check browser and server logs for errors.
- [ ] Confirm API requests use the expected origin and pass the configured CORS policy.
- [ ] Review application logs, process status, health probe results, and database availability.
- [ ] Confirm backups remain enabled and the release is recorded.

The current health endpoint checks that the HTTP handler responds; it does not check database connectivity. Verify database availability separately through operational monitoring.

## Rollback checklist

- [ ] Identify the failed verification or impact and notify the release operators.
- [ ] Stop or roll back traffic using the deployment environment's controls; no rollback command is defined in this repository.
- [ ] Restore the previous application artifact/version.
- [ ] Assess whether the applied database migration is backward-compatible. Do not assume a schema rollback is safe.
- [ ] If required, restore from a verified backup using the database operator's tested recovery procedure, or apply a reviewed forward-fix.
- [ ] Recheck the frontend, `GET /api/health`, logs, and database availability.
- [ ] Record the rollback and follow-up actions.
