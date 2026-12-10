# Time Tracking API

Project members record time spent on tasks, either with a start/stop timer or by entering a
duration manually, and review per-task and per-project totals.

All endpoints are mounted under `/api/v1/organizations/:organizationId` and require a bearer
token. Responses use the standard `{ "success": true, "data": ... }` envelope.

## Access rules

| Action                            | Who may do it                                         |
| --------------------------------- | ----------------------------------------------------- |
| Start a timer, add a manual entry | Any member of the organization; the entry is theirs   |
| List entries, view totals         | Any member of the organization                        |
| Stop, edit, or delete an entry    | The entry's author, or an organization OWNER or ADMIN |

- Membership is read from the database for the `organizationId` in the URL. Organization claims
  in the JWT, body, or query are ignored.
- A task, project, or entry that belongs to a different organization responds `404`, so ids
  from other tenants are not disclosed.
- "Project membership" is organization membership; there is no separate project member list yet.

## Endpoints

| Method   | Path                                | Purpose                             | Success |
| -------- | ----------------------------------- | ----------------------------------- | ------- |
| `POST`   | `/tasks/:taskId/time-entries/start` | Start a timer                       | `201`   |
| `POST`   | `/time-entries/:entryId/stop`       | Stop a running timer                | `200`   |
| `POST`   | `/tasks/:taskId/time-entries`       | Add a manual entry                  | `201`   |
| `GET`    | `/tasks/:taskId/time-entries`       | List a task's entries, newest first | `200`   |
| `PATCH`  | `/time-entries/:entryId`            | Edit an entry                       | `200`   |
| `DELETE` | `/time-entries/:entryId`            | Delete an entry                     | `204`   |
| `GET`    | `/tasks/:taskId/time-summary`       | Total time on a task                | `200`   |
| `GET`    | `/projects/:projectId/time-summary` | Total time on a project, by task    | `200`   |

All ids are UUIDs.

### Start a timer

```http
POST /api/v1/organizations/{organizationId}/tasks/{taskId}/time-entries/start
Authorization: Bearer <token>
Content-Type: application/json

{"note":"Reviewing the login flow"}
```

The body is optional. The start time is the server's clock. Responds `409` if the user already
has a running timer on any task.

### Stop a timer

```http
POST /api/v1/organizations/{organizationId}/time-entries/{entryId}/stop
Authorization: Bearer <token>
```

The duration is computed by the server in whole seconds. Responds `409` if the timer is already
stopped. A timer that ran longer than 24 hours responds `400`; set its real duration with
`PATCH` instead.

### Add a manual entry

```http
POST /api/v1/organizations/{organizationId}/tasks/{taskId}/time-entries
Authorization: Bearer <token>
Content-Type: application/json

{"startedAt":"2026-12-09T09:00:00Z","durationSeconds":5400,"note":"Pairing session"}
```

`endedAt` is derived as `startedAt + durationSeconds`.

### Edit an entry

```http
PATCH /api/v1/organizations/{organizationId}/time-entries/{entryId}
Authorization: Bearer <token>
Content-Type: application/json

{"durationSeconds":1800}
```

Accepts any of `startedAt`, `durationSeconds`, and `note` (`null` clears the note). Changing the
start or duration recomputes `endedAt`. Setting a duration on a running timer finishes it.

### Entry shape

```json
{
  "id": "4f0c...",
  "taskId": "9a1e...",
  "userId": "c27b...",
  "startedAt": "2026-12-09T09:00:00.000Z",
  "endedAt": "2026-12-09T10:30:00.000Z",
  "durationSeconds": 5400,
  "note": "Pairing session",
  "createdAt": "2026-12-09T10:31:02.114Z",
  "updatedAt": "2026-12-09T10:31:02.114Z"
}
```

A running timer has `endedAt` and `durationSeconds` set to `null`.

### List entries

`GET /tasks/:taskId/time-entries?page=1&limit=20` returns `{ items, pagination }` as described in
[PAGINATION.md](PAGINATION.md).

### Totals

```json
{ "taskId": "9a1e...", "totalSeconds": 3600, "entryCount": 3 }
```

```json
{
  "projectId": "51d2...",
  "totalSeconds": 4500,
  "entryCount": 4,
  "tasks": [{ "taskId": "9a1e...", "totalSeconds": 3600, "entryCount": 3 }]
}
```

Totals are calculated in PostgreSQL and include finished entries only. Running timers are counted
once they stop.

## Validation

| Rule                                                    | Response |
| ------------------------------------------------------- | -------- |
| Ids are not UUIDs, or unknown fields are sent           | `400`    |
| `durationSeconds` is not a whole number from 1 to 86400 | `400`    |
| `startedAt` is not an ISO 8601 timestamp                | `400`    |
| The entry would end in the future                       | `400`    |
| The entry overlaps another entry by the same user       | `409`    |
| A second timer is started while one is running          | `409`    |

The database enforces the same rules with `CHECK` constraints and a `btree_gist` exclusion
constraint (`TimeEntry_no_overlap`) in migration `20261210120000_add_time_entries`. These hold
even for concurrent requests: when two starts race, one succeeds and the other receives `409`.

## Tests

- `server/test/time-entry.test.js`: unit tests with an injected database.
- `server/test/time-entry.integration.test.js`: HTTP and PostgreSQL tests covering concurrent
  timers, cross-tenant access, permissions, validation, and totals. They run only when
  `TEST_DATABASE_URL` points to a disposable database with migrations applied:

```sh
TEST_DATABASE_URL=postgresql://user:password@localhost:5432/devflow_test npm test -w server
```
