# Issue #41 — Delete Task API & Schema Documentation

## Overview
Implements authorized **soft deletion** for tasks (`DELETE /api/tasks/:taskId` and `DELETE /api/projects/:projectId/tasks/:taskId`) using Express + Prisma transactions with organization/project tenant isolation.

## Schema Changes (`server/prisma/schema.prisma`)
Migration: `server/prisma/migrations/20261210000000_add_task_soft_delete/migration.sql`

- Added `deletedAt` (`DateTime?`) and `deletedById` (`String?`) to `Task`
- Added `deletedBy` relation (`TaskDeleter`) on `Task` and `tasksDeleted` on `User` (`ON DELETE SET NULL`)
- Added indexes on `Task(projectId, deletedAt)` and `Task(deletedAt)`

## Authorization & Tenant Isolation Rules
1. Caller must provide a valid Bearer JWT (`401 UNAUTHORIZED` otherwise).
2. Caller must have a `Membership` in the task's owning `Organization` (`403 TENANT_FORBIDDEN` otherwise).
3. If `projectId` route parameter or `x-organization-id` header/query is supplied, it must match the task's project (`404 TASK_NOT_FOUND`) and organization (`403 TENANT_FORBIDDEN`).
4. Only an organization `OWNER` / `ADMIN` or the task's `creatorId` may delete the task (`403 FORBIDDEN` for other members, including assignees).
5. Deleting tasks inside an `ARCHIVED` project is rejected with `409 PROJECT_ARCHIVED`.

## Comments & Activity History Policy
All operations execute inside `prisma.$transaction`:
- **Task**: Soft-deleted atomically (`updateMany` guarded on `deletedAt: null`) by setting `deletedAt` and `deletedById`.
- **Comments**: Never hard-deleted (`commentsPolicy: "PRESERVED"`). When a `Comment` delegate exists, comments on the task are soft-archived with the same `deletedAt` timestamp so historical discussions remain intact and auditable.
- **Activity History**: Existing activity records are preserved, and when an `Activity` delegate exists, a `TASK_DELETED` audit event is appended inside the same transaction.

## API Examples

### Request
```http
DELETE /api/tasks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa HTTP/1.1
Host: localhost:5000
Authorization: Bearer <jwt_token>
x-organization-id: 11111111-1111-4111-8111-111111111111
```

### Success Response (`200 OK`)
```json
{
  "success": true,
  "message": "Task deleted successfully",
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "projectId": "33333333-3333-4333-8333-333333333333",
    "organizationId": "11111111-1111-4111-8111-111111111111",
    "deletedAt": "2026-12-10T04:20:00.000Z",
    "deletedById": "77777777-7777-4777-8777-777777777777",
    "commentsPolicy": "PRESERVED",
    "commentsArchivedCount": 1,
    "activityHistoryPolicy": "PRESERVED",
    "activityRecorded": true
  }
}
```

### Error Responses
- `400 Bad Request` (`VALIDATION_ERROR`): Invalid UUID in `taskId`, `projectId`, or `x-organization-id`
- `401 Unauthorized` (`UNAUTHORIZED`): Missing, malformed, or expired Bearer JWT
- `403 Forbidden` (`TENANT_FORBIDDEN` / `FORBIDDEN`): Cross-tenant access or insufficient role/ownership
- `404 Not Found` (`TASK_NOT_FOUND`): Task does not exist, belongs to another project, or is already deleted
- `409 Conflict` (`PROJECT_ARCHIVED`): Project is archived
