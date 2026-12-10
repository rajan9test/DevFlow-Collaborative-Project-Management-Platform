# Organization details and safe settings API

## Endpoints

- `GET /api/v1/organizations/:organizationId`
- `PATCH /api/v1/organizations/:organizationId`

Legacy `/api/organizations/:organizationId` aliases remain available during migration.

Both endpoints require the shared Bearer-token authentication middleware. The service scopes every
organization query to a current membership for `req.user.id`. Cross-tenant and missing organizations
both return 404.

## Permissions

- Any organization member may read the organization details and safe settings.
- Only `OWNER` and `ADMIN` may update the organization name or settings.
- Membership and role are checked from the database; no client-supplied role or organization claim
  grants permission.

## Safe settings

The API exposes only these whitelisted keys:

| Setting | Type | Rules |
| --- | --- | --- |
| `description` | string or null | Trimmed, maximum 500 characters; null clears it |
| `timezone` | string | Valid IANA timezone, maximum 64 characters |
| `defaultProjectVisibility` | enum | `PRIVATE` or `ORGANIZATION` |
| `defaultTaskPriority` | enum | `LOW`, `MEDIUM`, `HIGH`, or `URGENT` |
| `allowMemberProjectCreate` | boolean | true or false |
| `allowMemberInvites` | boolean | true or false |
| `requireTaskDueDate` | boolean | true or false |

Unknown top-level properties and unknown settings keys are rejected. Partial settings updates merge
with existing safe settings. The server never returns unknown/private JSON settings.

## Update example

```http
PATCH /api/v1/organizations/11111111-1111-4111-8111-111111111111
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Acme Platform",
  "settings": {
    "timezone": "Asia/Kolkata",
    "allowMemberInvites": true
  }
}
```

Successful reads and updates return `{ success, message, data: { organization } }`. An update also
writes an `ORGANIZATION_UPDATED` audit record in the same database transaction. If the audit write
fails, the organization update rolls back.

## Errors

- 400: invalid UUID, empty payload, invalid setting, or unknown/mass-assignment field.
- 401: missing or invalid access token.
- 403: a non-owner/admin attempts to update settings.
- 404: organization does not exist or the caller is not a member.


## Remove an organization member

`DELETE /api/v1/organizations/:organizationId/members/:userId`

Requires a Bearer token. The caller must be a current `OWNER` or `ADMIN` in the
organization. Membership is looked up using both route IDs; a user from another
organization is never treated as a target member.

- An `ADMIN` may remove a non-owner member, but cannot remove an `OWNER`.
- An `OWNER` may remove another owner only when at least one owner remains.
- The membership deletion and `ORGANIZATION_MEMBER_REMOVED` audit event are
  committed in one serializable transaction.
- Invalid UUIDs return 400; missing target membership returns 404; insufficient
  permissions return 403; last-owner and concurrent-transaction conflicts return 409.

Example:

```http
DELETE /api/v1/organizations/11111111-1111-4111-8111-111111111111/members/22222222-2222-4222-8222-222222222222
Authorization: Bearer <access-token>
```

A successful response uses the standard `{ success, message, data }` envelope,
with `data.organizationId` and `data.userId`.
