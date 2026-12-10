# API response contract

All API endpoints use a consistent JSON envelope.

## Success

```json
{
  "success": true,
  "message": "Request successful",
  "data": null
}
```

- HTTP status is 2xx (for example, 200, 201, or 202).
- `message` is a short human-readable result.
- `data` is the endpoint payload; command-style endpoints use `null`.

## Error

```json
{
  "success": false,
  "message": "Validation failed",
  "requestId": "trace-id",
  "errors": [
    { "field": "email", "message": "Invalid email" }
  ]
}
```

- HTTP status is 4xx or 5xx.
- `requestId` is included when request correlation middleware has assigned one.
- `errors` is optional and reserved for safe validation details.
- Development-only stack traces may be included by the central error handler. Production 5xx
  responses use a generic message and never expose stack traces.

## Server helpers

Use `sendSuccess(res, { statusCode, message, data })` for successful controller responses and
`sendError(res, { statusCode, message, requestId, errors })` for errors that are returned directly.
For unexpected failures, call `next(error)`; the central error handler logs sanitized metadata and
uses `sendError` to produce the response.

The 404 handler and health/root endpoints use the same helpers. Existing feature controllers may
migrate incrementally, but must preserve the same envelope shape.
