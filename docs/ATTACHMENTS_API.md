# Attachments API Documentation

Documentation for the attachment download, listing, and deletion endpoints implemented for Issue #68.

## Authentication

All attachment endpoints require a valid Bearer JWT in the `Authorization` header:

```http
Authorization: Bearer <jwt_token>
```

Tokens are verified with HS256 using `JWT_SECRET`. Requests without a valid, unexpired token receive `401 Unauthorized`.

## Authorization & Tenant Isolation

- **Tenant & Project Membership**: Every request verifies that the authenticated user holds a `Membership` record for the `Organization` owning the attachment's `Project` (`Attachment -> Task -> Project -> Organization`). Non-members receive `403 Forbidden`.
- **Optional Scope Headers/Queries**: If the client passes `x-organization-id` or `?projectId=<uuid>` (or if the JWT includes an `organizationId` claim), the server enforces an exact match against the attachment's project/organization and rejects mismatches with `403 Forbidden`.
- **Download (`GET /api/attachments/:id/download`)**: Allowed for any authenticated member of the owning organization/project.
- **Delete (`DELETE /api/attachments/:id`)**: Allowed **only** for the original uploader (`attachment.uploaderId === req.user.id`) or an organization `ADMIN` / `OWNER`. Regular project members receive `403 Forbidden`.

---

## Endpoints

### 1. List Task Attachments

`GET /api/tasks/:taskId/attachments`

Returns non-sensitive attachment metadata for a task (never exposes `storageKey` or server filesystem paths).

#### Response `200 OK`

```json
{
  "success": true,
  "message": "Attachments retrieved successfully",
  "data": [
    {
      "id": "66666666-6666-4666-8666-666666666661",
      "taskId": "44444444-4444-4444-8444-444444444441",
      "uploaderId": "55555555-5555-4555-8555-555555555551",
      "originalName": "Release Notes (v1).txt",
      "mimeType": "text/plain",
      "size": 27,
      "createdAt": "2026-01-01T00:00:00.000Z",
      "canDelete": true
    }
  ]
}
```

---

### 2. Download Attachment

`GET /api/attachments/:id/download`

Streams the attachment file from configured storage (`UPLOAD_DIR`) while preserving its original filename.

#### Response `200 OK`

Headers:
- `Content-Type`: Stored MIME type (defaults to `application/octet-stream`)
- `Content-Length`: File size in bytes
- `Content-Disposition`: `attachment; filename="<sanitized>"; filename*=UTF-8''<encoded>`
- `X-Content-Type-Options`: `nosniff`
- `Cache-Control`: `private, no-store`

Body: Binary file stream.

---

### 3. Delete Attachment

`DELETE /api/attachments/:id`

Deletes the attachment metadata record inside a Prisma transaction and removes the physical file from `UPLOAD_DIR`. If the file was already missing on disk (`ENOENT`), the orphaned database record is still cleaned up. If disk deletion fails for any other reason, the database transaction rolls back.

#### Response `200 OK`

```json
{
  "success": true,
  "message": "Attachment deleted successfully",
  "data": {
    "id": "66666666-6666-4666-8666-666666666661",
    "taskId": "44444444-4444-4444-8444-444444444441",
    "fileRemoved": true
  }
}
```

---

## Error Status Codes

| Status | Meaning |
| :--- | :--- |
| `400 Bad Request` | Malformed UUID route parameter or invalid storage key |
| `401 Unauthorized` | Missing, malformed, invalid, or expired Bearer token |
| `403 Forbidden` | Non-member, cross-tenant/cross-project access, non-uploader/non-admin delete, or path traversal attempt |
| `404 Not Found` | Attachment/task record does not exist or physical file is missing |
| `500 Internal Server Error` | Unexpected filesystem or database failure |

## Security Considerations

- **Path Traversal Prevention**: Clients cannot supply filesystem paths. Stored keys are resolved strictly against `UPLOAD_DIR` using `path.resolve()` and `path.relative()`, rejecting null bytes, absolute paths, drive letters, and `..` segments (e.g., `../../.env`).
- **Symlink Containment**: `fs.promises.realpath()` verifies that existing files do not resolve outside `UPLOAD_DIR`.
- **No Path Disclosure**: Error responses and API payloads never include `UPLOAD_DIR`, `storageKey`, or resolved server filesystem paths.
- **Header Hardening**: Download filenames are stripped of CR/LF/quotes/path separators, and `X-Content-Type-Options: nosniff` prevents MIME sniffing.
