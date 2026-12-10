# Task comments API

Task comments use one canonical Prisma model and table: \`Comment\`. The API follows the
repository's shared Bearer authentication, request validation, and response-envelope middleware.

## Endpoints

- \`POST /api/v1/tasks/:taskId/comments\` — create a comment.
- \`GET /api/v1/tasks/:taskId/comments?page=1&limit=20\` — list paginated task comments.
- \`POST /api/v1/projects/:projectId/tasks/:taskId/comments\` — project-scoped create alias.
- \`GET /api/v1/projects/:projectId/tasks/:taskId/comments?page=1&limit=20\` — project-scoped list alias.
- \`PATCH /api/v1/comments/:commentId\` — edit the author's own comment.
- \`DELETE /api/v1/comments/:commentId\` — soft-delete a comment by its author or an organization OWNER/ADMIN.

Equivalent legacy \`/api\` aliases are available.

## Create a comment

Send JSON containing one required field:

\`\`\`http
POST /api/v1/tasks/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/comments
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "content": "The API response should include pagination metadata."
}
\`\`\`

Content is trimmed and must contain 1–2000 characters. The authenticated user is always the
author; client-supplied author IDs and timestamps are not accepted. Creation returns HTTP 201.

## List comments

Comments are returned newest-first with a stable ID tie-breaker. Defaults are page 1 and 20
items; limits are capped at 100. Invalid, zero, negative, fractional, or non-numeric page and
limit values return HTTP 400. Deleted comments remain as audit tombstones with their content
redacted. A page beyond the last page returns an empty items array and pagination metadata.

## Authorization and lifecycle

Every operation resolves tenant scope through the persisted
\`Task → Project → Organization\` relationship and verifies the authenticated user's current
membership in that organization. A client-provided organization ID is only a consistency check;
it never grants access. Project-scoped URLs must match the task's actual project.

Soft-deleted tasks are treated as not found for comment create, list, edit, and delete operations.
Soft-deleting a task retains its comments. Permanently deleting a task cascades to its comments
through the \`Comment.taskId\` foreign key (\`ON DELETE CASCADE\`).

Comment edits record \`editedAt\`. Comment soft-deletes record \`deletedAt\` and \`deletedById\`;
the comment row remains until its task is permanently deleted.
