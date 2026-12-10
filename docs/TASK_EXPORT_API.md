
# Task CSV Export API

## Overview

The Task CSV Export API allows authenticated and
authorized users to export project tasks as CSV files.

The endpoint supports selected fields, task filters,
database-backed tenant authorization, formula injection
protection, and bounded-batch streaming.

## Endpoint

GET /api/v1/projects/:projectId/tasks/export

## Authentication

Authorization: Bearer <JWT_TOKEN>

A valid JWT and an active database user are required.

## Authorization

- Project organization is resolved from the database.
- Current organization membership is verified.
- OWNER, ADMIN and MEMBER roles are permitted by the
  current export implementation.
- Client-supplied organization claims do not grant access.
- Cross-tenant project exports are rejected.

The final export role and archived-project policies
should be confirmed with the repository maintainer.

## Query Parameters

| Parameter | Required | Description |
|---|---|---|
| fields | No | Comma-separated export fields |
| status | No | Filter tasks by status |
| priority | No | Filter tasks by priority |
| assigneeId | No | Filter by assignee UUID |

Multiple filters are combined using AND conditions.

## Allowed Export Fields

- id
- title
- description
- status
- priority
- dueDate
- createdAt
- updatedAt

## Default Fields

- title
- description
- status
- priority
- dueDate

Unknown and duplicate fields are rejected.

Passwords, password hashes, tokens and internal
security fields are not exportable.

## Example Request

GET /api/v1/projects/PROJECT_UUID/tasks/export?fields=title,status,priority&status=TODO

## Example CSV Response

"title","status","priority"
"Fix login bug","TODO","HIGH"
"Create dashboard","TODO","MEDIUM"

## Response Headers

- Content-Type: text/csv; charset=utf-8
- Content-Disposition: attachment
- Cache-Control: no-store
- X-Content-Type-Options: nosniff

## HTTP Status Codes

| Status | Description |
|---|---|
| 200 | Successful CSV export |
| 400 | Invalid fields, filters or project UUID |
| 401 | Missing or invalid authentication |
| 403 | Insufficient role permissions |
| 404 | Project not found or inaccessible |
| 500 | Unexpected server error before streaming |

If an error occurs after streaming begins, the
connection may terminate with an incomplete CSV.

## Security

Spreadsheet formula characters are neutralized by
prefixing affected values with an apostrophe.

CSV values are quoted and embedded double quotes
are escaped.

Soft-deleted tasks are excluded from exports.

Authorization is checked before streaming and again
during database batch retrieval.

## Large Dataset Handling

Tasks are retrieved in batches of up to 100 records
using ID-based keyset pagination.

The full dataset is not intentionally accumulated
in an application-level array.

Node.js streams and backpressure handling are used
to transfer CSV rows to the client.

The export is not a point-in-time database snapshot.

## Local Performance Test

- Records requested: 10,000
- Records exported: 10,000
- HTTP status: 200
- CSV size: 330.98 KB (1024-byte units)
- Duration: 4615.83 ms
- Result: PASS

These results describe one local test run and are not
a production performance guarantee.

Peak server memory usage was not measured.

## Unit Testing

Run from the server directory:

    node --test tests/csv.test.js
    node --test tests/task-export.test.js

## PostgreSQL Integration Testing

Start the local PostgreSQL database and apply the
existing Prisma migrations.

The current integration test requires a local
DevFlow database on localhost:5433.

PowerShell commands from the server directory:

    $env:RUN_EXPORT_INTEGRATION="1"
    node --test tests/task-export.integration.test.js
    Remove-Item Env:RUN_EXPORT_INTEGRATION

Integration test records are cleaned up after execution.

## Known Baseline Issue

One existing environment startup test fails on
Windows due to ERR_UNSUPPORTED_ESM_URL_SCHEME.

This failure was present before CSV export
implementation.

## Database Migrations

No database schema changes are required.

The existing 0_init migration remains unchanged.

## Task CSV Export API

Export authorized project tasks as CSV with selected fields,
filters, formula injection protection and bounded-batch
streaming.

See [Task CSV Export API Documentation](docs/TASK_EXPORT_API.md).