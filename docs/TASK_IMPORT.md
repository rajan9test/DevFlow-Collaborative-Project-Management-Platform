# Task Import

Guides a user through **selecting a file → mapping columns → previewing validation → confirming → importing tasks**. Nothing is written to the database until the user explicitly confirms the preview.

## Where it lives

| Layer | Files |
| --- | --- |
| Page + route | `client/src/features/task-import/TaskImportPage.jsx`, routes in `client/src/App.jsx` (`/import`, `/projects/:projectId/import`) |
| Wizard | `client/src/features/task-import/TaskImportWizard.jsx` |
| Reusable UI | `FileDropzone.jsx`, `ColumnMapping.jsx`, `PreviewTable.jsx`, `StepIndicator.jsx`, `ErrorAlert.jsx` |
| Client helpers | `csv.js`, `mapping.js`, `file-validation.js`, `constants.js`, `api.js` |
| Shared API client | `client/src/lib/api.js` |
| API | `server/src/routes/task-import.routes.js`, `server/src/controllers/task-import.controller.js`, `server/src/services/task-import.service.js`, `server/src/utils/csv.js` |

The dev server proxies `/api` to the Express app (`VITE_API_PROXY`, default `http://localhost:5000`), so application code always uses the relative base URL `/api/v1` (overridable with `VITE_API_URL`). No localhost URL is embedded in application code.

## User flow

1. **Choose file** – CSV or TSV, up to 1 MB, first row is the header. File extension, content type, emptiness and size are checked *before* reading/uploading.
2. **Map columns** – one select per task field (`Title`, `Description`, `Status`, `Priority`, `Due date`). Common headers are auto-mapped. `Title` is required.
3. **Preview** – the server parses and validates the raw text. A summary shows total/ready/error rows and the table lists every row with its row number and exact problems.
4. **Confirm** – the user must tick *“I reviewed the preview…”* before the import button enables.
5. **Done** – shows how many tasks were imported and offers another import.

## File and size rules

- Accepted extensions: `.csv`, `.tsv`
- Accepted content types: `text/csv`, `text/plain`, `text/tab-separated-values`, `application/csv`, `application/vnd.ms-excel` (empty/`application/octet-stream` is tolerated because browsers are inconsistent)
- Maximum size: **1 MB** (`MAX_FILE_SIZE_BYTES`)
- Maximum rows per import: **1,000**
- Maximum title length: **200**; maximum description length: **2,000**

The client checks are only a fast first pass. The server re-parses the raw text and re-validates everything. Rows with a different number of cells than the header are rejected rather than silently truncating extra columns or accepting missing values.

## Validation rules

| Field | Rule | Example error |
| --- | --- | --- |
| `title` | Required, trimmed, ≤ 200 chars | `Title is required.` |
| `description` | Optional, ≤ 2,000 chars | `Description must be 2000 characters or fewer…` |
| `status` | Optional; `TODO`, `IN_PROGRESS`, `DONE` (aliases such as `in progress`, `completed` accepted) | `Status "BLOCKED" is not recognized…` |
| `priority` | Optional; `LOW`, `MEDIUM`, `HIGH`, `URGENT` (`normal` → `MEDIUM`, `critical` → `URGENT`) | `Priority "1" is not recognized…` |
| `dueDate` | Optional; `YYYY-MM-DD` or an ISO date; must be a real calendar date | `"2026-02-30" is not a real calendar date…` |

Defaults: `status = TODO`, `priority = MEDIUM`, `description = null`, `dueDate = null`.

## API contract (v1)

All endpoints require `Authorization: Bearer <JWT>` and use the shared `requireAuth` middleware. The server re-checks organization membership for the project; client state is never trusted for authorization.

### `POST /api/v1/projects/:projectId/imports/preview`

```json
{
  "csvText": "Title,Status\nFix login,TODO\n",
  "mapping": { "title": "Title", "status": "Status" }
}
```

`200` response:

```json
{
  "success": true,
  "message": "Import preview ready",
  "data": {
    "columns": ["Title", "Status"],
    "mapping": { "title": "Title", "status": "Status" },
    "summary": { "total": 1, "valid": 1, "invalid": 0 },
    "rows": [
      {
        "rowNumber": 2,
        "values": { "title": "Fix login", "status": "TODO" },
        "normalized": { "title": "Fix login", "description": "", "status": "TODO", "priority": "MEDIUM", "dueDate": null },
        "errors": []
      }
    ]
  }
}
```

