import { ApiError, apiRequest } from '../../lib/api.js';

export const MISSING_TOKEN = 'MISSING_TOKEN';
export const INVALID_RESPONSE = 'INVALID_RESPONSE';

const MESSAGES = {
  server: 'Something went wrong on our side. Please try again in a moment.',
  tooManyRequests: 'Too many attempts. Please wait a moment and try again.',
  invalidResponse: 'The server sent an unexpected response. Please try again.',
  missingToken: "We couldn't sign you in because the server didn't start a session. Please try again."
};

/**
 * Turn the shared validation envelope (`errors: [{ field: 'body.email', message }]`,
 * from server/src/middleware/validate-request.js) into `{ email: message }`.
 */
export function extractFieldErrors(errors) {
  if (!Array.isArray(errors)) return {};
  const fields = {};
  for (const item of errors) {
    const field = typeof item?.field === 'string' ? item.field.replace(/^(body|params|query)\./, '') : '';
    if (field && typeof item.message === 'string' && !fields[field]) fields[field] = item.message;
  }
  return fields;
}

/** Call the shared API client and enforce the `{ success, message, data }` envelope. */
async function authRequest(path, body, options = {}) {
  let payload;
  try {
    // token: null — auth endpoints are public, so never send (or clear) a stored session here.
    payload = await apiRequest(path, { method: 'POST', body, ...options, token: null });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error; // AbortError and programming errors pass through.
    error.fieldErrors = extractFieldErrors(error.errors ?? error.details?.errors);
    if (error.status >= 500) error.message = MESSAGES.server;
    else if (error.status === 429 && /^Request failed/.test(error.message)) error.message = MESSAGES.tooManyRequests;
    throw error;
  }
  if (payload?.success !== true) {
    throw new ApiError(payload?.success === false && payload.message ? payload.message : MESSAGES.invalidResponse, {
      status: 200,
      code: INVALID_RESPONSE
    });
  }
  return payload.data;
}

function readAccessToken(data) {
  return typeof data?.accessToken === 'string' ? data.accessToken.trim() : '';
}

/**
 * POST /api/v1/auth/login. Resolves to `{ accessToken, user }` (server/src/services/auth.service.js).
 * A "successful" response without a non-empty access token is a failed sign-in,
 * so no broken session is ever stored.
 */
export async function login({ email, password }, options) {
  const data = await authRequest('/auth/login', { email: email.trim().toLowerCase(), password }, options);
  const accessToken = readAccessToken(data);
  if (!accessToken) throw new ApiError(MESSAGES.missingToken, { status: 200, code: MISSING_TOKEN });
  return { accessToken, user: data.user ?? null };
}

/**
 * POST /api/v1/auth/register. The server creates the account and starts a session,
 * resolving to `{ accessToken, user }`. `accessToken` is '' if the response has none:
 * the account still exists, so the caller sends the user to sign in instead.
 */
export async function register({ name, email, password }, options) {
  const data = await authRequest('/auth/register', { name: name.trim(), email: email.trim().toLowerCase(), password }, options);
  return { accessToken: readAccessToken(data), user: data?.user ?? null };
}
