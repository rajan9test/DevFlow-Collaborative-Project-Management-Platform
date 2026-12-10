# Prisma migration policy

## One baseline

The repository's initial schema is defined by `server/prisma/migrations/0_init`.
Do not add another migration that creates the existing `User`,
`Organization`, `Membership`, `Project`, or `Task` tables.

After the baseline, every feature must add a timestamped incremental migration
containing only its own schema changes. Examples include adding a column,
creating a feature table, or adding an index/constraint.

## Creating a feature migration

From the repository root, with a local PostgreSQL database configured:

```sh
npm run db:migrate
```

Review the generated SQL under `server/prisma/migrations`. Commit both the
updated `schema.prisma` and the migration directory. Never edit an already
applied migration; add a new migration to correct it.

## Validation

The CI workflow starts a disposable PostgreSQL service, generates Prisma
Client, and runs `prisma migrate deploy` against an empty database before
the backend tests. A migration PR must pass that step.

## Existing data

The baseline is for new databases. Do not use it to recreate or reset an
existing production database. For an existing database, use Prisma's
`migrate resolve --applied 0_init` only after verifying that the live schema
matches the baseline exactly and following a reviewed production migration
plan. Never run `migrate reset` against production data.
