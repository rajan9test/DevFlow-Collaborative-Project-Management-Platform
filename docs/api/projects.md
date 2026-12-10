# Project overview API

## Endpoints

- `GET /api/v1/projects/:projectId`
- `GET /api/v1/projects/:projectId/tasks`

Legacy `/api/projects/:projectId` and `/api/projects/:projectId/tasks` aliases remain available.
Both endpoints require `Authorization: Bearer <access-token>` and a valid project UUID.

The server derives access from the authenticated user's current membership in the project's
organization. Client-supplied organization IDs are not used to authorize reads. A missing project
and a project outside the caller's organizations both return the same `404 PROJECT_NOT_FOUND`
response.

## Responses

Project details return the standard success envelope with `data.project`:

```json
{
  "success": true,
  "message": "Project fetched successfully",
  "data": {
    "project": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Product launch",
      "description": "Prepare the product launch",
      "status": "ACTIVE",
      "organization": {
        "id": "22222222-2222-4222-8222-222222222222",
        "name": "Engineering"
      }
    }
  }
}
```

Task reads return paginated `data.items` and `data.pagination` (`page` and `limit` query
parameters are supported). Items include persisted task status, priority, due date, and assignee
name; soft-deleted tasks are excluded. The current overview API does not expose milestones, so
the client reports milestone tracking as unavailable rather than inventing entries.

```json
{
  "success": true,
  "message": "Project tasks fetched successfully",
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "limit": 100,
      "total": 0,
      "totalPages": 0,
      "hasNextPage": false,
      "hasPrevPage": false
    }
  }
}
```

## Errors

- `400`: invalid project UUID.
- `401`: missing or invalid access token.
- `404`: project does not exist or the caller is not a member of its organization.
- `500`: unexpected database or server failure.
