# Automated CI and quality workflows

DevFlow validates changes through two GitHub Actions workflows:

- `.github/workflows/ci.yml`: PostgreSQL-backed schema/migration validation, backend tests, frontend tests, and the client build.
- `.github/workflows/code-quality.yml`: Docker Compose validation, API/frontend Docker builds, lint, formatting checks, workspace tests, and the root build.

## Triggers and permissions

Both workflows run for pull requests targeting `main`. The CI workflow also runs on pushes to branches matching `feature/issue-*`; code-quality runs on pushes to `main`. Both grant read-only repository contents permission.

## CI workflow

The CI job starts a PostgreSQL 16 service and runs the following steps in order:

1. Check out the exact commit.
2. Set up Node.js 20 and restore npm's package-download cache.
3. Install the root npm workspaces and their dependencies.
4. Run `npm run check -w server` for the backend entrypoint syntax check.
5. Run `npm run db:validate -w server` against a placeholder PostgreSQL URL.
6. Generate the Prisma client.
7. Apply every committed migration to a clean PostgreSQL database using `prisma migrate deploy`.
8. Configure the test database URL and a test-only JWT secret.
9. Run backend tests with Node's built-in test runner.
10. Run frontend tests with Vitest, jsdom, and Testing Library.
11. Build the React/Vite client.

A failure in schema validation, clean migration deployment, backend tests, frontend tests, or the client build fails the job.

## Code-quality workflow

The quality job:

1. Installs workspace dependencies.
2. Validates Docker Compose configuration.
3. Builds the API production Docker image.
4. Builds the frontend production Docker image.
5. Runs ESLint across the repository.
6. Runs the repository's configured Prettier check.
7. Generates the Prisma client.
8. Runs `npm test` across workspaces.
9. Runs the root build (client build plus backend syntax check).

## Run the relevant checks locally

From the repository root:

```bash
npm install --no-audit --no-fund
npm run check -w server
npm run db:validate -w server
npm run db:generate -w server
npx prisma migrate deploy --schema server/prisma/schema.prisma
npm run test -w server
npm run test -w client
npm run build -w client
npm run lint
npm run format:check
```

For migration deployment, configure `DATABASE_URL` to a disposable local PostgreSQL database. Do not point local test commands at production data. The migration deployment step is intentionally tested against a clean database in CI so missing or non-additive migrations are caught before merge.

## Security and reliability

- The workflows do not require production secrets.
- The CI workflow uses a disposable PostgreSQL service and a test-only JWT secret.
- The production deployment guide documents release preflight separately; CI does not deploy to production.
- Attachment files are not committed to the repository. Tests use temporary storage directories.
- CSV import tests exercise all-or-nothing writes and idempotent retries with a fake transactional database.
- Comment and attachment tests verify tenant authorization and lifecycle rules.

## Related documentation

- [Deployment and release guide](DEPLOYMENT_AND_RELEASE_GUIDE.md)
- [Task import](TASK_IMPORT.md)
- [Task comments](COMMENTS.md)
- [Task attachments](ATTACHMENTS.md)
