# Organization-scoped mention parsing API

## Endpoint

`POST /api/v1/organizations/:organizationId/mentions/parse`

A legacy `/api/organizations/:organizationId/mentions/parse` alias is also available.

The request requires a valid Bearer token and an active membership in the requested organization.
The organization membership is reloaded from the database by the shared authorization middleware;
the route parameter and any organization claim in the token are not sufficient by themselves.

## Request

```http
POST /api/v1/organizations/11111111-1111-4111-8111-111111111111/mentions/parse
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "text": "Hey @Alice, please sync with @carol.chen and @alice."
}
```

The body is strict and accepts only `text`. Text must be non-empty after trimming and no longer
than 5,000 characters. The original text is returned unchanged.

## Response

```json
{
  "success": true,
  "message": "Mentions parsed successfully",
  "data": {
    "originalText": "Hey @Alice, please sync with @carol.chen and @alice.",
    "mentions": [
      {
        "user": {
          "id": "user-id",
          "name": "Alice Johnson",
          "username": "alice"
        },
        "username": "alice",
        "occurrences": [
          { "raw": "@Alice", "start": 4, "end": 10 },
          { "raw": "@alice", "start": 45, "end": 51 }
        ]
      }
    ],
    "unresolvedUsernames": ["carol.chen"],
    "meta": {
      "totalParsedTokens": 3,
      "uniqueParsedUsernames": 2,
      "resolvedCount": 1
    }
  }
}
```

Offsets are zero-based string indices; `end` is exclusive. Duplicate mentions are grouped by
case-insensitive username while preserving every occurrence and its original spelling.

## Privacy and tenant isolation

User resolution always filters by membership in the authenticated organization and selects only
`id`, `name`, and `username`. Email addresses, password hashes, and users from other organizations
are never returned. A username belonging to another organization is indistinguishable from an
unknown username and appears only in `unresolvedUsernames`.

The endpoint parses text only. It does not create comments, send notifications, or deliver email.
Usernames are optional and unique; existing users need a username assigned before they can be
resolved by this endpoint.
