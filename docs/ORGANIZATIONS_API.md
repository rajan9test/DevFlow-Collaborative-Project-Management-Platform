# List my organizations

Send `GET /api/v1/organizations` with a Bearer access token. The response includes only
organizations with a membership for the authenticated user. Each item includes that user's
membership role. Items are ordered by organization ID.

```http
GET /api/v1/organizations?page=1&limit=1
Authorization: Bearer <access-token>
```

A successful request returns `200 OK`.

```json
{
  "success": true,
  "message": "Organizations fetched successfully",
  "data": {
    "items": [
      {
        "id": "95501a06-b1f1-44c3-b067-ed0b87422acb",
        "name": "Engineering",
        "slug": "engineering",
        "role": "MEMBER"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 1,
      "total": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
}
```

Pagination defaults to page 1 and 20 items per page, with a maximum of 100 items per
page. A user with zero memberships or a request beyond the last page receives `200 OK`
with an empty `items` array. Invalid pagination returns `400 Bad Request`. Missing or
invalid authentication, including tokens for missing or deactivated users, returns
`401 Unauthorized`.
