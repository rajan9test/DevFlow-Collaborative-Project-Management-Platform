# Saved views UI — issue #179 (non-production draft)

## Review resolution and scope

This revision preserves the latest upstream application routes, providers, authentication and test configuration. The temporary saved-views route is registered inside the existing ErrorBoundary route tree; the unconditional early return has been removed. The prototype explicitly disables all saved-view requests until issue [#148](https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues/148) is implemented and its contract is confirmed. Do not merge this as a completed saved-view feature.

Manual URL-backed filters now affect the actual project listing and project board. Both existing data loaders already retrieve all authorized pages before display; filtering the complete loaded collections avoids filtering a single paginated page. Existing board mutations continue to use their unfiltered underlying task state. Invalid URL filters fail closed until corrected or cleared. The prototype route `/organizations/:organizationId/saved-views/tasks` (or `projects`) displays filter controls and explicitly disabled persistence. It makes no saved-view network requests.

## Contract dependency

The existing shared client is `client/src/lib/api.js`. It supplies the /api/v1 prefix, reads the shared session and clears a rejected token; the adapter uses relative paths, validates the response envelope, and never passes a token. The adapter is deliberately unwired from the runtime until the backend lands. No additional authentication mechanism, storage, server migration or duplicate API client has been introduced.

Canonical task statuses: TODO, IN_PROGRESS, IN_REVIEW, BLOCKED, DONE. Priorities: LOW, MEDIUM, HIGH, URGENT. Project statuses: ACTIVE, COMPLETED, ARCHIVED, ON_HOLD. These are aligned with existing task/project code, not proof of the saved-view backend allowlist. Assignee/project UUID filters and project search remain proposed.

The test-only proposed contract uses organization-scoped /saved-views routes, PRIVATE/SHARED visibility and { success, data: { views } } list envelopes. Mutation actions require explicit server permission flags, with absent flags treated as denied. The final schema, API paths, visibility/ownership rules, capabilities, mutation envelopes, version/ETag conflict semantics, and tenant-scoped persistence must be agreed with #148. No optimistic concurrency guarantee is claimed; 409/412 handling is prepared but actual version preconditions are not implemented until the backend contract is known.

## Remaining work before merge

- Merge #148 with persistent storage, authorization, validation and tests.
- Replace provisional adapter with the confirmed contract, including version preconditions, and wire SavedViewsPanel into real task/project pages with authenticated organization context.
- Add contract-backed integration tests for real CRUD, authorization, tenant isolation and persistence. Existing tests use mocked transport only.
- Run client tests, build, lint and CI/Code Quality; workflow approval is required by upstream. Manual responsive and keyboard verification is still pending.

```sh
npm install
npm test -w client
npm run build -w client
npm run lint
npm run format:check
```

Tests added for canonical enums, existing route preservation, disabled preview, shared client/session and real host-page URL filtering. The full application and backend are not replaced.
