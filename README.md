# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo
- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup, [environment configuration](docs/ENVIRONMENT.md), [pagination](docs/PAGINATION.md), and contribution guides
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
API base for new routes: http://localhost:5000/api/v1  
Health: http://localhost:5000/api/v1/health (legacy alias: /api/health)

## API versioning
New API routes must be registered under `/api/v1`. Keep existing unversioned routes available as compatibility aliases while clients migrate. Introduce `/api/v2` only for intentionally breaking API changes; do not silently change the contract of an existing version.

## Password reset API

Password reset uses a random, one-time token that expires after 30 minutes. The token is stored as a SHA-256 hash. Requests for unknown and known email addresses return the same response to avoid account enumeration.

Use the versioned routes below. The earlier unversioned `/api/auth/...` routes remain available as compatibility aliases.

Request a reset:

```http
POST /api/v1/auth/password-reset-requests
Content-Type: application/json
```

```json
{ "email": "person@example.com" }
```

Accepted (`202`), whether or not the account exists:

```json
{ "success": true, "message": "If an account exists for that email, password reset instructions will be sent." }
```

Complete the reset with the token sent by email:

```http
POST /api/v1/auth/password-resets/confirm
Content-Type: application/json
```

```json
{ "token": "<reset-token>", "newPassword": "NewSecurePassword!42" }
```

Success (`200`):

```json
{ "success": true, "message": "Password reset successfully" }
```

Invalid, expired, or already-used tokens return `400` with `{ "success": false, "message": "Invalid or expired reset token" }`. New passwords must be 12–128 characters, include lowercase, uppercase, numeric and symbol characters, and fit bcrypt's 72-byte limit. Request validation errors return `400` with field details. The endpoints are rate-limited.

Configure `PASSWORD_RESET_URL` as the frontend reset page. Configure the optional `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` settings to send reset emails. In development, delivery handling is logged without account, recipient, or token details. If SMTP is not configured in development, no email is sent. Reset tokens and password hashes are never returned by the API or written to logs. After changing the Prisma schema, run `npm run db:generate && npm run db:migrate`.

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.
