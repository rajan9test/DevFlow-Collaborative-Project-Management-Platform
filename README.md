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

## Notification Data Model

Notifications are stored in PostgreSQL through Prisma.

Each notification contains:
- `id`: Unique notification identifier.
- `recipientId`: ID of the receiving user.
- `type`: Notification category/type.
- `payload`: JSON data containing notification details.
- `readAt`: Nullable timestamp indicating when it was read.
- `createdAt`: Creation timestamp.
- `updatedAt`: Last update timestamp.

The recipient has a foreign-key relationship with User. Notifications are deleted when their recipient is deleted.

Indexes:
- `recipientId + createdAt`
- `recipientId + readAt`
