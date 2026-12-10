import 'dotenv/config';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateEnv } from '../config/env.schema.js';

function isExactOrigin(rawUrl, parsedUrl) {
  return (
    parsedUrl.origin === rawUrl &&
    parsedUrl.pathname === '/' &&
    parsedUrl.search === '' &&
    parsedUrl.hash === '' &&
    parsedUrl.username === '' &&
    parsedUrl.password === '' &&
    !rawUrl.endsWith('/')
  );
}

/**
 * Validates that environment variables satisfy production release requirements
 * without exposing secret values in output or summaries.
 *
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {{
 *   ok: true,
 *   summary: {
 *     nodeEnv: 'production',
 *     port: number,
 *     clientOriginProtocol: string,
 *     databaseHasSslMode: boolean,
 *     jwtExpiresIn: string
 *   },
 *   warnings: string[]
 * }}
 */
export function validateProductionConfig(rawEnv = process.env) {
  const issues = [];

  if (rawEnv.NODE_ENV !== 'production') {
    issues.push('- NODE_ENV: must be set to "production" for production releases');
  }

  let validated;
  try {
    validated = validateEnv({ ...rawEnv, NODE_ENV: 'production' });
  } catch (error) {
    const schemaLines = String(error?.message || '')
      .split('\n')
      .filter((line) => line.startsWith('- '));
    if (schemaLines.length > 0) {
      issues.push(...schemaLines);
    } else {
      issues.push('- ENVIRONMENT: configuration validation failed');
    }
  }

  let clientOriginProtocol;
  if (validated) {
    const parsedClientUrl = new URL(validated.clientUrl);
    clientOriginProtocol = parsedClientUrl.protocol;
    if (clientOriginProtocol !== 'https:') {
      issues.push('- CLIENT_URL: must use https:// in production');
    }
    if (!isExactOrigin(validated.clientUrl, parsedClientUrl)) {
      issues.push(
        '- CLIENT_URL: must be an origin without a path, query, fragment, credentials, or trailing slash (e.g. https://app.example.com)'
      );
    }
  }

  if (issues.length > 0) {
    const uniqueIssues = [...new Set(issues)];
    throw new Error(`Production preflight failed:\n${uniqueIssues.join('\n')}`);
  }

  const warnings = [];
  const parsedDb = new URL(validated.databaseUrl);
  const databaseHasSslMode = parsedDb.searchParams.has('sslmode');
  if (!databaseHasSslMode) {
    warnings.push(
      'DATABASE_URL does not specify an sslmode query parameter (e.g. ?sslmode=require)'
    );
  }

  return {
    ok: true,
    summary: {
      nodeEnv: validated.nodeEnv,
      port: validated.port,
      clientOriginProtocol,
      databaseHasSslMode,
      jwtExpiresIn: validated.jwtExpiresIn,
    },
    warnings,
  };
}

const isCliEntry =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntry) {
  try {
    const result = validateProductionConfig(process.env);
    console.log('Production preflight passed:', JSON.stringify(result.summary));
    for (const warning of result.warnings) {
      console.warn(`Warning: ${warning}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
