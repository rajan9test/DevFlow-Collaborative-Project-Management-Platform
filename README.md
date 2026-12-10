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

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.

## Recovering from a page error

If a page cannot render, use **Try again** to retry it or **Go back** to return to the previous browser page. The recovery screen does not display technical error details.
