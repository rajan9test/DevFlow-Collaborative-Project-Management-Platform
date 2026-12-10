# Audit Log Retention Policy & API

DevFlow implements a two-stage, bounded-batch retention system for audit records (`AuditLog` → `ArchivedAuditLog` → permanent purge) with environment-level configuration, dry-run previews, auditable execution history (`RetentionRun`), and compliance holds (`LegalHold`).

## Lifecycle Overview

```mermaid
flowchart LR
    A["AuditLog (Active)"] -->|"Age >= AUDIT_RETENTION_DAYS (bounded batches)"| B["ArchivedAuditLog (Cold Archive)"]
    B -->|"Archived >= AUDIT_ARCHIVE_RETENTION_DAYS AND no ACTIVE LegalHold"| C["Permanently Purged"]
    B -->|"ACTIVE Org-wide or Record-level LegalHold"| D["Retained (skippedDueToHoldCount)"]
```

### Key Safety Guarantees

1. **Two-stage archival (`AuditLog` → `ArchivedAuditLog`):**
   - Active rows past `AUDIT_RETENTION_DAYS` are copied into `ArchivedAuditLog` (preserving the original UUID `id` and `originalCreatedAt`) and deleted from `AuditLog` in a per-batch transaction.
   - Because `createMany(..., { skipDuplicates: true })` reuses the original `id`, interrupted runs can be safely retried without creating duplicate archive rows or losing records.
2. **Legal & organization holds (`LegalHold`):**
   - Supports both **organization-wide holds** (`targetAuditLogId = null`) and **record-level holds** (`targetAuditLogId` set).
   - Multiple overlapping holds can exist independently; releasing one hold does not unblock purge if another `ACTIVE` hold still covers the organization or record.
   - Holds block **permanent purge only**—archival from `AuditLog` to `ArchivedAuditLog` still runs so active tables remain compact without losing data.
   - Purge executes an atomic PostgreSQL `DELETE ... USING (SELECT ... WHERE NOT EXISTS (... LegalHold ...) FOR UPDATE OF a SKIP LOCKED)` inside a transaction, preventing concurrent hold-creation races.
3. **No cascade deletion on `Organization`:**
   - `AuditLog` and `ArchivedAuditLog` intentionally omit `onDelete: Cascade` foreign keys to `Organization` so deleting an organization cannot bypass retention or active holds.
4. **Dry-run mode & auditable runs:**
   - Every execution (API or CLI, `dryRun: true` or `false`) creates a `RetentionRun` record tracking parameters, batch progress, `candidatesFound`, `archivedCount`, `purgedCount`, `skippedDueToHoldCount`, and sanitized failure messages.
   - Organization-scoped actions (`LEGAL_HOLD_PLACED`, `LEGAL_HOLD_RELEASED`, `RETENTION_RUN_EXECUTED`) also emit `AuditLog` events.

---

## Environment Configuration

Retention defaults are validated at startup in [`env.schema.js`](../server/src/config/env.schema.js) and documented in [`docs/ENVIRONMENT.md`](ENVIRONMENT.md):

| Variable                              | Default | Bounds                | Purpose                                                                         |
| ------------------------------------- | ------- | --------------------- | ------------------------------------------------------------------------------- |
| `AUDIT_RETENTION_DAYS`                | `90`    | `1–36500`             | Days active logs remain in `AuditLog` before archival                           |
| `AUDIT_ARCHIVE_RETENTION_DAYS`        | `365`   | `1–36500`             | Days archived logs remain in `ArchivedAuditLog` after `archivedAt` before purge |
| `AUDIT_RETENTION_BATCH_SIZE`          | `100`   | `1–1000`              | Maximum records processed per transaction batch                                 |
| `AUDIT_RETENTION_MAX_BATCHES_PER_RUN` | `100`   | `1–10000`             | Maximum batches executed in a single run                                        |
| `AUDIT_RETENTION_DRY_RUN`             | `false` | `'true'` \| `'false'` | Default dry-run flag when omitted by callers                                    |

---

## HTTP API Contract (`/api/v1`)

