# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo
- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup and contribution guides
- `docker-compose.yml`: local PostgreSQL

## Prerequisites
Node.js 20+, npm 10+, Docker Desktop (recommended).

## Quick start
1. Copy `server/.env.example` to `server/.env`.
2. Start PostgreSQL: `docker compose up -d`.
3. Install dependencies: `npm install`.
4. Generate Prisma client and migrate: `npm run db:generate && npm run db:migrate`.
5. Start both apps: `npm run dev`.

Frontend: http://localhost:5173  
API: http://localhost:5000/api  
Health: http://localhost:5000/api/health

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.

## Secure Attachment Upload

### Overview
DevFlow supports authenticated, tenant-isolated file uploads and downloads via `/api/attachments`. Uploaded files are validated against an explicit MIME allowlist and magic-byte signatures, stored under unpredictable `crypto.randomUUID()` filenames through a pluggable storage abstraction (`local` by default), and tracked in PostgreSQL via Prisma (`Attachment` model).

### Environment Variables
Configure these in `server/.env`:
- `JWT_SECRET` (required, minimum 32 characters)
- `DATABASE_URL` (required, PostgreSQL connection string)
- `ATTACHMENT_MAX_SIZE_BYTES` (optional, default: `10485760` — 10 MB)
- `STORAGE_PROVIDER` (optional, default: `local`)
- `LOCAL_STORAGE_DIR` (optional, default: `<server>/uploads`)

### Supported MIME Types
- `image/jpeg` (`.jpg`)
- `image/png` (`.png`)
- `image/gif` (`.gif`)
- `image/webp` (`.webp`)
- `application/pdf` (`.pdf`)
- `text/plain` (`.txt`)

### API Endpoints
All endpoints require `Authorization: Bearer <JWT>` and active organization membership (`Membership` record).

- **Upload:** `POST /api/attachments` or `POST /api/attachments/organizations/:organizationId`
  - `Content-Type: multipart/form-data`
  - Fields: `file` (required), `organizationId` (optional if in JWT or URL), `taskId` (optional, must belong to the same organization)
- **Download:** `GET /api/attachments/organizations/:organizationId/:filename`
  - Returns the file with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`.

#### PowerShell Upload Example
```powershell
$token = "<your-jwt-token>"
curl.exe -X POST "http://localhost:5000/api/attachments" `
  -H "Authorization: Bearer $token" `
  -F "file=@C:\path\to\document.pdf;type=application/pdf"
```

#### Example Success Response (`201 Created`)
```json
{
  "success": true,
  "data": {
    "id": "c7b2e1a4-0000-4000-8000-000000000001",
    "filename": "9f8c2d10-1234-4abc-9def-0123456789ab.pdf",
    "mimeType": "application/pdf",
    "size": 42,
    "organizationId": "11111111-1111-1111-1111-111111111111"
  }
}
```

#### Error Responses
- `400 Bad Request`: Missing/malformed multipart body, empty file, or unsafe filename (path traversal).
- `401 Unauthorized`: Missing, invalid, or expired JWT.
- `403 Forbidden`: User is not a member of the target organization or `taskId` belongs to another tenant.
- `404 Not Found`: Attachment does not exist in the target organization.
- `413 Payload Too Large`: File exceeds `ATTACHMENT_MAX_SIZE_BYTES` (enforced during streaming).
- `415 Unsupported Media Type`: Disallowed MIME type or file content magic bytes do not match declared MIME type.
- `500 Internal Server Error`: Storage or database failure (orphaned files are cleaned up automatically).
