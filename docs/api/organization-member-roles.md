# Organization member role changes

## Endpoint

`PATCH /api/v1/organizations/:organizationId/members/:memberId/role`

The legacy alias is also available at `PATCH /api/organizations/:organizationId/members/:memberId/role`.

Request body:

```json
{ "role": "ADMIN" }
```

Allowed roles are `OWNER`, `ADMIN`, and `MEMBER`. Unknown fields and invalid UUIDs are rejected by the shared request validator.

## Authorization and consistency

- The actor identity comes only from the shared JWT middleware (`req.user.id`).
- Only an `OWNER` membership in the requested organization can change roles.
- The target membership is looked up by both membership ID and organization ID.
- The final organization owner cannot be demoted.
- The authorization check, target lookup, owner count, and update run in one Prisma serializable transaction.
- A serialization conflict is returned as HTTP 409 so the caller can retry.

## Responses

A successful response returns the updated membership in `data.membership`. Invalid input returns 400, missing/invalid authentication returns 401, non-owners return 403, missing or cross-organization targets return 404, and final-owner/concurrency conflicts return 409.
