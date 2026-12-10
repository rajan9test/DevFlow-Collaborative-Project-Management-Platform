# Task attachment API

## Endpoints

- `GET /api/v1/tasks/:taskId/attachments` — list attachment metadata.
- `GET /api/v1/attachments/:id/download` — stream an attachment.
- `DELETE /api/v1/attachments/:id` — delete an attachment.

Equivalent legacy `/api` routes remain available while clients migrate. All routes require a
Bearer token validated by the shared `requireAuth` middleware.

## Authorization

The server loads the task, project, and owning organization from the database, then looks up the
authenticated user's current membership for that exact organization. Client-supplied organization
headers, query parameters, and token organization claims are not used as authorization context.

- Any current project-organization member can list and download attachments.
- Only the uploader or an organization `OWNER` / `ADMIN` can delete an attachment.
- Attachments belonging to soft-deleted tasks are not visible or downloadable.
- A caller outside the task organization cannot list, download, or delete the attachment.

## Storage safety

The database stores an opaque `storageKey`, not an absolute filesystem path. Keys are restricted
to one filename segment. The server resolves them under `UPLOAD_DIR`, rejects traversal and
symlinks, checks real-path containment, and opens downloads without following a final symlink.

Set `UPLOAD_DIR` in `server/.env` to a private directory outside any publicly served web root.
Do not expose the upload directory through Nginx/static middleware. The original filename is
metadata only; it is sanitized before being placed in `Content-Disposition`. Downloads use
`application/octet-stream` when the stored MIME type is invalid and always set
`X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.

This API implements listing, downloading, and deletion for attachment records. It does not add an
upload endpoint; an upload pipeline must create the file using a server-generated storage key and
persist the corresponding Attachment record.

## Delete behavior

Deletion first moves the file to a private tombstone name, then removes the database record in a
transaction. If the database transaction fails, the file is moved back. The tombstone is unlinked
after commit. If filesystem cleanup fails after the database commit, the response reports
`cleanupPending: true`; a future cleanup job should remove orphaned tombstones.

## Response

Successful endpoints use the shared response envelope:

```json
{
  "success": true,
  "message": "Attachments retrieved successfully",
  "data": []
}
```

The list response includes `id`, `taskId`, `uploaderId`, `originalName`, `mimeType`, `size`,
`createdAt`, and a server-computed `canDelete` flag. It never returns `storageKey` or a filesystem
path.
