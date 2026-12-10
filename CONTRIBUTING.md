# Contributing to DevFlow

## Student workflow

1. Browse open GitHub issues.
2. Comment that you want to work on an issue and wait for mentor assignment.
3. Work on one primary issue at a time.
4. Create a branch: `feature/issue-<number>-short-name`.
5. Keep changes focused and add or update tests.
6. Run checks before opening a pull request.
7. Reference the issue with `Closes #<issue-number>`.

## Code quality checks

Run the shared checks from the repository root before opening a pull request:

```bash
npm install
npm run lint
npm run format:check
npm test
npm run build
```

The test suite uses Node.js's built-in test runner. Add tests under the relevant workspace's
`test/` directory using the `*.test.js` naming convention.

If formatting needs to be applied, run `npm run format`. If ESLint reports automatically fixable
issues, run `npm run lint:fix`, review the changes, and rerun all checks.

## Pull request expectations

- Explain the problem and solution.
- Include screenshots for UI changes and API examples for backend changes.
- Mention tests run and schema or environment changes.
- Never commit secrets, `.env` files, dependencies or build output.

## Rules

- Never push directly to `main`.
- Do not work on an issue assigned to another student.
- Ask questions in the issue before making assumptions.
- Be respectful during code review.
