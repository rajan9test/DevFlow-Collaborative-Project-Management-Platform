# JWT Authentication Middleware (Issue #11)

## Purpose

The `authenticate` middleware enforces server-side JWT authentication for protected Express routes in the DevFlow backend (`Route → Middleware → Controller → Service → Prisma`). It reads a Bearer token from the `Authorization` header, cryptographically verifies the token signature and claims, attaches a minimal authenticated identity to `req.user`, and blocks unauthenticated requests from reaching protected controllers.

- **File location:** `server/src/middleware/auth.js`
- **Exported middleware:** `authenticate` (named ES module export)
- **Test file:** `server/src/middleware/auth.test.js`
- **Runtime dependency:** `jose` (`^6.3.1` declared in `server/package.json`)

## MVC Integration and Student Reuse

Other contributors can apply `authenticate` directly between Express route definitions and controllers.

> **Note:** The route below is an **illustrative example only** and is not an existing production endpoint. Public endpoints such as `/api/health` remain unauthenticated.

```javascript
import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { getProtectedResource } from '../controllers/example.controller.js';

const router = Router();

// Illustrative usage only (not an active production endpoint)
router.get('/protected-resource', authenticate, getProtectedResource);

export default router;
```

**Execution path:**

`Express Route → authenticate (Middleware) → Controller → Service → Prisma`

- If authentication succeeds, `req.user` is set to `{ id }` and `next()` passes control to the controller.
- If authentication fails, `authenticate` responds immediately with HTTP `401 Unauthorized` and the controller is never executed.

## Expected Authorization Header

Protected requests must pass an HTTP `Authorization` header using the Bearer authentication scheme:

```http
Authorization: Bearer <jwt-token>
```

Parsing rules (aligned with RFC 6750 Section 2.1):

- Scheme matching is case-insensitive (`Bearer`, `bearer`, etc.).
- One or more ASCII spaces (`0x20`, `1*SP`) are permitted between the scheme and the token.
- Exactly one token credential must be provided.
- Missing headers, empty values, non-string header values, unsupported schemes (e.g., `Basic`), tabs between scheme and token, extra space-separated credentials, and embedded whitespace inside tokens are rejected with HTTP `401`.
- Tokens are read exclusively from `req.headers.authorization` (never from query parameters or cookies).

## JWT Contract & Token-Generation Independence

### Official Requirements vs. Provisional Contract