All endpoints are mounted under `/api/v1/organizations/:organizationId/retention` and enforce:

1. `requireAuth` (HS256 JWT + active DB user check)
2. `validateRequest` (strict Zod validation for params, query, and body)
3. `authorizeRoles(['OWNER', 'ADMIN'])` (database `Membership` lookup for `:organizationId`; JWT `orgId` claims are never trusted for authorization)

### 1. Get Retention Policy & Active Holds Summary

`GET /api/v1/organizations/:organizationId/retention/policy`

```json
{
  "success": true,
  "message": "Retention policy retrieved successfully",
  "data": {
    "policy": {
      "retentionDays": 90,
      "archiveRetentionDays": 365,
      "batchSize": 100,
      "maxBatchesPerRun": 100,
      "dryRun": false
    },
    "activeHoldsCount": 1
  }
}
```

### 2. List Retention Runs (Paginated)

`GET /api/v1/organizations/:organizationId/retention/runs?page=1&limit=20&mode=FULL&status=COMPLETED&dryRun=false`

Supports pagination (`page`, `limit`) via [`pagination.js`](../server/src/utils/pagination.js) and optional `mode` (`ARCHIVE` | `PURGE` | `FULL`), `status` (`RUNNING` | `COMPLETED` | `FAILED`), and `dryRun` (`true` | `false`) filters.

### 3. Trigger Retention Run or Dry-Run

`POST /api/v1/organizations/:organizationId/retention/runs`

Request body (all fields optional):

```json
{
  "mode": "FULL",
  "dryRun": true,
  "batchSize": 100,
  "maxBatches": 50,
  "retentionDays": 90,
  "archiveRetentionDays": 365
}
```

Dry-run response (`200 OK`):

```json
{
  "success": true,
  "message": "Retention dry-run completed successfully",
  "data": {
    "run": {
      "id": "...",
      "organizationId": "...",
      "mode": "FULL",
      "dryRun": true,
      "status": "COMPLETED",
      "batchesProcessed": 0,
      "candidatesFound": 5,
      "archivedCount": 0,
      "purgedCount": 0,
      "skippedDueToHoldCount": 2
    },
    "cutoffs": {
      "archiveCutoff": "2026-09-11T10:00:00.000Z",
      "purgeCutoff": "2025-12-10T10:00:00.000Z"
    },
    "preview": {
      "wouldArchiveCount": 3,
      "wouldPurgeCount": 0,
      "skippedDueToHoldCount": 2
    }
  }
}
```

### 4. List Legal Holds (Paginated)

`GET /api/v1/organizations/:organizationId/retention/holds?page=1&limit=20&status=ACTIVE`

### 5. Place a Legal Hold

`POST /api/v1/organizations/:organizationId/retention/holds`

```json
{
  "reason": "Q4 financial compliance audit",
  "targetAuditLogId": "optional-uuid-for-record-level-hold"
}
```

- Omit `targetAuditLogId` for an **organization-wide** hold.
- Supply `targetAuditLogId` for a **record-level** hold (must belong to `:organizationId` in `AuditLog` or `ArchivedAuditLog`, otherwise returns `404`).

### 6. Release a Legal Hold

`POST /api/v1/organizations/:organizationId/retention/holds/:holdId/release`

Marks the hold `RELEASED` (scoped strictly to `:organizationId`) and writes a `LEGAL_HOLD_RELEASED` audit entry.

---

## Background / CLI Execution

Run bounded retention across all organizations (or a single organization) from the repository root:

```bash
# Dry-run preview across all organizations
npm run retention:run -w server -- --dry-run

# Live bounded run for one organization
npm run retention:run -w server -- --mode=FULL --org=<organization-uuid> --batch-size=200 --max-batches=25
```

Supported CLI flags: `--dry-run`, `--no-dry-run`, `--mode=<ARCHIVE|PURGE|FULL>`, `--org=<uuid>`, `--batch-size=<1-1000>`, `--max-batches=<1-10000>`, `--retention-days=<1-36500>`, `--archive-retention-days=<1-36500>`.
