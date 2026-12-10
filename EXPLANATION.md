# Issue #38: List Project Tasks

This document describes the implementation of [GitHub Issue #38](https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues/38) on branch `feature/issue-38-list-project-tasks`. It is based on the repository's current source, Prisma schema, tests, scripts, README, and Git changes.

## 1. Project Overview

DevFlow is a student-built collaborative project-management platform. The repository is a JavaScript monorepo with a React/Vite client and an Express API backed by PostgreSQL through Prisma.

Issue #38 asks for an API that lists the tasks belonging to a project. A project page needs a predictable, authorized way to retrieve its tasks without loading tasks from other projects or exposing private user data.

The implementation adds `GET /api/projects/:projectId/tasks` to the existing API. It includes bearer-token authentication, organization-membership authorization, project-scoped task retrieval, pagination, sorting, optional status filters, and a deliberately small task/assignee response. It reuses the existing Prisma schema and database configuration; it adds no schema changes or migrations.

## 2. Requirements and Implementation Mapping

| Requirement | Implementation | Relevant files |
|---|---|---|
| List tasks for a project | The service queries tasks using the requested `projectId`; the controller returns them in `data`. | `server/src/routes/task.routes.js`, `server/src/controllers/task.controller.js`, `server/src/services/task.service.js` |
| Paginate results | Validates `page` and `limit`; calculates `skip`; asks Prisma for `take`; returns `total` and `totalPages`. | `server/src/routes/task.routes.js`, `server/src/services/task.service.js` |
| Sort results safely | Accepts only an allowlist of task fields and `asc`/`desc`; adds `id: 'asc'` as a stable tie-breaker. | `server/src/routes/task.routes.js`, `server/src/services/task.service.js` |
| Filter by status | Accepts comma-separated status strings, trims whitespace, deduplicates values, then applies Prisma's `status.in` filter. | `server/src/routes/task.routes.js`, `server/src/services/task.service.js` |
| Return an assignee summary | Explicitly selects and maps only the assignee's `id` and `name`; returns `null` when unassigned. | `server/src/services/task.service.js` |
| Require authentication | The route uses bearer-token middleware that verifies an HS256 signature and validates expiration. | `server/src/routes/task.routes.js`, `server/src/middleware/authenticate.js` |
| Require organization membership | Before task retrieval, the service checks for the project with a related organization membership for the authenticated user. | `server/src/services/task.service.js` |
| Isolate projects/tenants | The authorization lookup is organization-scoped, and the task query independently includes the requested `projectId`. | `server/src/services/task.service.js` |
| Validate requests | Zod validates the UUID path parameter, query values, safe pagination offset, and rejects unknown keys. | `server/src/routes/task.routes.js`, `server/src/middleware/validate.js` |
| Return consistent errors | The shared error handler returns a common JSON envelope and includes flattened validation details when present. | `server/src/middleware/error-handler.js`, `server/src/utils/http-error.js` |
| Test behavior | Mock-based service/authentication tests run in the normal test command; PostgreSQL tests are a separate optional suite. | `server/test/authenticate.test.js`, `server/test/task.service.test.js`, `server/test/task.integration.test.js` |
| Document the API | README documents the endpoint, parameters, examples, and error responses. | `README.md` |

## 3. API Endpoint

### Endpoint and authentication

```http
GET /api/projects/:projectId/tasks
Authorization: Bearer <JWT>
```

- **Method:** `GET`
- **Path:** `/api/projects/:projectId/tasks`
- **Authentication:** A valid bearer JWT is required.
- **Path parameter:** `projectId` is the UUID of the project. It is part of the URL path, not a query parameter.
- **Request body:** None.

### Query parameters

| Parameter | Meaning | Default and constraints |
|---|---|---|
| `page` | One-based page number. | `1`; positive integer with a safe calculated offset. |
| `limit` | Maximum tasks in the page. | `20`; integer from `1` through `100`. |
| `sortBy` | Field used for primary ordering. | `createdAt`; one of `createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, `status`. |
| `sortOrder` | Primary ordering direction. | `desc`; either `asc` or `desc`. |
| `status` | Optional comma-separated list of status strings. | No filter by default. Values are trimmed and deduplicated, then matched exactly against stored values. |

Unknown query parameters are rejected. An empty status value or an empty item in a comma-separated status list is invalid.

### Example request

`IN_PROGRESS` below is illustrative only; it is not an enum member defined by the Prisma schema.

```http
GET /api/projects/8f43c1d4-55c9-4c91-a2e7-1b8e8fc2d7e4/tasks?status=TODO,IN_PROGRESS&page=1&limit=20&sortBy=createdAt&sortOrder=desc
Authorization: Bearer <JWT>
```

### Successful response

The controller responds with HTTP `200` and this envelope:

```json
{
  "success": true,
  "message": "Project tasks retrieved",
  "data": [
    {
      "id": "a43bde8e-5f1d-44fe-9b9e-6bb9e5f38eb1",
      "title": "Prepare API specification",
      "description": null,
      "status": "TODO",
      "priority": "MEDIUM",
      "dueDate": null,
      "createdAt": "2026-12-10T10:25:39.086Z",
      "updatedAt": "2026-12-10T10:25:39.086Z",
      "assignee": {
        "id": "6d8bdfec-d8b4-4b61-9cb3-33cc6ee48e35",
        "name": "Student"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

The example values are illustrative. The `data` array can be empty, and an unassigned task has `"assignee": null`. `totalPages` is calculated from the filtered count and requested limit; an empty result has zero total pages.

### Errors

The shared error handler uses `success: false` and a `message`; validation errors can also include `details`. In non-production environments, it also adds a `stack` property, which is intentionally omitted from the examples here.

An unauthenticated request returns HTTP `401`, for example:

```json
{
  "success": false,
  "message": "Authentication required"
}
```

A nonexistent project and a project whose organization the user cannot access both return HTTP `404`:

```json
{
  "success": false,
  "message": "Project not found"
}
```

Invalid input returns HTTP `400`. For example, an empty status item has a message and flattened validation details:

```json
{
  "success": false,
  "message": "status values must be non-empty",
  "details": {
    "formErrors": [],
    "fieldErrors": {
      "query": ["status values must be non-empty"]
    }
  }
}
```

For production server errors, the shared handler uses the generic message `Internal server error`. It can return implementation-specific messages outside production, so those should not be treated as a stable public contract.

## 4. Architecture and Request Flow

The Express application mounts the task router at `/api/projects/:projectId/tasks`. The router defines a `GET /` handler with authentication first and validation second.

```mermaid
flowchart LR
    A[Client request] --> B[Express app and task router]
    B --> C[Bearer JWT authentication]
    C --> D[Path and query validation]
    D --> E[Controller reads validated request]
    E --> F[Service checks project membership]
    F -->|Missing or inaccessible| G[404 error handler]
    F -->|Authorized| H[Prisma task query and count]
    H --> I[Safe task and assignee mapping]
    I --> J[200 JSON response]
    C -->|Invalid or missing token| K[401 error handler]
    D -->|Invalid request| L[400 error handler]
```

Component responsibilities:

1. **Express app (`server/src/app.js`):** Applies the existing app middleware and mounts the task router.
2. **Authentication (`server/src/middleware/authenticate.js`):** Reads the `Authorization` header, verifies the token, and places the verified identity on `req.user`.
3. **Validation (`server/src/middleware/validate.js`):** Checks the request with the route's Zod schema and stores parsed values in `req.validated`.
4. **Route (`server/src/routes/task.routes.js`):** Declares the accepted request shape and middleware order.
5. **Controller (`server/src/controllers/task.controller.js`):** Passes the validated project/query values and authenticated user ID to the service, then shapes the HTTP success envelope.
6. **Service (`server/src/services/task.service.js`):** Authorizes organization membership, queries only tasks in the requested project, calculates pagination, and maps the safe result.
7. **Error handling (`server/src/middleware/error-handler.js`):** Converts forwarded errors to JSON responses.

The authorization check is performed inside the service before either the task list or count query is made. Invalid path/query input is rejected earlier by validation.

## 5. Authentication and Authorization

### Bearer JWT verification

The middleware requires exactly a `Bearer` scheme and one token value. The verifier:

- Requires a three-part token with a JSON header and payload.
- Accepts only the `HS256` algorithm.
- Recomputes the HMAC-SHA256 signature with `JWT_SECRET` and compares signatures using `crypto.timingSafeEqual`.
- Requires `exp` to be a finite number and rejects tokens at or after their expiration time.
- If `nbf` is supplied, requires it to be a finite number and rejects a token that is not yet active.
- Takes the user ID from `sub`, falling back to `userId`, and requires a non-empty string.

The endpoint does not issue tokens. No signing secret or real token is included in this documentation.

### Authentication versus authorization

- **Authentication** answers “Who made this request?” The verified JWT establishes the request's user identity.
- **Authorization** answers “May this user access this project?” The service checks organization membership for that verified user.

A valid token alone does not grant access to every project. The Prisma `Membership` model contains a `role` string, but this endpoint checks membership existence and does not implement role-specific authorization rules.

### Same 404 for inaccessible and missing projects

The service uses a membership-constrained `project.findFirst` lookup. If it finds no matching project, it throws `404 Project not found`. Returning the same result for a nonexistent project and an inaccessible project avoids confirming that another organization's project exists.

## 6. Tenant Isolation and Security

- **Project check:** The initial lookup requires both the requested project ID and a membership for `userId` in the project's organization.
- **Task scope:** After authorization, the task `where` clause always includes the requested `projectId`, with the optional status condition added to that same scope.
- **Cross-project isolation:** Changing the project ID cannot retrieve tasks from another project unless the user is authorized for that requested project; tasks are not queried before that authorization check.
- **Response minimization:** The Prisma selection explicitly names task fields and selects only `id` and `name` from the related assignee. The service maps those values into a fresh response object. It does not return assignee email, password hash, task creator ID, project data, or other unselected fields.
- **Null assignee:** A nullable Prisma relation is represented as `assignee: null`.
- **Membership policy:** Membership is the access condition. There is no separate per-project permission model or role gate in this implementation.

The application depends on the existing Prisma/PostgreSQL configuration. Mock tests verify the service's query construction and mapping, but they do not prove PostgreSQL behavior; the separate integration suite is intended to exercise that boundary.

## 7. Pagination, Sorting, and Filtering

### Pagination

`page` starts at 1 and `limit` is between 1 and 100. The service calculates:

```text
skip = (page - 1) * limit
take = limit
totalPages = ceil(total / limit)
```

For example, `page=2&limit=20` means skip the first 20 matching tasks and request up to the next 20. The filtered total is counted separately using the same `where` condition. When a project has four matching tasks, `page=3&limit=2` returns an empty `data` array while retaining `total: 4` and `totalPages: 2`.

The route also rejects a page/limit combination if calculating its offset would exceed the safe integer range.

### Sorting

The accepted primary fields are `createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, and `status`. `sortOrder` is restricted to `asc` or `desc`; callers cannot supply arbitrary Prisma fields or order expressions.

Every order includes a second key, `id: 'asc'`. If several tasks have the same primary value, the ID order makes their relative ordering deterministic. For example, title sorting is equivalent to:

```js
orderBy: [{ title: 'asc' }, { id: 'asc' }]
```

### Status filtering

`status` is an optional comma-separated string. For example, `status=TODO, IN_PROGRESS` is trimmed to the two values `TODO` and `IN_PROGRESS`, duplicates are removed, and Prisma receives `status: { in: [...] }`. A blank item such as `TODO,,DONE` is rejected. Matching uses the stored string values as supplied after trimming; the code does not define a workflow enum or translate aliases.

In `server/prisma/schema.prisma`, `Task.status` is a `String` with default `TODO`, not a Prisma enum. `IN_PROGRESS` in examples is illustrative only. Which statuses a product should accept remains a workflow/design decision outside this endpoint.

## 8. File-by-File Changes

The table lists the current Issue #38-related changes observed in Git. The Prisma schema and existing database configuration are reused, not changed.

| File path | Change | Why it was needed |
|---|---|---|
| `README.md` | Adds endpoint description, path/query parameter distinctions, status semantics, examples, and error envelopes. | Makes the API discoverable and documents behavior for clients. |
| `package.json` | Adds the root `test:integration` workspace command. | Provides a dedicated entry point for PostgreSQL tests. |
| `server/package.json` | Adds `test:integration` using the integration runner. | Keeps the server's test command aligned with its integration suite. |
| `server/src/app.js` | Imports and mounts the task router at `/api/projects/:projectId/tasks`. | Connects the new endpoint to Express. |
| `server/src/middleware/error-handler.js` | Adds optional flattened `details` to the shared error response. | Lets validation failures return actionable structured details. |
| `server/src/middleware/authenticate.js` | Adds bearer-token parsing, HS256 verification, `exp`/`nbf` checks, and verified user identity extraction. | Protects the endpoint and supplies a trusted request identity. |
| `server/src/middleware/validate.js` | Adds reusable Zod request parsing and forwards validation errors. | Rejects malformed requests before controller/service work. |
| `server/src/routes/task.routes.js` | Defines the UUID/query schema and authenticated `GET /` route. | Establishes the endpoint contract and middleware sequence. |
| `server/src/controllers/task.controller.js` | Connects validated request data to the service and returns the HTTP success envelope. | Separates HTTP handling from data access. |
| `server/src/services/task.service.js` | Implements membership authorization, scoped Prisma reads/count, pagination, ordering, filtering, and safe mapping. | Contains the core listing behavior and data-access policy. |
| `server/src/utils/http-error.js` | Adds a small helper for status-bearing HTTP errors. | Allows service-level failures to reach shared error handling with the intended status. |
| `server/test/authenticate.test.js` | Tests bearer parsing, JWT signature/expiry checks, identity attachment, and route-level auth/validation responses. | Checks authentication and early request rejection. |
| `server/test/task.service.test.js` | Adds deterministic in-memory fixtures and Prisma-shaped mocks, alongside focused service/schema tests. | Covers endpoint service behavior without a database dependency. |
| `server/test/task.integration.test.js` | Adds a separate optional PostgreSQL suite, test URL safety checks, real Express requests, fixtures, and cleanup. | Provides a real database test path when a dedicated local test database is available. |
| `server/scripts/run-integration-tests.js` | Requires `TEST_DATABASE_URL` and launches the integration test file with the explicit-run guard enabled. | Prevents a requested integration run from silently appearing successful when no test database is configured. |

`server/src/config/database.js` and `server/prisma/schema.prisma` are relevant existing files but were not changed for this feature. The database module exports the existing Prisma client; the schema already contains `User`, `Organization`, `Membership`, `Project`, and `Task` models and relations needed by the endpoint.

## 9. Testing Strategy

### A. Mock-based unit tests

`server/test/task.service.test.js` creates deterministic in-memory fixture arrays for:

- Users, including private fields used to check response exclusion.
- Organizations and organization memberships.
- Projects in the member's organization, another organization, and an empty project.
- Tasks in the requested project and separate projects.
- Assigned and unassigned task assignees.

`createInMemoryPrisma()` supplies a Prisma-shaped mock for the methods this service calls: project membership lookup, task filtering/sorting/pagination, count, and `$transaction`. Each test creates its own fixture and mock, so mutations and recorded mock calls do not leak across tests. The assertions exercise the service's actual filtering, sort, pagination, mapping, and error logic, but the mock is not PostgreSQL and does not test SQL execution.

`server/test/authenticate.test.js` tests token parsing and verification directly. Its route test starts the Express app and checks unauthenticated and invalid-query responses before task retrieval; it does not seed or query a real database.

### B. PostgreSQL integration tests

`server/test/task.integration.test.js` is separate and uses the real Express app and Prisma client when enabled. It generates UUID fixtures, inserts them in foreign-key-safe order, signs test JWTs using the middleware's HS256 convention, sends HTTP requests, and cleans up fixture-owned organizations/users. Deleting the fixture organizations cascades to their related memberships, projects, and tasks according to the existing schema. The cleanup's final `finally` block attempts `$disconnect()` even if cleanup fails.

Before connecting, the suite requires a PostgreSQL URL whose decoded database name is exactly `devflow_test` and whose host is `localhost`, `127.0.0.1`, or `::1`. It also rejects a URL that targets the configured development `DATABASE_URL` host/database. Remote hosts are rejected. The database must already have the schema initialized; the suite does not run migrations.

The normal `npm test` command leaves the suite optional: when `TEST_DATABASE_URL` is absent, the PostgreSQL `describe` block is visibly reported as skipped. The explicit `npm run test:integration` command instead fails immediately with a clear message if that variable is missing. Do not point it to a development or production database.

## 10. How to Run Tests

From the repository root:

### Normal automated tests

```sh
npm test
```

Runs workspace tests. The server uses Node's built-in test runner (`node --test`). The in-memory service tests do not require PostgreSQL. The optional PostgreSQL endpoint suite is skipped if `TEST_DATABASE_URL` is not set.

### Build/check

```sh
npm run build
```

Runs the client Vite production build followed by the server's `node --check src/server.js` syntax check. It does not require PostgreSQL.

### Explicit PostgreSQL integration suite

```sh
npm run test:integration
```

Requires a dedicated, local PostgreSQL test database named `devflow_test`, reachable through one of the allowed loopback hosts, with the schema already initialized. Set `TEST_DATABASE_URL` to that database before running the command. The safety checks reject non-PostgreSQL URLs, remote hosts, other database names, and a collision with the configured development database. Never use development or production data for this command.

### Prisma schema validation

The schema validation command is:

```sh
npx prisma validate --schema server/prisma/schema.prisma
```

Prisma expects `DATABASE_URL` to be present for schema validation. A placeholder URL can be supplied for validation without connecting to a database. In PowerShell, for example:

```powershell
$env:DATABASE_URL = "postgresql://test:test@localhost:5432/devflow_test?schema=public"
npx prisma validate --schema server/prisma/schema.prisma
```

`prisma validate` validates the schema; it is not evidence that a database connection or integration test succeeded.

## 11. Test Coverage and Results

The latest verification was run with `TEST_DATABASE_URL` and `REQUIRE_TEST_DATABASE_URL` cleared for the normal test command. Actual result:

- `npm test`: **18 passed, 0 failed**.
- The PostgreSQL endpoint `describe` block was visibly marked skipped with the message asking for an isolated, schema-initialized PostgreSQL database. Node's summary counted 18 executed tests and printed `skipped 0`; the skipped describe block's endpoint cases were not executed.
- `npm run test:integration` with no `TEST_DATABASE_URL`: failed immediately with `TEST_DATABASE_URL is required to run PostgreSQL integration tests.` This is the expected fail-fast behavior, not a passing integration run.
- `npm run build`: passed.
- Prisma validation using a placeholder URL: passed.
- PostgreSQL endpoint behavior: **not executed against PostgreSQL in this verification**.

| Scenario | Expected behavior | Test type | Latest execution status |
|---|---|---|---|
| Authorized member access | Member can list tasks for a project in their organization. | In-memory service mock; also PostgreSQL integration case exists. | Mock passed; PostgreSQL case skipped. |
| Unauthorized user | User without membership receives `404 Project not found` before task queries. | In-memory service mock. | Passed. |
| Cross-organization denial | Member of another organization cannot access the project. | In-memory service mock; also PostgreSQL integration case exists. | Mock passed; PostgreSQL case skipped. |
| Project isolation | Response and task query remain scoped to the requested project. | In-memory service mock; integration fixture includes sibling/other-org tasks. | Mock passed; PostgreSQL case skipped. |
| Pagination boundaries | Skip/take and totals are correct, including empty and beyond-last pages. | In-memory service mock; PostgreSQL pagination case exists. | Mock passed; PostgreSQL case skipped. |
| Ascending sorting | Allowlisted field sorts ascending. | In-memory service mock; PostgreSQL case exists. | Mock passed; PostgreSQL case skipped. |
| Descending sorting | Allowlisted field sorts descending. | In-memory service mock; PostgreSQL case exists. | Mock passed; PostgreSQL case skipped. |
| Deterministic tie-breaking | Equal primary values order by ID ascending. | In-memory service mock; PostgreSQL suite asserts ID order when available. | Mock passed; PostgreSQL case skipped. |
| Multiple status filters | Comma-separated trimmed values reach the status `in` filter; unmatched values return no rows. | In-memory service/schema tests; integration suite checks stored and unmatched single values. | Mock passed; PostgreSQL case skipped. |
| Empty project/results | Empty project returns `200`, empty data, and zero totals. | In-memory service mock; PostgreSQL case exists. | Mock passed; PostgreSQL case skipped. |
| Null assignee | Unassigned task has `assignee: null`. | In-memory service mock; PostgreSQL case exists. | Mock passed; PostgreSQL case skipped. |
| Private-field exclusion | Assignee email/password hash and task creator ID are not returned. | In-memory service mock; PostgreSQL case exists. | Mock passed; PostgreSQL case skipped. |
| Invalid parameters | Invalid UUID, page, limit, sorting, status list, offset, or unknown key is rejected. | Zod schema and Express route tests. | Passed. |
| JWT validation | Missing/malformed authorization, wrong algorithm/signature, missing/malformed/expired `exp`, and identity handling are checked. | Direct middleware tests. | Passed. |
| Test database safety | Only dedicated loopback PostgreSQL URL is accepted; unsafe names, remote host, and development collision are rejected. | URL-guard tests in integration test file. | Passed; these guard tests run without PostgreSQL. |

The mocked service tests prove behavior against the mock's modeled semantics and verify the query arguments sent to Prisma. They do **not** prove that PostgreSQL accepts/executes those queries or that the real endpoint behaves correctly with actual database records. The integration cases must run against the dedicated test database to establish that.

## 12. Important Design Decisions

- **Database-side pagination:** Prisma receives `skip` and `take`, so the API does not fetch every task and slice the result in application memory.
- **Allowlisted sorting:** Zod constrains sort names and directions before they become Prisma `orderBy` keys.
- **Stable ordering:** A secondary ascending ID order resolves ties and makes page boundaries reproducible.
- **Explicit selection and mapping:** The service requests only required task fields and a small assignee selection, then creates the response object explicitly. This limits accidental data exposure.
- **Authorization before task retrieval:** Membership is established before querying task rows or counts.
- **Consistent 404 for missing/inaccessible project:** Avoids revealing project existence to a non-member.
- **Separate mock and PostgreSQL suites:** Fast, deterministic service tests remain available without a database, while the optional integration suite is responsible for exercising real Express/Prisma/PostgreSQL behavior.
- **No invented status enum:** The current Prisma field is a string; the endpoint accepts non-empty string filters instead of imposing an unsupported workflow.

## 13. Known Limitations

1. The PostgreSQL integration suite was **not run against a database** in the latest verification. Its endpoint tests remain unverified against PostgreSQL.
2. The normal suite's mocks cannot prove real SQL behavior, schema compatibility at runtime, database transaction behavior, or integration between actual stored rows and Prisma.
3. `Task.status` is an unconstrained `String` with default `TODO`, not a Prisma enum. The endpoint does not define a canonical list of allowed workflow statuses.
4. The authorization policy checks organization membership only. The existing membership role is not used to distinguish permissions.
5. There is no token issuer in this endpoint implementation. Authentication verifies tokens supplied by clients and requires a finite `exp`; token issuance/rotation policy belongs to the wider authentication system.

## 14. Future Integration Responsibility

Issue #38 uses DevFlow's existing Prisma/PostgreSQL architecture. It adds a read endpoint over the existing task/project/membership models and does not add a separate dataset store, client-side LocalStorage integration, synchronization feature, or future data-integration workflow.

Any separate dataset integration responsibility should be designed and implemented under its own requirements. It is not part of this Issue #38 implementation and is not claimed as completed here.

## 15. Final Summary

Issue #38 delivers an authenticated project-task listing endpoint with membership-based project access, project-scoped Prisma queries, bounded pagination, allowlisted deterministic sorting, optional exact status filtering, and safe task/assignee output. The current mock-based automated tests, build, and Prisma schema validation passed. The PostgreSQL integration suite remains unverified because no dedicated test database URL was configured; the explicit integration command correctly fails fast in that situation.
