# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo

- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup, environment configuration, pagination, and contribution guides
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

New API routes must be registered under `/api/v1`. Keep existing unversioned routes available as
compatibility aliases while clients migrate. Introduce `/api/v2` only for intentionally breaking API
changes; do not silently change the contract of an existing version.

## Code quality

The repository uses a shared ESLint flat configuration and Prettier configuration for the client
and server workspaces. Run these commands from the repository root:

| Command                | Purpose                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `npm run lint`         | Check JavaScript and JSX files with ESLint                        |
| `npm run lint:fix`     | Automatically fix supported ESLint issues                         |
| `npm run format`       | Format supported files with Prettier                              |
| `npm run format:check` | Check tooling configuration, documentation and QA test formatting |
| `npm run build`        | Build the client and run the server syntax check                  |
| `npm test`             | Run available workspace tests                                     |

The formatting check explicitly covers the configuration, documentation and test files maintained
by this tooling foundation. ESLint checks JavaScript and JSX files throughout the repository.
Run `npm install` after pulling changes so the root development tools are installed.

Generated output, dependencies, coverage reports and Prisma migrations are excluded from formatting
and linting where appropriate.

## Student contribution

Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature
branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another
student.

## Project status

This repository contains the initial working foundation. Features are intentionally divided into
GitHub issues for student implementation.
