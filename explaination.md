# Explanation: Notification APIs (Issue #71)

## Issue being solved

Issue #71 asked for notification APIs that let an authenticated user:

- retrieve their notifications in pages;
- get the number of unread notifications; and
- mark one of their notifications as read.

The APIs must not expose another user's notifications or notifications from an organization the user no longer belongs to.

## What changed

- Added a `Notification` Prisma model with recipient, organization, type, title, optional message, read timestamp, and creation timestamp.
- Added only an additive PostgreSQL migration for the notification table, foreign keys, and indexes after the canonical `0_init` baseline.
- Reused the shared database-backed `requireAuth` middleware. It verifies HS256 tokens, reloads the user, and rejects missing or deactivated accounts.
- Added tests for pagination, authentication, unread counts, marking notifications read, and unauthorized access.
- Documented the API in the [README](./README.md#notifications-api).

The implementation is in [notifications.routes.js](./server/src/routes/notifications.routes.js), [require-auth.js](./server/src/middleware/require-auth.js), and [schema.prisma](./server/prisma/schema.prisma).

## API behavior

All endpoints require:

```http
Authorization: Bearer <JWT>
```

### List notifications

```http
GET /api/v1/notifications?page=1&limit=20
```

`page` starts at 1. `limit` defaults to 20 and must be between 1 and 100. The standard success envelope contains `success`, `message`, and `data`; `data` includes notification records and pagination metadata: `page`, `limit`, `total`, and `totalPages`. Results are ordered newest first.

### Count unread notifications

```http
GET /api/v1/notifications/unread-count
```

Returns the authenticated user's unread notification `count` in the standard success envelope's `data`.

### Mark a notification as read

```http
PATCH /api/v1/notifications/:id/read
```

Marks the selected notification as read. Repeating the request succeeds without changing an existing read timestamp. Missing, other-user, and no-longer-accessible notifications use the standard error envelope and return the same `404`.

The legacy `/api/notifications` routes remain available as aliases.

## Authorization and edge cases

- Every query is restricted to the authenticated user as recipient.
- A notification is visible or writable only while its recipient is a member of its organization.
- A missing notification and one owned by another user or an organization the user cannot access all return the same `404` response.
- Missing or invalid authentication returns `401`.
- Invalid pagination values and malformed notification IDs return `400`; page size is capped at 100 and excessively large offsets are rejected.
- Database errors are forwarded to the existing Express error handler.
- This repository validates access tokens but does not yet include login or token-issuing routes. A trusted authentication provider must issue compatible tokens.

## Running the migrations and tests

Configure `server/.env` with a reachable PostgreSQL `DATABASE_URL` and a strong `JWT_SECRET`, then run:

```powershell
npm run db:generate -w server
npx prisma migrate deploy --schema server/prisma/schema.prisma
npm test -w server
```

The focused notification tests are in [notifications.test.js](./server/test/notifications.test.js).
