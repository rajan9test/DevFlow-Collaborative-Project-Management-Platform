# DevFlow work explanation

## Issue solved

**Issue #14 — [AUTH] Add password change endpoint**
https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues/14

The endpoint is:

```http
PATCH /api/users/me/password
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "currentPassword": "your-current-password",
  "newPassword": "your-new-password"
}
```

The server gets the user ID from the verified JWT, validates the request, checks the current password with bcrypt, rejects reuse of the current password, and saves a new bcrypt hash. The response never includes the password or hash. A conditional database update also prevents a concurrent password change from silently overwriting another one.

The new password must be at least 12 characters and no more than 72 UTF-8 bytes, matching bcrypt's input limit. See [the API details](docs/api/password-change.md).

## Verification

- `npm run db:generate`
- `npm run check`
- Eight password endpoint/service tests passed, including unauthorized requests, invalid payloads, wrong current password, password reuse, successful hashing, and concurrent updates.
- The frontend build and health endpoint were also verified while connecting the frontend to the backend health API.

## Current limitations

- The login API and login screen are not implemented here. Issue #10 is being worked on separately. Until a login flow is available, a user needs a valid JWT to call the password endpoint.
- Previously issued access tokens are not revoked by a password change; they remain valid until expiry. Session revocation belongs to the logout/session work.
- The JWT middleware in `server/src/middleware/auth.js` was added because the local app had no auth middleware. Coordinate with the contributor working on issue #11 and consolidate the middleware before submitting overlapping changes.
