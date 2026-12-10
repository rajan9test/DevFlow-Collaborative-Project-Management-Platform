import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.env.TEST_DATABASE_URL || !process.env.TEST_DATABASE_URL.trim()) {
  console.error('TEST_DATABASE_URL is required to run PostgreSQL integration tests.');
  process.exitCode = 1;
} else {
  const result = spawnSync(
    process.execPath,
    ['--test', 'test/task.integration.test.js'],
    {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: { ...process.env, REQUIRE_TEST_DATABASE_URL: '1' },
      stdio: 'inherit'
    }
  );

  if (result.error) {
    console.error(`Unable to start PostgreSQL integration tests: ${result.error.message}`);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status === null ? 1 : result.status;
  }
}
