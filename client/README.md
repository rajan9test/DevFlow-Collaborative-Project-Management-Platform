# DevFlow frontend

## Profile and account settings

Open **Profile & settings** from the home-page navigation, or go directly to
`/settings`. The page currently provides an accessible, responsive scaffold
and distinguishes proposed APIs awaiting merge/reconciliation from features
that the backend does not support. It does not show placeholder user details,
accept profile edits, or report successful saves.

- **Current-user profile:** PR #192 proposes `GET /api/v1/users/me` returning
  `id`, `name`, and `email`. It remains open and is not available on current
  `main`; the page does not call it yet.
- **Password change:** PR #115 proposes `PATCH /api/users/me/password`, but it
  remains open and needs reconciliation with the shared authentication
  middleware and the versioned `/api/v1` route convention. It is not available
  on current `main`.
- **Account deactivation:** PR #88 proposes
  `POST /api/v1/users/me/deactivate` with explicit confirmation. It remains
  open and is not available on current `main`.
- **Profile editing and avatar:** The current backend has no profile-update or
  avatar-upload API. The `User` model has no bio or avatar fields.
- **Account status:** The proposed current-user response includes only `id`,
  `name`, and `email`, so account status is not exposed by that contract.

The page does not call pending endpoints, store user data, or implement
unsupported actions. Recheck the referenced API contracts before integrating
them after their PRs merge.

## Development

From the repository root:

```sh
npm run dev -w client
npm test -w client
npm run build -w client
```

The component tests use Vitest, React Testing Library, and jsdom.
