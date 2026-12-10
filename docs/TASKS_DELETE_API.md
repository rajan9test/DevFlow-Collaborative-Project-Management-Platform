# Task soft deletion

## Endpoints

New clients should use the versioned routes:

- `DELETE /api/v1/tasks/:taskId`
- `DELETE /api/v1/projects/:projectId/tasks/:taskId`

The equivalent legacy `/api` routes remain available during migration.

Both endpoints require a Bearer access token. The optional `x-organization-id` header or
`organizationId` query parameter is checked against the task's persisted organization; it is
never used to grant access.

## Authorization

The server loads the task and its project from PostgreSQL, derives the owning organization from
that relationship, and checks the authenticated user's current membership in that organization.

- An organization `OWNER` or `ADMIN` can delete any task in that organization.
- A task creator can delete their own task.
- Other members, including assignees who did not create the task, cannot delete it.
- Tasks in archived projects cannot be deleted.
- A project-scoped request must name the task's actual project.

The request cannot choose the organization that authorizes it. The shared `requireAuth` middleware
also verifies the token against the current database user and rejects deactivated accounts.

## Soft-delete behavior

The task row is retained. The server sets `deletedAt` and `deletedById` in one transaction, with a
conditional update to prevent duplicate/concurrent deletion. Existing comments and activity history
are not hard-deleted.

Task list/detail/update endpoints added later must consistently exclude rows where
`deletedAt IS NOT NULL`. Restore and permanent purge are intentionally separate operations.

## Response

A successful delete returns HTTP 200 with the deleted task's ID, project and organization IDs,
deletion timestamp, and deleting user ID. Missing or already-deleted tasks return 404; insufficient
membership or role returns 403; archived projects return 409.
