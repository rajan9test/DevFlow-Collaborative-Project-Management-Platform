# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo
- `client/`: React + Vite frontend (served via Nginx in Docker)
- `server/`: Express API using MVC-style modules
- `docs/`: architecture, setup, [environment configuration](docs/ENVIRONMENT.md), and contribution guides
- `docker-compose.yml`: PostgreSQL, Express API, and Nginx frontend containers

## Prerequisites
Node.js 20+, npm 10+, Docker Desktop (recommended).

## Quick start (local Node.js + PostgreSQL in Docker)
1. Copy `server/.env.example` to `server/.env` (see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for variable details and production requirements).
2. Start PostgreSQL: `docker compose up -d postgres`.
3. Install dependencies: `npm install`.
4. Generate Prisma client and migrate: `npm run db:generate && npm run db:migrate`.
5. Start both apps: `npm run dev`.

## Running with Docker (full stack)
1. Copy `server/.env.example` to `server/.env` and set a strong `JWT_SECRET` (do not commit `server/.env`).
2. Build and start all services (`postgres`, `server`, `client`):
   ```bash
   docker compose up --build -d
   ```
3. Verify running containers and healthchecks:
   ```bash
   docker compose ps
   ```
4. Stop containers when done (keep database volume):
   ```bash
   docker compose down
   ```
   To also remove volumes: `docker compose down -v`.

> **Notes:**
> - `server` loads runtime configuration (`NODE_ENV`, `CLIENT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`) from `server/.env`, while `docker-compose.yml` sets `PORT=5000` and defaults `DATABASE_URL` to the internal `postgres:5432` service on `devflow-network`.
> - Nginx proxies `/api` and `/api/*` requests from the frontend container to `http://server:5000`.
> - Optional Compose host/database overrides (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, `SERVER_PORT`, `CLIENT_PORT`, `DATABASE_URL`) are read from your shell environment or a root `.env` file (for example, set `POSTGRES_PORT=5433` if local port `5432` is already in use).
> - If running with `NODE_ENV=production` in `server/.env`, configure non-default `POSTGRES_PASSWORD`, `JWT_SECRET`, and a non-localhost `CLIENT_URL` per [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

Frontend: http://localhost:5173  
API: http://localhost:5000/api (or proxied via http://localhost:5173/api)  
Health: http://localhost:5000/api/health (or http://localhost:5173/api/health)

## Student contribution
Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project status
This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.
