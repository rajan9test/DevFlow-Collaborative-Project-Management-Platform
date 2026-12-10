# Change password

Changes the password for the authenticated user. The user ID is taken from the verified JWT and cannot be supplied in the request.

## Request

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

The new password must be at least 12 characters and no more than 72 UTF-8 bytes (the bcrypt input limit). The request accepts no extra fields.

## Success

`200 OK`

```json
{
  "success": true,
  "message": "Password changed successfully",
  "data": {
    "passwordChanged": true
  }
}
```

The response never contains the password or its hash.

## Errors

| Status | Message | Cause |
| --- | --- | --- |
| `400` | `Invalid password change request` | Missing fields, invalid new-password length, or unexpected fields |
| `400` | `Current password is incorrect` | Current password verification failed |
| `400` | `New password must be different from the current password` | New password matches the current password |
| `401` | `Authentication required` | Missing, malformed, expired, invalid, or unknown-user token |
| `409` | `Password changed before this request completed; please try again` | A concurrent password change updated the credential first |

Only the existing password can be checked for reuse; the application does not maintain password history.

This endpoint does not revoke previously issued access tokens. They remain valid until expiry; session revocation belongs to the logout/session strategy.
