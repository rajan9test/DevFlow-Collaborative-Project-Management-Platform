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

## Current-user profile

`GET /api/v1/users/me` returns the profile for the authenticated account.
Send a Bearer token and omit query parameters and body fields.

```http
GET /api/v1/users/me HTTP/1.1
Authorization: Bearer <access-token>
```

A successful request returns `200 OK` with `Cache-Control: no-store`.

```json
{
  "success": true,
  "message": "Current user profile retrieved",
  "data": {
    "id": "user-123",
    "name": "DevFlow User",
    "email": "user@example.com"
  }
}
```

A request without a token returns `401 Unauthorized`.

```json
{
  "success": false,
  "code": "UNAUTHENTICATED",
  "message": "Authentication required"
}
```

Invalid or expired tokens and tokens for missing or deactivated accounts also
return `401`. An authenticated request containing unexpected query or body
fields returns `400` with the shared validation error format.
