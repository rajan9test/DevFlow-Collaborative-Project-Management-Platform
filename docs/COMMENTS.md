# Task comments

Task comments are stored in one canonical `Comment` model. The API supports creation, paginated history, author edits, and author/organization-admin soft deletion.

## API routes

All routes require the repository's shared `requireAuth` middleware.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/v1/tasks/:taskId/comments` | Create a comment |
| GET | `/api/v1/tasks/:taskId/comments?page=1&limit=20` | List comments |
| PATCH | `/api/v1/comments/:commentId` | Edit own comment |
| DELETE | `/api/v1/comments/:commentId` | Soft-delete own comment or moderate as OWNER/ADMIN |

Legacy `/api` aliases remain mounted while clients migrate.

## Authorization and data integrity

- The authenticated user ID comes from the shared JWT/database middleware.
- The service loads the task and derives its organization through `Task -> Project -> Organization`.
- Membership is checked against the derived organization. Client-supplied `X-Organization-Id` or query values are not used as authorization.
- Soft-deleted tasks cannot receive or expose comments.
- Only the author can edit. The author or an organization OWNER/ADMIN can delete.
- Deletion preserves the comment row as a tombstone and redacts its content from list responses.
- Conditional updates ensure a concurrent delete cannot be undone by a late edit.

## Frontend

`client/src/features/comments/TaskCommentsPanel.jsx` is a reusable API-backed panel. The combined `client/src/features/tasks/TaskCollaborationPanel.jsx` composes this panel with attachments. Embed it in a task detail view and pass `taskId`, `currentUserId`, and `canModerate` from the authenticated task context. It includes pagination, loading/empty/error states, create/edit/delete controls, and no LocalStorage demo source of truth.

## Tests

`server/test/comments.service.test.js` covers tenant isolation, deleted tasks, pagination, author-only edits, moderator deletion, tombstone redaction, and unauthenticated access.
