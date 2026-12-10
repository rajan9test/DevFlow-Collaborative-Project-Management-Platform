# Task attachments

Task attachments are private files associated with a task. The backend uses one canonical `Attachment` model, one additive migration, shared authentication, and a local storage provider behind a small storage interface.

## API routes

All routes require the shared `requireAuth` middleware.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/v1/tasks/:taskId/attachments` | Upload one multipart file using field name `file` |
| GET | `/api/v1/tasks/:taskId/attachments` | List task attachments |
| GET | `/api/v1/attachments/:attachmentId/download` | Download a file |
| DELETE | `/api/v1/attachments/:attachmentId` | Delete an attachment |

Legacy `/api` aliases remain available. The server derives organization scope from the persisted task/project relationship and checks the authenticated user's membership. It ignores client-provided organization IDs and does not use a custom JWT parser.

## Security and edge cases

- Multipart parsing is streaming and bounded: one file, a 10 MiB default file limit, at most eight text fields, and bounded multipart parts.
- Only JPEG, PNG, GIF, WebP, PDF, and plain text are accepted. Declared MIME type, filename extension, and file signature must agree.
- The original filename is metadata only. The stored filename is a random UUID; storage keys are generated server-side.
- Local storage rejects traversal, checks real paths to prevent symlink escape, writes files with restrictive permissions, and never serves a filesystem path directly.
- Downloads use Content-Disposition with an encoded filename and `X-Content-Type-Options: nosniff`.
- Only the uploader or an organization OWNER/ADMIN can delete. Cross-tenant reads and writes are denied.
- If metadata creation fails, the uploaded file is removed. If metadata deletion fails after file removal, the service attempts to restore the original bytes.
- Missing physical files do not expose a path or allow access across tenants; metadata cleanup remains possible.

## Configuration

`server/.env.example` documents:

- `ATTACHMENT_MAX_SIZE_BYTES` (default 10 MiB)
- `LOCAL_STORAGE_DIR` (default `server/uploads`)

The local uploads directory is ignored by Git. Production deployments should mount a private persistent volume or replace the local provider with an object-storage implementation; do not expose this directory as a static web root.

## Frontend

`client/src/features/attachments/TaskAttachments.jsx` is a reusable task detail panel. It supports upload, list, authenticated download, and permission-aware delete actions. Embed it in the task detail view and pass the task ID. The server remains authoritative for file validation and permissions.