`rowNumber` is the spreadsheet-style row (header = 1).

### `POST /api/v1/projects/:projectId/imports/commit`

```json
{
  "csvText": "Title,Status\nFix login,TODO\n",
  "mapping": { "title": "Title", "status": "Status" },
  "confirm": true,
  "idempotencyKey": "11111111-1111-4111-8111-111111111111"
}
```

`201` response for a new import:

```json
{ "success": true, "message": "1 task(s) imported", "data": { "imported": 1, "projectId": "…", "idempotentReplay": false } }
```

A repeated request with the same key returns `200` and `idempotentReplay: true`.

The commit is **all-or-nothing**: `confirm` must be `true` and every row must be valid. Tasks and the import receipt are written in one Prisma transaction. Every commit includes a UUID `idempotencyKey`; retrying the same request with the same key returns the original result instead of creating duplicate tasks. Reusing a key with different CSV content, mapping, user, or project returns `409 IDEMPOTENCY_KEY_REUSED`.

### Error responses

| Status | Code | Meaning |
| --- | --- | --- |
| `400` | `INVALID_MAPPING` | `details.errors[]` lists the bad mapping entries |
| `400` | `INVALID_CSV`, `EMPTY_FILE`, `EMPTY_HEADER`, `DUPLICATE_HEADER`, `MISSING_HEADERS` | File could not be parsed |
| `400` | `NO_DATA_ROWS`, `TOO_MANY_ROWS` | Header exists but there is nothing/too much to import |
| `400` | `CONFIRMATION_REQUIRED`, `IDEMPOTENCY_KEY_REQUIRED` | Commit without explicit confirmation or valid UUID key |
| `409` | `IDEMPOTENCY_KEY_REUSED` | Same key reused with different CSV, mapping, user, or project |
| `401` | `UNAUTHENTICATED` | Missing/invalid/expired token or inactive account |
| `403` | `FORBIDDEN` | User is not a member of the project's organization |
| `404` | `PROJECT_NOT_FOUND` | Project does not exist |
| `422` | `IMPORT_HAS_ERRORS` | Row errors remain; `details.summary` and `details.rows` are returned |
| `200` | — | A previously completed import is replayed without duplicate task creation |

## UI states

- **Loading**: controls are disabled and buttons read `Validating…` / `Importing…`.
- **Empty**: a header-only file is rejected with a clear message; the preview table also has an empty state.
- **Error**: inline file/mapping errors, `ErrorAlert` for API failures, and row-level problems in the preview.
- **Retry**: preview can be retried safely. Commit retries reuse the same idempotency key, so a lost response cannot create a second batch.
- **Responsive**: mapping collapses to one column and the preview table scrolls horizontally on narrow screens.

## Accessibility

- A labelled progress list with `aria-current="step"`.
- Native `<label>`/`<select>`/`<input>` associations and a real file input.
- `aria-invalid` plus `aria-describedby` for field errors.
- Errors announced with `role="alert"`; summary/status messages use live regions.
- The preview is a semantic table with a caption, column headers and row headers.
- Focus moves to the step heading after each transition; all actions are keyboard operable.

## Tests

```bash
npm run test -w client   # csv, file validation, mapping, api client, components, wizard integration
npm run test -w server   # CSV parser + import service (mapping, row errors, auth, confirm, retry)
```

Frontend coverage includes invalid files, preview errors, retry, and the “no commit before confirmation” rule. Backend coverage includes malformed row widths, date validation, mapping errors, project authorization, confirmation, all-or-nothing commit, idempotent retries, and retry after a database failure.

## Coordination notes

- `client/src/App.jsx` adds two routes and swaps the dead `/api-docs` link for the import entry point.
- `client/src/styles.css` only appends an import section scoped under import-specific class names; the landing-page rules are untouched.
- `.github/workflows/ci.yml` adds the frontend test step. Coordinate with other open frontend PRs that touch the shell, router or stylesheet.

## Limitations

- Import supports text CSV/TSV only (no Excel binary parsing).
- There is no project picker yet: the page accepts a project ID (route param or input) because the surrounding project/auth UI is still being built.
- Retrying a commit whose network response was lost could create duplicates; re-open the preview before retrying if you are unsure whether the first request reached the server.
