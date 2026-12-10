# Shared API authentication contract

All protected Express routes must use the single middleware exported from
`server/src/middleware/require-auth.js`:

```js
import { requireAuth } from '../middleware/require-auth.js';
router.get('/protected-resource', requireAuth, controller);
```

## Token contract

- Header: `Authorization: Bearer <JWT>`
- Signing algorithm: HS256 only.
- `sub`: required canonical user ID; whitespace-only subjects are rejected.
- `exp`: required expiration claim.
- `orgId`: optional active-organization context only. It is not proof of
  authorization; every controller/service must re-check the user's membership
  and role in the database for the requested organization/resource.
- Signing secret: `JWT_SECRET`, validated centrally and required to contain
  at least 32 characters by the middleware.

## Request identity

After authentication, `req.user` has one shape:

```js
{
  id: string,
  name: string,
  email: string,
  organizationId?: string
}
```

The middleware reloads the user from the database on every request. Missing
users and users with `isActive === false` receive 401, so deactivation
invalidates existing tokens immediately. The `isActive` check is
forward-compatible with the account-deactivation schema migration in PR #88.

## Integration requirements

Feature PRs must not add their own JWT parsing, signature verification, user
lookup, or account-active checks. They must use this middleware and keep
resource-specific tenant membership and role checks in their services.

## Change password endpoint

`PATCH /api/v1/auth/password` requires a valid bearer token. The current
password is verified before the new password is hashed and stored. New
passwords must contain at least eight characters and cannot match the current
password.

Example request:

```http
PATCH /api/v1/auth/password
Authorization: Bearer <JWT>
Content-Type: application/json

{
  "currentPassword": "current-password",
  "newPassword": "a-different-password"
}
```

Successful response (`200`):

```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

Invalid input returns `400` with the shared validation response. A missing or
invalid bearer token returns `401`; an incorrect current password returns
`400`. Password hashes are never included in responses.
