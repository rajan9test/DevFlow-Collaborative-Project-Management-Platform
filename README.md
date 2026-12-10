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

## Create a task
`POST /api/projects/:projectId/tasks` requires a bearer access token signed with the configured `JWT_SECRET` using HS256. The token subject (`sub`) must be the authenticated user's ID, and the user must belong to the organization that owns the project. An inaccessible project returns `404` to avoid disclosing its existence.

Example request:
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

Example response (`201 Created`):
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

`title` is required (1–200 characters). `description` is optional, nullable, and limited to 10,000 characters. `priority` accepts `LOW`, `MEDIUM`, `HIGH`, or `URGENT` and defaults to `MEDIUM`. `status` accepts `TODO`, `IN_PROGRESS`, `IN_REVIEW`, or `DONE` and defaults to `TODO`. Unknown properties are rejected. The creator always comes from the access token. Success returns `201` with `{ "success": true, "message": "Task created", "data": { ... } }`; validation errors return `400`, missing or invalid tokens `401`, and inaccessible or missing projects `404`. Errors use `{ "success": false, "message": "..." }` (validation errors also include an `errors` array).

The existing Prisma `Task` model already contains the fields required by this endpoint, so no schema migration is needed.
