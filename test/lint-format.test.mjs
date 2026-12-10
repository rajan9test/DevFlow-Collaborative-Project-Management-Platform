import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslintBin = path.join(rootDir, 'node_modules', 'eslint', 'bin', 'eslint.js');
const prettierBin = path.join(rootDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

function runNpm(args) {
  if (process.platform === 'win32') {
    return spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], {
      cwd: rootDir,
      encoding: 'utf8',
    });
  }
  return spawnSync('npm', args, { cwd: rootDir, encoding: 'utf8' });
}

function runBin(binPath, args, input) {
  return spawnSync(process.execPath, [binPath, ...args], {
    cwd: rootDir,
    encoding: 'utf8',
    input,
  });
}

test('lint scripts pass at root and across workspaces', () => {
  for (const args of [
    ['run', 'lint'],
    ['run', 'lint', '-w', 'client'],
    ['run', 'lint', '-w', 'server'],
  ]) {
    const result = runNpm(args);
    assert.equal(result.status, 0, `${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  }
});

test('ESLint flags undefined variables in server JavaScript', () => {
  const result = runBin(
    eslintBin,
    ['--stdin', '--stdin-filename', 'server/src/example.js'],
    'export function broken() {\n  return missingValue;\n}\n'
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /no-undef/);
});

test('ESLint flags React Hooks rule violations in client JSX', () => {
  const result = runBin(
    eslintBin,
    ['--stdin', '--stdin-filename', 'client/src/Sample.jsx'],
    "import { useEffect } from 'react';\nexport default function Sample({ ready }) {\n  if (ready) {\n    useEffect(() => {}, []);\n  }\n  return <div />;\n}\n"
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /react-hooks\/rules-of-hooks/);
});

test('ESLint ignores build output and Prisma migrations', () => {
  for (const target of ['client/dist/bundle.js', 'server/prisma/migrations/001/migration.js']) {
    const result = runBin(eslintBin, ['--stdin', '--stdin-filename', target], 'broken = undef;\n');
    assert.equal(result.status, 0, result.stderr || result.stdout);
  }
});

test('Prettier rejects unformatted code', () => {
  const result = runBin(
    prettierBin,
    ['--check', '--stdin-filepath', 'server/src/example.js'],
    'const   unformatted =   {a:1,b:2}\n'
  );
  assert.equal(result.status, 1, result.stderr || result.stdout);
  assert.match(result.stdout + result.stderr, /\(stdin\)/);
});

test('Prettier-formatted React code passes both Prettier and ESLint', () => {
  const sample = 'export function Badge({ label }) {\n  return <span>{label}</span>;\n}\n';
  const formatResult = runBin(
    prettierBin,
    ['--check', '--stdin-filepath', 'client/src/Badge.jsx'],
    sample
  );
  const lintResult = runBin(
    eslintBin,
    ['--stdin', '--stdin-filename', 'client/src/Badge.jsx'],
    sample
  );
  assert.equal(formatResult.status, 0, formatResult.stderr || formatResult.stdout);
  assert.equal(lintResult.status, 0, lintResult.stderr || lintResult.stdout);
});
