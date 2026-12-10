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

## Running Tests
Run backend automated tests (uses Node.js built-in test runner; no live PostgreSQL required for middleware tests):
```bash
cd server
npm test
```

## Request ID & Structured Logging
- **Request ID (`X-Request-ID`)**: Every incoming request receives a request ID attached to `req.id`, `res.locals.requestId`, and returned in the `X-Request-ID` response header.
  - Incoming `X-Request-ID` headers are accepted only if they match `^[A-Za-z0-9_-]{1,64}$`.
  - Missing, duplicate, oversized, or invalid headers (including whitespace or control characters) are safely replaced with a newly generated `crypto.randomUUID()`.
- **Structured JSON Logging**: HTTP requests and server events emit single-line JSON logs containing `timestamp`, `level`, `message`, `requestId`, `method`, `path` (query string stripped), `status`, and `durationMs`. Request bodies, authorization headers, cookies, passwords, tokens, and secrets are never logged and are recursively redacted.
- **Error & 404 Responses**: Centralized error and 404 responses preserve `{ success: false, message }` and include `requestId` for traceability (stack traces are omitted when `NODE_ENV=production`).

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.
