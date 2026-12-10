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

### List project tasks

`GET /api/projects/:projectId/tasks`

Requires a `Bearer` JWT. Organization membership is required for the project.
The API returns `404 Project not found` both when the project does not exist and when the
authenticated user is not a member of its organization, avoiding disclosure of inaccessible projects.

Path parameters:

- `projectId`: UUID identifying the project

Query parameters:

- `status`: optional comma-separated, non-empty status strings. Each value is trimmed of surrounding whitespace, then matched exactly against stored task statuses.
- `page`: positive page number, default `1`
- `limit`: items per page, from `1` to `100`, default `20`
- `sortBy`: `createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, or `status`
- `sortOrder`: `asc` or `desc`, default `desc`

Unknown query parameters and invalid values return `400`. Empty and beyond-last pages return
`200` with an empty `data` array and pagination totals. The assignee object includes only `id`
and `name`; an unassigned task has `"assignee": null`.
The Prisma model currently stores status as an unconstrained string (default `TODO`), so the
endpoint does not impose a new status workflow; valid workflow values must be established separately.
In the request example below, `IN_PROGRESS` is illustrative only; it is not an enum value defined by the current schema.

Example:

```http
GET /api/projects/8f43c1d4-55c9-4c91-a2e7-1b8e8fc2d7e4/tasks?status=TODO,IN_PROGRESS&page=1&limit=20&sortBy=createdAt&sortOrder=desc
Authorization: Bearer <jwt>
```

Success response:

```json
{
  "success": true,
  "message": "Project tasks retrieved",
  "data": [
    {
      "id": "a43bde8e-5f1d-44fe-9b9e-6bb9e5f38eb1",
      "title": "Prepare API specification",
      "description": null,
      "status": "TODO",
      "priority": "MEDIUM",
      "dueDate": null,
      "createdAt": "2026-12-10T10:25:39.086Z",
      "updatedAt": "2026-12-10T10:25:39.086Z",
      "assignee": {
        "id": "6d8bdfec-d8b4-4b61-9cb3-33cc6ee48e35",
        "name": "Student"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

Errors use the shared envelope, for example:

```json
{
  "success": false,
  "message": "Project not found"
}
```

Unauthenticated requests return `401`:

```json
{
  "success": false,
  "message": "Authentication required"
}
```

Invalid pagination, sorting, or status filters return `400` with validation details:

```json
{
  "success": false,
  "message": "status values must be non-empty",
  "details": {
    "formErrors": [],
    "fieldErrors": {
      "query": ["status values must be non-empty"]
    }
  }
}
```

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.
