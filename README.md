# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL + Prisma**.

<p align="center">
  <a href="#-monorepo-structure">Structure</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-api-create-a-task">Create Task API</a> •
  <a href="#-testing--checks">Testing</a> •
  <a href="#-student-contribution">Contributing</a>
</p>

> [!NOTE]
> This repository contains the initial working foundation plus modular features implemented via GitHub issues. See [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md), and [CONTRIBUTING.md](CONTRIBUTING.md).

---

## 📁 Monorepo Structure

<details open>
<summary><strong>Click to expand/collapse workspace layout</strong></summary>

| Path | Purpose |
| --- | --- |
| `client/` | React + Vite frontend (`http://localhost:5173`) |
| `server/` | Express REST API (`http://localhost:5000/api`) |
| `server/prisma/schema.prisma` | PostgreSQL data model (`User`, `Organization`, `Membership`, `Project`, `Task`) |
| `docker-compose.yml` | Local PostgreSQL container configuration |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design and backend request flow |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, PR, and review rules |

</details>

---

## 🚀 Quick Start

**Prerequisites:** Node.js 20+, npm 10+, Docker Desktop (recommended).

<details>
<summary><strong>1. Environment & Database Setup</strong></summary>

1. Copy `server/.env.example` to `server/.env`.
2. Start PostgreSQL:
   ```bash
   docker compose up -d
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Generate Prisma client and run migrations:
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
5. Start both frontend and backend in development mode:
   ```bash
   npm run dev
   ```

</details>

<details>
<summary><strong>2. Local Service URLs</strong></summary>

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| API Base | http://localhost:5000/api |
| Health Check | http://localhost:5000/api/health |

</details>

---

## 🧩 API: Create a Task

`POST /api/projects/:projectId/tasks` creates a task inside an organization-owned project.

> [!IMPORTANT]
> - **Authentication:** Requires an `HS256` Bearer JWT signed with `JWT_SECRET`, with `sub` set to the authenticated user's ID.
> - **Tenant Isolation:** The authenticated user must have a `Membership` in the `Organization` that owns `:projectId`. Missing or inaccessible projects return **`404`** so cross-tenant project IDs are not disclosed.
> - **Creator Identity:** `creatorId` is always derived server-side from the verified token `sub` (sending `creatorId` in the body is rejected).

### Request Flow

```mermaid
flowchart LR
    A["Client POST /api/projects/:projectId/tasks"] --> B["authenticate middleware (HS256 JWT)"]
    B -->|Invalid / missing token| E1["401 Unauthorized"]
    B -->|req.user.id = sub| C["Validate :projectId UUID & Zod body"]
    C -->|Validation error| E2["400 Bad Request"]
    C -->|Valid input| D["Prisma $transaction: check org Membership"]
    D -->|Not found / non-member| E3["404 Project not found"]
    D -->|Authorized| F["Create Task & return 201 envelope"]
```

### Field Reference

| Field | Location | Type | Rules / Default |
| --- | --- | --- | --- |
| `projectId` | Path param | `string (UUID)` | Required; must be a valid UUID |
| `title` | Body | `string` | Required; trimmed, `1–200` characters |
| `description` | Body | `string \| null` | Optional, nullable; trimmed, max `10,000` characters |
| `priority` | Body | `enum` | Optional; `LOW`, `MEDIUM`, `HIGH`, or `URGENT` (defaults to `MEDIUM`) |
| `status` | Body | `enum` | Optional; `TODO`, `IN_PROGRESS`, `IN_REVIEW`, or `DONE` (defaults to `TODO`) |
| *Extra fields* | Body | — | Rejected (`400`) via strict schema validation |

### Interactive Request & Response Examples

<details open>
<summary><strong>HTTP Request Example</strong></summary>

```http
POST /api/projects/8b4f1dd2-5053-448b-8414-5b3ea2497298/tasks
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "title": "Review onboarding flow",
  "description": "Check the new member experience",
  "priority": "HIGH",
  "status": "TODO"
}
```

</details>

<details>
<summary><strong>cURL & PowerShell Examples (Copy & Run)</strong></summary>

**Bash / cURL:**
```bash
curl -X POST "http://localhost:5000/api/projects/8b4f1dd2-5053-448b-8414-5b3ea2497298/tasks" \
  -H "Authorization: Bearer <access-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Review onboarding flow",
    "description": "Check the new member experience",
    "priority": "HIGH",
    "status": "TODO"
  }'
```

**PowerShell (`Invoke-RestMethod`):**
```powershell
$headers = @{
  Authorization = "Bearer <access-token>"
  "Content-Type" = "application/json"
}
$body = @{
  title = "Review onboarding flow"
  description = "Check the new member experience"
  priority = "HIGH"
  status = "TODO"
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri "http://localhost:5000/api/projects/8b4f1dd2-5053-448b-8414-5b3ea2497298/tasks" `
  -Headers $headers `
  -Body $body
```

</details>

<details open>
<summary><strong>Success Response (<code>201 Created</code>)</strong></summary>

```json
{
  "success": true,
  "message": "Task created",
  "data": {
    "id": "e4c8d1f2-2f0a-4c32-9a91-1f8e7e0e1123",
    "projectId": "8b4f1dd2-5053-448b-8414-5b3ea2497298",
    "title": "Review onboarding flow",
    "description": "Check the new member experience",
    "priority": "HIGH",
    "status": "TODO",
    "creatorId": "90e11ef5-08f7-4ef3-a554-3a6887eb69db",
    "createdAt": "2026-12-10T06:00:00.000Z",
    "updatedAt": "2026-12-10T06:00:00.000Z"
  }
}
```

</details>

<details>
<summary><strong>Error Responses (<code>400</code>, <code>401</code>, <code>404</code>)</strong></summary>

- **Validation Error (`400 Bad Request`):**
  ```json
  {
    "success": false,
    "message": "Invalid request data",
    "errors": [
      {
        "field": "title",
        "message": "String must contain at least 1 character(s)"
      }
    ]
  }
  ```
- **Malformed Project ID (`400 Bad Request`):**
  ```json
  {
    "success": false,
    "message": "Invalid project id"
  }
  ```
- **Authentication Error (`401 Unauthorized`):**
  ```json
  {
    "success": false,
    "message": "Authentication required"
  }
  ```
- **Missing or Cross-Tenant Project (`404 Not Found`):**
  ```json
  {
    "success": false,
    "message": "Project not found"
  }
  ```

</details>

<details>
<summary><strong>Database Schema Status (No Migration Needed)</strong></summary>

The existing `Task` model in [server/prisma/schema.prisma](server/prisma/schema.prisma) already defines all required columns (`id`, `projectId`, `title`, `description`, `status` defaulting to `"TODO"`, `priority` defaulting to `"MEDIUM"`, `creatorId`, `createdAt`, `updatedAt`) and relations to `Project` and `User`. No schema migration is required for this endpoint.

</details>

---

## 🧪 Testing & Checks

<details>
<summary><strong>Run unit, integration, and build checks</strong></summary>

```bash
# 1. Generate Prisma Client
npm run db:generate

# 2. Run server tests (controller unit tests + Express HTTP integration tests)
npm test

# 3. Verify client build & server syntax check
npm run build
```

</details>

---

## 🤝 Student Contribution

Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting work:

- [ ] Wait for mentor assignment on an open GitHub issue.
- [ ] Work on one primary issue at a time on `feature/issue-<number>-short-name`.
- [ ] Keep changes focused, add tests, and update documentation.
- [ ] Run checks (`npm test`, `npm run build`) and reference `Closes #<issue-number>` in your PR.
