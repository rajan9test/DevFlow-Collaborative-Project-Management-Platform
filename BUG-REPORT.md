# Bug Report

Bugs found while working on the task import feature. Entries follow the format of
[`.github/ISSUE_TEMPLATE/bug_report.md`](.github/ISSUE_TEMPLATE/bug_report.md).

---

## BUG 1 — Backend env test crashes on Windows instead of asserting the secret-safe failure

### Describe the bug

`server/tests/env.test.js` spawns a child Node process and imports a module by
interpolating a raw filesystem path into an ESM `import` statement. On Windows the
path looks like `C:\Users\...\server\src\config\env.js`, and Node's ESM loader rejects
it with `ERR_UNSUPPORTED_ESM_URL_SCHEME` ("Received protocol 'c:'"). The test therefore
fails before it can check that invalid environment configuration fails fast without
printing secrets. It passes on Linux/macOS because those paths start with `/`.

### Steps to reproduce

1. Use Windows.
2. `npm install` at the repository root.
3. Set `DATABASE_URL` and `JWT_SECRET`.
4. `npm run test -w server`.

### Expected behavior

The child process imports `server/src/config/env.js`, hits the invalid `JWT_SECRET`,
exits non-zero with `Invalid environment configuration: - JWT_SECRET: ...`, and the
test asserts the secret value is not printed.

### Actual behavior

The child process exits with:

```text
Error [ERR_UNSUPPORTED_ESM_URL_SCHEME]: Only URLs with a scheme in: file, data, and node
are supported by the default ESM loader. On Windows, absolute paths must be valid
file:// URLs. Received protocol 'c:'
```

### Environment

- Browser/OS: Windows (any), observed on Windows 11
- Node version: v26.14.0
- Commit/branch: `main` @ `332ec6b`

### Status

**Fixed.** Convert the path with `pathToFileURL(targetPath).href` before embedding it
in the generated module source (`server/tests/env.test.js`).

---

## BUG 2 — Home page “API documentation” link is a dead link

### Describe the bug

The landing page renders `<a className="secondary" href="/api-docs">API documentation</a>`,
but the client has no `/api-docs` route. The catch-all route (`path="*"`) renders the
home page again, so clicking the link silently reloads the same page.

### Steps to reproduce

1. Start the client (`npm run dev -w client`).
2. Open `/`.
3. Click **API documentation**.

### Expected behavior

An API documentation page (or a link to the published docs).

### Actual behavior

The URL changes to `/api-docs` but the home page is rendered again; nothing about the
API is shown.

### Environment

- Browser/OS: Any browser; observed on Windows 11
- Node version: v26.14.0
- Commit/branch: `main` @ `332ec6b`

### Status

**Partially fixed.** The dead link was replaced with a working “Import tasks” entry
point in `client/src/App.jsx`. A dedicated API documentation page is still a
follow-up; until then the API surface is documented in `docs/`.
