# User registration API

## Endpoint

`POST /api/v1/auth/register`

The legacy `POST /api/auth/register` alias remains available during client migration.

## Request

```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "name": "Example User",
  "email": "example@example.com",
  "password": "StrongPassword123!"
}
```

- `name`: trimmed, 2–100 characters.
- `email`: valid email address, normalized to lowercase.
- `password`: at least 12 characters, including lowercase, uppercase, number, and symbol; maximum 128 characters and 72 UTF-8 bytes for bcrypt compatibility.
- Unknown properties are rejected. The password is never trimmed or otherwise normalized.

## Success

HTTP `201 Created` returns the public user fields only:

```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": {
      "id": "user-id",
      "name": "Example User",
      "email": "example@example.com",
      "createdAt": "2026-12-10T00:00:00.000Z",
      "updatedAt": "2026-12-10T00:00:00.000Z"
    }
  }
}
```

The password hash is never returned. Passwords are hashed with bcryptjs using 12 salt rounds.
The database unique constraint is the final duplicate-email guard, so concurrent registrations
cannot create duplicate accounts.

## Errors

- `400`: request validation failed.
- `409`: an account already exists for the normalized email address.
- `500`: unexpected persistence or server error.

Registration creates a user only. Organization creation and membership assignment are separate
flows and must not be inferred from client-supplied role or organization fields.
