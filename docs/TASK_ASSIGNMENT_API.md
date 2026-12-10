# Task assignment API

## Endpoints

Use the versioned API:

- `PATCH /api/v1/tasks/:taskId/assignee`
- `PATCH /api/v1/projects/:projectId/tasks/:taskId/assignee`

Both endpoints require a Bearer access token.

## Request

Assign a task to an organization member:

```http
PATCH /api/v1/tasks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/assignee
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "assigneeId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
}
```

Set `assigneeId` to `null` to unassign the task:

```json
{
  "assigneeId": null
}
```

The body is strict: additional fields are rejected. The assignee ID must be a valid UUID or null.

## Authorization and tenant isolation

The server loads the task and its persisted project, then derives the organization from that project. The authenticated actor must be a current member of that organization. A non-null assignee must also be an active member of the same organization. A membership in another organization cannot be used to assign the task.

The client cannot select the organization used for authorization. Project-scoped requests must identify the task's actual project. Deleted tasks and tasks in archived projects cannot be assigned.

The current schema models project eligibility through organization membership; it does not define a separate project-membership relation.

## Success response

A successful request returns HTTP 200 using the standard success envelope:

```json
{
  "success": true,
  "message": "Task assigned successfully",
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "projectId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    "assigneeId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "updatedAt": "2026-12-10T12:00:00.000Z",
    "organizationId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
  }
}
```

Use `Task unassigned successfully` when `assigneeId` is null.

## Errors

- 400: malformed UUID or unexpected request fields.
- 401: missing authenticated actor.
- 403: actor is not a member of the task organization.
- 404: task does not exist, is deleted, or does not belong to the project in the route.
- 409: project is archived.
- 422: assignee is not an active member of the task organization.
