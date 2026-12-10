
# DevFlow — Collaborative Project Management Platform

A student-built project management SaaS using **React + Node.js + Express + PostgreSQL**.

## Monorepo

- `client/`: React + Vite frontend
- `server/`: Express API using MVC-style modules
- `docs/`: Architecture, setup and contribution guides
- `docker-compose.yml`: PostgreSQL, API and frontend services

## Prerequisites

- Node.js 20+
- npm 10+
- Docker Desktop

## Run with Docker (Recommended)

1. Create a root `.env` file containing a secure JWT secret:

   ```env
   JWT_SECRET=your_secure_secret_at_least_32_characters
   ```

2. Build and start all services:

   ```bash
   docker compose up --build -d
   ```

3. Check container status:

   ```bash
   docker compose ps
   ```

### Application URLs

- Frontend: http://localhost:8080
- API: http://localhost:5000/api
- API health: http://localhost:5000/api/health
- PostgreSQL: localhost:5432

### Stop services

```bash
docker compose down
```

To remove the PostgreSQL data volume as well (destructive):

```bash
docker compose down -v
```

## Local Development

1. Copy `server/.env.example` to `server/.env`.
2. Start only PostgreSQL:

   ```bash
   docker compose up -d postgres
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Generate the Prisma client:

   ```bash
   npm run db:generate
   ```

5. Start both applications:

   ```bash
   npm run dev
   ```

### Local Development URLs

- Frontend: http://localhost:5173
- API: http://localhost:5000/api
- Health: http://localhost:5000/api/health

Database migrations should be created and applied when migration files are available.

## Docker Architecture

- **API:** Multi-stage Node.js image with a non-root runtime user.
- **Frontend:** Multi-stage React build served by unprivileged Nginx.
- **PostgreSQL:** PostgreSQL 16 Alpine with persistent volume storage.
- **Health checks:** Configured for all three services.
- **Networking:** API connects to PostgreSQL through the Compose service name `postgres`.

## Student Contribution

Read [CONTRIBUTING.md](CONTRIBUTING.md), choose an open issue, wait for assignment, create a feature branch, and submit a pull request referencing the issue. Do not work on an issue assigned to another student.

## Project Status

This repository contains the initial working foundation. Features are intentionally divided into GitHub issues for student implementation.
