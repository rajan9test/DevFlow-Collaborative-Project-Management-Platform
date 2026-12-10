# DevFlow Architecture

## Overview
The React SPA communicates with the Express REST API over JSON/HTTPS. The API validates input, applies authentication and authorization, executes business logic, and persists data through Prisma to PostgreSQL.

## Backend request flow
Request ID Middleware → Security/CORS/Body Parsers → Request Logger → Route → Middleware (validation/authentication) → Controller → Service → Prisma → PostgreSQL → Not Found / Centralized Error Handler.

Controllers handle HTTP concerns. Services contain business rules. Add dedicated data-access abstractions when a module warrants them.

## Observability & Error Handling
- **Request Correlation**: `requestIdMiddleware` validates incoming `X-Request-ID` headers (`^[A-Za-z0-9_-]{1,64}$`) or generates a UUID v4 via `crypto.randomUUID()`, exposes it on `req.id` and `res.locals.requestId`, and sets the `X-Request-ID` response header.
- **Structured Logging**: `createRequestLogger` (built on `morgan`) and `logger` (`server/src/utils/logger.js`) emit fail-safe JSON logs (`timestamp`, `level`, `message`, `requestId`, `method`, `path`, `status`, `durationMs`) with recursive redaction for sensitive keys and patterns.
- **Consistent Errors**: Both `notFound` and `errorHandler` include `requestId` in JSON responses while suppressing internal error messages and stack traces in production.

## Frontend
Pages compose reusable components. Feature-specific API calls live beside their feature. Shared UI, routing and API client code live under client/src.

## Core domain
User, Organization, Membership, Project and Task. Organization membership determines access to organization-owned projects.

## Quality attributes
- Validate all untrusted input.
- Enforce authorization on the server, not only in the UI.
- Paginate collection endpoints.
- Avoid leaking secrets or internal errors.
- Add indexes based on measured query patterns.
- Test services and API behavior.
