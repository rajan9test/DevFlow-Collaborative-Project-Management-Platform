# Task Status Workflow

DevFlow enforces explicit task workflow states and valid transitions on the server.

## Workflow states

| Status | Description |
| --- | --- |
| `TODO` | Task is created and waiting to be started (default). |
| `IN_PROGRESS` | Task is actively being worked on. |
| `IN_REVIEW` | Work is complete and awaiting review. |
| `BLOCKED` | Progress is blocked by an external dependency or issue. |
| `DONE` | Task is completed. |

## Allowed transitions

| From | Allowed target states |
| --- | --- |
| `TODO` | `IN_PROGRESS`, `BLOCKED` |
| `IN_PROGRESS` | `TODO`, `IN_REVIEW`, `BLOCKED`, `DONE` |
| `IN_REVIEW` | `IN_PROGRESS`, `BLOCKED`, `DONE` |
| `BLOCKED` | `TODO`, `IN_PROGRESS` |
| `DONE` | `IN_PROGRESS`, `IN_REVIEW` |

Sending the same status as the task's current status is idempotent and returns `200 OK` with the unchanged task.

## Endpoint

`PATCH /api/v1/tasks/:taskId/status`

Requires a valid `Authorization: Bearer <token>` header and active membership in the task's organization.

### Request example

```json
{
  "status": "IN_PROGRESS"
}
```

### Success response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "task": {
      "id": "11111111-1111-4111-8111-111111111111",
      "projectId": "55555555-5555-4555-8555-555555555555",
      "title": "Implement status endpoint",
      "status": "IN_PROGRESS"
    }
  }
}
```

### Error responses

- `400 Bad Request`: Invalid `taskId` UUID or unsupported `status` value.
- `401 Unauthorized`: Missing or invalid authentication token.
- `403 Forbidden`: Authenticated user is not a member of the task's organization.
- `404 Not Found`: Task does not exist.
- `409 Conflict`: Disallowed workflow transition (e.g., `TODO` → `DONE`).
