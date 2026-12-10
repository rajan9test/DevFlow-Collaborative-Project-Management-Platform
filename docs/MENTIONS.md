# @Mention Parsing API (Issue #62)

## Feature Overview

DevFlow supports extracting `@username` mentions from comment text and resolving them against authorized members of the active organization.

- Parses single, multiple, and duplicate `@username` mentions from comment text.
- Normalizes `@username` matching case-insensitively while preserving the original `username` stored on the user record and preserving `originalText` verbatim.
- Deduplicates repeated mentions of the same user while recording every occurrence offset (`raw`, `start`, `end`).
- Handles surrounding punctuation (such as commas, periods, quotes, parentheses, colons, semicolons, exclamation/question marks, and possessives like `@alice's`).
- Ignores email addresses (e.g., `alice@example.com`), URL handles (e.g., `https://example.com/@alice`), and malformed `@` tokens (e.g., `@`, `@@alice`, `@alice@bob`, `@alice..bob`, `@-alice`, `@_alice`, or overlong handles).

> **Scope note:** Notifications, notification delivery preferences, email alerts, and comment storage/management (creating, editing, or deleting comments) are **not** part of Issue #62.

---

## Setup & Migration Requirements

1. Ensure server environment variables are configured according to [`docs/ENVIRONMENT.md`](./ENVIRONMENT.md), including `DATABASE_URL` and `JWT_SECRET` (minimum 32 characters).
2. Issue #62 adds a nullable unique `username` field (`String? @unique`) to the `User` model in [`server/prisma/schema.prisma`](../server/prisma/schema.prisma) and includes Prisma migrations under [`server/prisma/migrations/`](../server/prisma/migrations/):
   - `20261210000001_init`: baseline schema (`User`, `Organization`, `Membership`, `Project`, `Task`).
   - `20261210000002_add_user_username`: adds `"username" TEXT` and unique index `"User_username_key"` on `"User"`.
3. Generate the Prisma client and apply migrations against a running PostgreSQL instance:
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
   For production or CI deployments against an existing database:
   ```bash
   npx --workspace server prisma migrate deploy
   ```
   *(If your existing database already had tables created via `prisma db push` without `_prisma_migrations`, baseline `20261210000001_init` with `prisma migrate resolve --applied 20261210000001_init` before applying `20261210000002_add_user_username`.)*

---

## Authentication Requirements

Every request must include a valid HS256 Bearer JWT signed with `JWT_SECRET`:

```http
Authorization: Bearer <jwt>
```

- The token must include a valid user subject (`sub` or `userId`) matching an existing `User` record.
- Missing, malformed, tampered, or expired tokens are rejected with `401 Unauthorized`.
- If the JWT contains an optional `organizationId` claim, it must match the `:organizationId` route parameter; otherwise the request is rejected with `403 Forbidden`.

---

## Organization Isolation Behavior

- Organization context is derived exclusively from the validated `:organizationId` route parameter and verified server-side against the authenticated user's `Membership` record (`userId` + `organizationId`).
- Requests targeting an organization the authenticated user does not belong to (or a non-existent organization UUID) are rejected with `403 Forbidden`.
- Supplying `organizationId` (or any unrecognized field) inside the JSON request body is rejected with `400 Bad Request`.
- Database user resolution queries always filter by `memberships: { some: { organizationId } }` and project only safe fields (`id`, `name`, `username`). `email`, `passwordHash`, and users from other organizations are never selected or exposed.
- Usernames belonging to users in other organizations are treated identically to nonexistent usernames (placed in `unresolvedUsernames` and omitted from `mentions`), so the API never leaks whether an external user exists.

---

## API Endpoint & Request Format

### `POST /api/organizations/:organizationId/mentions/parse`

**Path Parameters**
- `organizationId` (required, UUID): Target organization ID that the authenticated user belongs to.

**Request Body (`application/json`, strict object)**
- `text` (required, string): Non-empty comment text, maximum `5000` characters. Whitespace-only strings are rejected, while leading/trailing whitespace in non-empty text is preserved verbatim.

**Example Request**
```http
POST /api/organizations/11111111-1111-4111-8111-111111111111/mentions/parse HTTP/1.1
Authorization: Bearer <jwt>
Content-Type: application/json

{
  "text": "Hey @Alice, please sync with @carol.chen and @alice. Email support@devflow.dev if needed."
}
```

---

## Response Format

### `200 OK`

```json
{
  "success": true,
  "message": "Mentions parsed successfully",
  "data": {
    "originalText": "Hey @Alice, please sync with @carol.chen and @alice. Email support@devflow.dev if needed.",
    "mentions": [
      {
        "user": {
          "id": "aaaa1111-1111-4111-8111-111111111111",
          "name": "Alice Johnson",
          "username": "alice"
        },
        "username": "alice",
        "occurrences": [
          { "raw": "@Alice", "start": 4, "end": 10 },
          { "raw": "@alice", "start": 45, "end": 51 }
        ]
      },
      {
        "user": {
          "id": "cccc3333-3333-4333-8333-333333333333",
          "name": "Carol Chen",
          "username": "Carol.Chen"
        },
        "username": "Carol.Chen",
        "occurrences": [
          { "raw": "@carol.chen", "start": 29, "end": 40 }
        ]
      }
    ],
    "unresolvedUsernames": [],
    "meta": {
      "totalParsedTokens": 3,
      "uniqueParsedUsernames": 2,
      "resolvedCount": 2
    }
  }
}
```

---

## Validation & Error Cases

| Status | Cause | Example Response |
| --- | --- | --- |
| `400 Bad Request` | Invalid `:organizationId` UUID | `{ "success": false, "message": "Invalid route parameters", "errors": [{ "path": "organizationId", "message": "Invalid organization ID" }] }` |
| `400 Bad Request` | Missing, empty, whitespace-only, non-string, or > 5000 char `text` | `{ "success": false, "message": "Validation failed", "errors": [{ "path": "text", "message": "Comment text cannot be empty" }] }` |
| `400 Bad Request` | Unexpected body field (e.g. `organizationId` in body) | `{ "success": false, "message": "Validation failed", "errors": [{ "path": "request", "message": "Unexpected fields in request body; organization context cannot be supplied in the body" }] }` |
| `401 Unauthorized` | Missing, malformed, tampered, or expired Bearer JWT, or user not found | `{ "success": false, "message": "Authentication required" }` |
| `403 Forbidden` | User is not a member of `:organizationId`, organization does not exist, or token org claim mismatches | `{ "success": false, "message": "You do not have access to this organization" }` |
