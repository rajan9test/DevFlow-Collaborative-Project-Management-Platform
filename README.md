# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo
- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup, [environment configuration](docs/ENVIRONMENT.md), and contribution guides
- `docker-compose.yml`: local PostgreSQL

## Prerequisites
Node.js 20+, npm 10+, Docker Desktop (recommended).

## Quick start
1. Copy `server/.env.example` to `server/.env` (see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for variable details and production requirements).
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


## Organization Member Management API

### Remove an organization member

Removes a member from a specific organization.

**Endpoint**

```http
DELETE /api/organizations/:organizationId/members/:userId
```

**Authentication**

Requires a valid JWT access token.

```http
Authorization: Bearer <JWT_TOKEN>
```

**URL parameters**

| Parameter | Description |
|---|---|
| organizationId | ID of the organization |
| userId | ID of the member to remove |

**Request body**

No request body is required.

**Authorization rules**

- Only organization OWNER and ADMIN roles can remove members.
- The requesting user must belong to the specified organization.
- A member from another organization cannot be removed through this endpoint.
- The last OWNER of an organization cannot be removed.

**Successful response — 200**

```json
{
  "success": true,
  "data": {
    "organizationId": "org-123",
    "userId": "member-456",
    "message": "Organization member removed successfully"
  }
}
```

**Error responses**

| HTTP status | Meaning |
|---|---|
| 401 | Missing or invalid authentication token |
| 403 | User lacks organization membership or permission |
| 404 | Target member not found in the organization |
| 409 | Attempt to remove the last organization owner |
| 500 | Internal server error |

**Example**

```bash
curl -X DELETE \
  http://localhost:5000/api/organizations/org-123/members/member-456 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```
