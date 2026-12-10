# DevFlow Architecture

## Overview
The React SPA communicates with the Express REST API over JSON/HTTPS. The API validates input, applies authentication and authorization, executes business logic, and persists data through Prisma to PostgreSQL.

## Backend request flow
Request ID middleware → security headers/CORS/body parsers → structured request logger → route → middleware (validation/authentication) → controller → service → Prisma → PostgreSQL → not-found / centralized error handler.

## Observability and error handling

- Every request receives a validated `X-Request-ID` or a generated UUID v4. The value is available as `req.id`, `res.locals.requestId`, and the response header.
- Structured JSON logs include timestamp, level, message, request ID, method, path, status, and duration. Query strings, request bodies, authorization headers, and cookie headers are not logged.
- Logger metadata is recursively redacted for sensitive keys and common free-form credential patterns. Logging failures never interrupt request handling.
- 404 and centralized error responses include the request ID. Production 5xx responses hide internal messages and stack traces.

Controllers handle HTTP concerns. Services contain business rules. Add dedicated data-access abstractions when a module warrants them.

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