- **Official issue #11 requirements:** Read Bearer token, verify signature/expiry, attach minimal user identity to `req`, return `401` for missing/malformed/expired/invalid tokens, follow `Route → Middleware → Controller → Service → Prisma`, validate untrusted input, return the shared `{ success: false, message }` format, and never expose password hashes, reset tokens, or JWT secrets.
- **Provisional contract decisions (pending alignment with issue #10):** Because login and token issuance (issue #10) are implemented separately, the middleware enforces the following explicit contract without assuming or importing any token-issuance implementation:

| Parameter | Requirement |
|---|---|
| Signing algorithm | `HS256` (enforced via explicit allowlist; `none` and other algorithms are rejected) |
| Signing secret | `process.env.JWT_SECRET` (UTF-8 encoded, minimum 32 characters, matching `server/src/config/env.js`) |
| Required identity claim (`sub`) | Valid UUID string corresponding to Prisma `User.id` |
| Required expiration claim (`exp`) | Finite numeric Unix timestamp (seconds); expired tokens are rejected |
| Optional `nbf` claim | Enforced when present; tokens with a future `nbf` are rejected |
| Optional `iat` claim | Permitted when present, not required |

### Token-Generation Library Independence

`authenticate` verifies standard RFC 7519 / RFC 7515 `HS256` JWTs using `jose` (`jwtVerify`). Any standards-compliant JWT producer (such as `jsonwebtoken`, `jose`, or `node:crypto`) that signs with `HS256`, `JWT_SECRET`, a UUID `sub` claim, and a numeric `exp` claim is compatible without coupling issue #11 to issue #10's internals.

## Minimal `req.user` Structure

Upon successful verification, `authenticate` attaches only:

```javascript
req.user = {
  id: verifiedSubject // UUID string from payload.sub
};
```

Extra claims (such as `email`, `role`, `iat`, `exp`, or unexpected sensitive fields) are never copied onto `req.user`. Downstream controllers and services should query Prisma using `req.user.id`.

## HTTP 401 and HTTP 500 Behavior

### Client Authentication Failures (HTTP 401)

When credentials are missing, malformed, expired, or fail cryptographic/claim validation, `authenticate` terminates the request with HTTP `401 Unauthorized`, sets `WWW-Authenticate`, and returns the shared `{ success: false, message }` JSON format without stack traces or sensitive values:

- Missing or empty `Authorization` header → `WWW-Authenticate: Bearer`, message `"Authentication required"`
- Non-string `Authorization` header → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Invalid authorization header"`
- Missing token after `Bearer` → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Authentication token is required"`
- Unsupported scheme → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Unsupported authentication scheme"`
- Malformed header format / extra credentials → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Invalid authorization header format"`
- Expired JWT (`JWTExpired`) → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Authentication token has expired"`
- Other client JWT validation failures (`JWTClaimValidationFailed`, `JWSSignatureVerificationFailed`, `JOSEAlgNotAllowed`, `JWSInvalid`, `JWTInvalid`, `JOSENotSupported`, or Zod payload validation failure) → `WWW-Authenticate: Bearer error="invalid_token"`, message `"Invalid authentication token"`

### Server Configuration and Internal Failures (HTTP 500)

- `process.env.JWT_SECRET` missing or shorter than 32 characters → forwards a sanitized `Error("Authentication service is not configured")` (`statusCode = 500`) to `next(err)`.
- Unexpected non-client errors during verification → forwards a sanitized `Error("Authentication failed due to an internal server error")` (`statusCode = 500`) to `next(err)`.

These errors are handled by the existing global `errorHandler` without exposing `JWT_SECRET` or raw tokens.

## Request and Response Examples

### 1. Authenticated Request (Illustrative)

```http
GET /api/protected-resource HTTP/1.1
Host: localhost:5000
Authorization: Bearer <valid-hs256-jwt>
```

`authenticate` sets `req.user = { id: "<user-uuid>" }` and invokes `next()`, allowing the controller to process the request and return the endpoint's response.

### 2. Missing Authorization Header

**Request:**

```http
GET /api/protected-resource HTTP/1.1
Host: localhost:5000
```

**Response:**

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json

{
  "success": false,
  "message": "Authentication required"
}
```

### 3. Expired Token

**Request:**

```http
GET /api/protected-resource HTTP/1.1
Host: localhost:5000
Authorization: Bearer <expired-jwt>
```

**Response:**

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer error="invalid_token"
Content-Type: application/json

{
  "success": false,
  "message": "Authentication token has expired"
}
```

### 4. Malformed or Invalid Token

**Request:**

```http
GET /api/protected-resource HTTP/1.1
Host: localhost:5000
Authorization: Bearer <malformed-or-invalid-jwt>
```

**Response:**

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer error="invalid_token"
Content-Type: application/json

{
  "success": false,
  "message": "Invalid authentication token"
}
```

## Authentication vs. Resource-Level Authorization

- **Authentication (Issue #11):** Verifies caller identity from the Bearer JWT and attaches `req.user.id`, blocking unauthenticated requests from reaching protected controllers.
- **Authorization (Business Modules):** Enforcing organization membership, RBAC (`Membership.role`), project permissions, and resource ownership belongs in business-module middleware, controllers, or services—not inside `authenticate`.

## Security Considerations

- Algorithm allowlisting (`algorithms: ['HS256']`) prevents `alg: "none"` and algorithm-confusion attacks.
- Cryptographic signature verification precedes Zod schema validation (`sub` as UUID, `exp` as finite number).
- Client token validation errors are distinguished explicitly from internal server errors so unexpected failures are not misclassified as `401`.
- Raw tokens, secrets, password hashes, and reset tokens are never logged, attached to `req.user`, or returned in HTTP responses.
- All asynchronous verification paths are wrapped in `try/catch` to avoid unhandled promise rejections under Express 4.

## Running Tests and Checks

From the repository root:

```bash
npm run check -w server
node --check server/src/middleware/auth.js
node --check server/src/middleware/auth.test.js
npm run test -w server
```

Tests run via Node's built-in test runner (`node --test`) using synthetic UUIDs, test-only secrets, `node:crypto` interoperability tokens, and a temporary in-test Express app—no live PostgreSQL database or `server/.env` file is required.
