# Account deactivation

Lets an authenticated user deactivate **their own** account after explicit confirmation.

## Endpoint

`POST /api/v1/users/me/deactivate`

Following the versioned route convention, the legacy alias `POST /api/users/me/deactivate` is also mounted.

The target account is always the one identified by the access token. There is no way to pass a user id.

### Headers

| Header          | Value                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Authorization` | `Bearer <access token>`: an HS256 JWT with `sub` (user id) and `exp`, per the [shared authentication contract](../architecture/authentication-contract.md) |
| `Content-Type`  | `application/json`                                                                                                                                         |

### Request body

```json
{ "confirmation": "DEACTIVATE" }
```

| Field          | Type   | Rules                                                                           |
| -------------- | ------ | ------------------------------------------------------------------------------- |
| `confirmation` | string | Required. Must be exactly `DEACTIVATE` (case-sensitive, no surrounding spaces). |

Unknown fields are rejected.

### Success: `200 OK`

```json
{
  "success": true,
  "message": "Account deactivated",
  "data": {
    "user": { "id": "5dc4ebc6-…", "isActive": false, "deactivatedAt": "2026-12-10T04:35:38.361Z" },
    "membershipsRemoved": 1,
    "tasksUnassigned": 1
  }
}
```

### Errors

Errors use the shared error-handler contract: `{ "success": false, "message": string, "requestId": string }`. Outside production a `stack` is also included. Validation errors (400) use the shared `validateRequest` format with an `errors` array. The 401 response from the shared `requireAuth` adds `"code": "UNAUTHENTICATED"`.

| Status | Error               | When                                                                                                                                                                                                  |
| ------ | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | validation          | Missing or incorrect `confirmation`, or unknown fields: `{ success: false, message: "Validation failed", errors: [{ field: "body.confirmation", message, code }] }`. Malformed JSON also returns 400. |
| 401    | `UNAUTHENTICATED`   | No/invalid/expired token, token without `sub` or `exp`, the user no longer exists, or the account is deactivated (message `This account has been deactivated`; the client should sign the user out).  |
| 409    | sole owner          | The user is the only `OWNER` of an organization that still has other members. The message names those organizations. Nothing is changed.                                                              |
| 409    | already deactivated | A concurrent request deactivated the account first.                                                                                                                                                   |
| 409    | concurrent update   | The transaction kept conflicting with concurrent changes (3 attempts). Nothing is changed; the client may retry.                                                                                      |

Inside the service each error also carries a machine-readable `code` (`SOLE_OWNER`, `ALREADY_DEACTIVATED`, `CONCURRENT_UPDATE`, `USER_NOT_FOUND`). The `SOLE_OWNER` error also carries `details.organizations`. The shared error handler includes these trusted fields in the response (and includes a redacted `stack` outside production), consistent with `sendError`.

Example `409`:

```json
{
  "success": false,
  "message": "Transfer ownership of these organizations before deactivating your account: Demo Org",
  "code": "SOLE_OWNER",
  "requestId": "3f1c2a9e-…",
  "details": { "organizations": [{ "id": "…", "name": "Demo Org" }] }
}
```

## Behaviour

All steps run in a single Prisma interactive transaction with `Serializable` isolation. If any step fails, nothing is changed.

1. **User:** `isActive` is set to `false` and `deactivatedAt` to the current time. The row is not deleted, so authored content and history stay intact.
2. **Ownership guard:** if the user is the only `OWNER` of an organization with other members, the transaction is rolled back with `409 SOLE_OWNER`. Ownership must be transferred first (issue #28). A user who is the only member of an organization may deactivate. That organization is then left with no members.
3. **Assigned tasks:** tasks assigned to the user that are not `DONE` and not soft-deleted (`deletedAt = null`), inside the user's own organizations, are unassigned (`assigneeId = null`) so the team can reassign them. Task history is preserved: `DONE` tasks and soft-deleted tasks keep their assignee, and tasks the user created keep `creatorId`.
4. **Memberships:** all of the user's organization memberships are deleted, revoking access to every organization. Reactivation (not part of this feature) would require new invitations.

### Concurrency

The transaction uses PostgreSQL `Serializable` isolation. If two co-owners of the same organization deactivate at the same time, each would see the other as a remaining owner. PostgreSQL detects this conflict and aborts one of the transactions (Prisma error `P2034`).

The service retries an aborted transaction up to 3 times, with a short randomized back-off. The retry sees the committed state, so the second co-owner receives `409 SOLE_OWNER` and the organization keeps an owner. Business-rule errors and unexpected errors are not retried. If every attempt conflicts, the response is `409 CONCURRENT_UPDATE`.

### Access after deactivation

The shared `requireAuth` middleware (`server/src/middleware/require-auth.js`) loads the user from the database on every request and rejects accounts with `isActive === false` with `401`. Existing tokens therefore stop working immediately, without waiting for expiry. This feature adds no authentication code of its own. `createUserRouter({ db })` builds the shared `createRequireAuth({ db })` and the controller with the same database client, so tests can inject one.

### Tenant isolation

- The user id comes only from the verified token.
- Task and membership updates are filtered by the organizations the user belongs to.
- The response contains only the user's own id and counts. The sole-owner error names only organizations the user is a member of.

## Database migration

This feature needs `User.isActive` (default `true`) and `User.deactivatedAt`. They come from the canonical migration history in #130: `0_init` followed by `20261210052246_add_user_deactivation`. This PR adds no migration of its own.

```sql
ALTER TABLE "User"
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
```

Existing users get `isActive = true`. Apply migrations with `npm run db:migrate` in development or `npx prisma migrate deploy` in CI/production. For the policy, including existing databases, see [docs/architecture/database-migrations.md](../architecture/database-migrations.md).

## Notes for related issues

- **#10 Login:** must refuse users with `isActive = false`.
- **Authentication:** this feature relies on the shared middleware from #128 (`server/src/middleware/require-auth.js`), which keeps the database `isActive` check.
- **#19 User directory and member lists:** should exclude inactive users.

## Known limitations

- Confirmation is a typed phrase. Once password hashing exists (#9/#14), re-entering the current password would be a stronger confirmation.

## Tests

```bash
npm test -w server                  # API tests (in-memory database, always run)

# Optional: real PostgreSQL integration tests
docker exec devflow-postgres createdb -U devflow devflow_test
export TEST_DATABASE_URL="postgresql://devflow:devflow_local_password@localhost:5432/devflow_test?schema=public"
(cd server && DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy)
TEST_DATABASE_URL="$TEST_DATABASE_URL" npm test -w server
```
