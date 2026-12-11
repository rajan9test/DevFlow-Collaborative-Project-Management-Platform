# Project & Task API Integration Tests

[`server/tests/project-task-api.integration.test.js`](../server/tests/project-task-api.integration.test.js)
drives the real Express app (`server/src/app.js`) over HTTP against PostgreSQL. It covers
CRUD, validation, authentication, role permissions and tenant isolation for the project and
task endpoints under `/api/v1`.

## Running the tests

The file is part of the normal server test run:

```bash
npm run test -w server
```

Without `TEST_DATABASE_URL`, only the authentication suite runs. It needs no database because
requests without a valid token are rejected before Prisma is used. The PostgreSQL suite is
reported as skipped.

To run everything locally:

```bash
# 1. Create a separate database for tests (never point tests at data you care about)
createdb devflow_test        # or: docker exec devflow-postgres createdb -U devflow devflow_test

# 2. Apply the migrations to it
export TEST_DATABASE_URL="postgresql://devflow:devflow_local_password@localhost:5432/devflow_test?schema=public"
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy --schema server/prisma/schema.prisma

# 3. Run the server tests
npm run test -w server
```

CI already starts PostgreSQL, applies the migrations and sets `TEST_DATABASE_URL`, so the
full suite runs on every pull request.

Each run creates its own users (emails ending in `@issue77.test`), two organizations, projects
and tasks with random ids. It deletes all of them afterwards, so a test database can be reused.

## Endpoints covered

| Method | Path | Allowed |
| --- | --- | --- |
| `POST` | `/api/v1/projects` | Any member of `organizationId` |
| `GET` | `/api/v1/organizations/:organizationId/projects` | Any member |
| `GET` | `/api/v1/organizations/:organizationId/projects/:projectId` | Any member |
| `PATCH` | `/api/v1/organizations/:organizationId/projects/:projectId` | `OWNER`, `ADMIN`, or the project `MANAGER` |
| `GET` | `/api/v1/projects/:projectId` | Any member of the project's organization |
| `GET` | `/api/v1/projects/:projectId/tasks` | Any member |
| `POST` | `/api/v1/projects/:projectId/tasks` | Any member |
| `PATCH` | `/api/v1/tasks/:taskId/status` | Any member |
| `PATCH` | `/api/v1/tasks/:taskId/assignee` | Any member |
| `DELETE` | `/api/v1/tasks/:taskId` | Task creator, `OWNER` or `ADMIN` |

The API has no project delete endpoint and no general task edit (`PATCH /tasks/:taskId`)
endpoint yet, so the tests do not cover them.

## What is asserted

| Area | Cases |
| --- | --- |
| Authentication (`401`) | No token on every endpoint; missing `Bearer`; wrong scheme; wrong secret; HS512 instead of HS256; no `exp`; expired; not a JWT; deleted user; deactivated user. Authentication runs before validation. |
| CRUD | Create project (trimmed fields); list with pagination and `status` filter; read through both read routes; update by owner/admin/project manager; create task with defaults and with every optional field; list tasks with status filter, priority sort and pagination; status workflow; assign and unassign; soft delete. |
| Validation (`400`) | Missing, blank or too-long names and titles; too-long descriptions; bad UUIDs in params and body; unknown body fields (`status` on create, `projectId`, `creatorId`, `organizationId`); empty `PATCH`; unsupported statuses and priorities; `dueDate` not in `YYYY-MM-DD`; bad pagination, filter and sort query values; malformed `x-organization-id` header. |
| Permissions (`403`) | A plain member cannot update a project. A member cannot delete someone else's task. |
| Business rules | Invalid status transition → `409 INVALID_STATUS_TRANSITION`. Task in an archived project → `409 PROJECT_ARCHIVED`. Assignee outside the organization, inactive or unknown → `422 INVALID_ASSIGNEE`. Deleted tasks disappear from lists and cannot be deleted or changed again (`404`). |
| Tenant isolation | Org B cannot create, list, read or update org A projects. Using your own organization in the URL cannot reach another organization's project (`404`). A forged `orgId` token claim grants nothing. Org B cannot list or create tasks in org A projects, or change, assign or delete org A tasks; the database is checked to confirm nothing changed. A mismatched `x-organization-id` header is rejected. A user removed from an organization loses access on the next request. |

## Edge cases worth knowing

- **Cross-tenant responses are not uniform.** Project reads and task list/create return `404`,
  the same as a missing resource, so other tenants' ids cannot be probed. The organization-scoped
  project routes return `403 You are not a member of this organization`, because they check the
  `:organizationId` in the URL first. Task status, assignment and delete return `403` for a task
  in another organization, which confirms that the task id exists. The tests document the current
  behaviour; changing it would be a separate decision.
- **`POST /api/v1/projects` lets any member create a project.** It does not require
  `OWNER`/`ADMIN`, unlike project updates.
- **Status cannot be set on task creation.** New tasks always start as `TODO`, and `status` in the
  create body is rejected as an unknown field.
- **`dueDate` on task creation is a calendar date** (`YYYY-MM-DD`) stored as midnight UTC.
