# Project overview API

## Endpoints

- `GET /api/v1/projects/:projectId`
- `GET /api/v1/projects/:projectId/tasks`
- `GET /api/v1/projects/:projectId/milestones`
- `POST /api/v1/projects/:projectId/milestones`
- `GET /api/v1/projects/:projectId/milestones/:milestoneId`
- `PATCH /api/v1/projects/:projectId/milestones/:milestoneId`
- `DELETE /api/v1/projects/:projectId/milestones/:milestoneId`

Legacy `/api/projects/:projectId` and `/api/projects/:projectId/tasks` aliases remain available.
Milestone endpoints are also available under `/api/projects/:projectId/milestones`.
All listed endpoints require `Authorization: Bearer <access-token>` and a valid project UUID.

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
name; soft-deleted tasks are excluded. Milestones are managed through the dedicated endpoints
below; they are not embedded in the project overview response.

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

## Update project details

`PATCH /api/v1/organizations/:organizationId/projects/:projectId`

Requires a valid Bearer access token and current organization membership. The caller must be an
organization `OWNER` or `ADMIN`, or have a persisted `ProjectMember` record with role `MANAGER`
for this exact project. The project and current membership are resolved from the database inside
a serializable transaction; token organization and role claims are not trusted.

The request body must contain at least one field. Unknown and immutable fields are rejected.

| Field         | Type           | Rules                                             |
| ------------- | -------------- | ------------------------------------------------- |
| `name`        | string         | Trimmed, 1–120 characters                         |
| `description` | string or null | Trimmed, maximum 2,000 characters; null clears it |
| `status`      | enum           | `ACTIVE`, `ARCHIVED`, `ON_HOLD`, or `COMPLETED`   |

Example:

```http
PATCH /api/v1/organizations/11111111-1111-4111-8111-111111111111/projects/22222222-2222-4222-8222-222222222222
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Platform launch",
  "description": "Updated delivery plan",
  "status": "ON_HOLD"
}
```

Successful updates return the standard `{ success, message, data }` envelope. A caller outside
the project's organization receives `404 PROJECT_NOT_FOUND`; a current organization member
without update permission receives `403 FORBIDDEN`. Concurrent serializable conflicts return
`409 PROJECT_UPDATE_CONFLICT`.

## Project milestones

Milestones are scoped to a project and use the persisted `Milestone` model. The project must
belong to an organization where the authenticated user currently has a membership. A project
outside the user's organizations is concealed with `404 PROJECT_NOT_FOUND`. Any organization
member can read milestones. Creating, updating, or deleting a milestone requires organization
`OWNER` or `ADMIN`, or the project's `MANAGER`.

List responses are paginated with optional `page` (default `1`) and `limit` (default `20`, maximum
`100`) query parameters. The standard success envelope contains `data.items` and
`data.pagination`.

Create and update bodies accept these fields; unknown fields are rejected:

| Field         | Type           | Rules                                                                       |
| ------------- | -------------- | --------------------------------------------------------------------------- |
| `title`       | string         | Trimmed, 1–200 characters                                                   |
| `description` | string or null | Maximum 2,000 characters; null clears it                                    |
| `dueDate`     | string         | Required on create; valid `YYYY-MM-DD` date                                 |
| `status`      | enum           | `UPCOMING`, `IN_PROGRESS`, or `COMPLETED`; defaults to `UPCOMING` on create |

Example:

```http
POST /api/v1/projects/11111111-1111-4111-8111-111111111111/milestones
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "title": "Public beta",
  "description": "Complete the beta release checklist",
  "dueDate": "2027-03-15",
  "status": "IN_PROGRESS"
}
```

Update a milestone by supplying one or more mutable fields:

```http
PATCH /api/v1/projects/11111111-1111-4111-8111-111111111111/milestones/22222222-2222-4222-8222-222222222222
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "dueDate": "2027-03-20",
  "status": "COMPLETED"
}
```

Read the project milestones with `GET /api/v1/projects/:projectId/milestones?page=1&limit=20`,
or a single milestone with `GET /api/v1/projects/:projectId/milestones/:milestoneId`. Delete with
`DELETE /api/v1/projects/:projectId/milestones/:milestoneId`.

Successful create responses use HTTP `201` and return `data.milestone`. A single milestone read
or update returns `data.milestone`; delete returns `data.id` and `data.projectId`. Every operation
requires authentication. Invalid input returns `400` with the standard validation error envelope;
an organization member without milestone write permission receives `403 FORBIDDEN`; missing
milestones and milestones from a different project return `404 MILESTONE_NOT_FOUND`.

The existing milestone table is extended with a required `status` column defaulting to
`UPCOMING`. Existing rows receive that default. The project foreign key continues to cascade
milestone deletion when its project is deleted.
