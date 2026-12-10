/**
 * Minimal JSON API client.
 *
 * The backend responds with the shared envelope `{ success, message, data, errors }`.
 * Any non-2xx response (or a network failure) is normalised into an `ApiError`
 * so UI code only has to handle a single error shape.
 */

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  /**
   * @param {string} message      Human readable message safe to show to users.
   * @param {object} [options]
   * @param {number} [options.status]       HTTP status (0 for network failures).
   * @param {Record<string,string>} [options.fieldErrors] Field-level messages keyed by field name.
   */
  constructor(message, { status = 0, fieldErrors = {} } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/**
 * Normalise the different validation-error shapes a server may return
 * (array of `{ path|field, message }`, a `{ field: message }` map, or a
 * Zod `flatten()` result) into `{ field: message }`.
 */
export function extractFieldErrors(errors) {
  if (!errors) return {};
  const result = {};
  const add = (field, message) => {
    if (!field || !message || result[field]) return;
    result[field] = Array.isArray(message) ? message[0] : String(message);
  };

  if (Array.isArray(errors)) {
    errors.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const path = item.path ?? item.field ?? item.param;
      add(Array.isArray(path) ? path[path.length - 1] : path, item.message ?? item.msg);
    });
    return result;
  }

  if (typeof errors === 'object') {
    const source = errors.fieldErrors && typeof errors.fieldErrors === 'object' ? errors.fieldErrors : errors;
    Object.entries(source).forEach(([field, message]) => add(field, message));
  }
  return result;
}

const DEFAULT_MESSAGES = {
  0: 'We could not reach the server. Check your connection and try again.',
  429: 'Too many attempts. Please wait a moment and try again.',
  500: 'Something went wrong on our side. Please try again shortly.'
};

/**
 * Perform a JSON request against the DevFlow API.
 * @returns {Promise<any>} the `data` field of a successful response (or the whole body if absent).
 */
export async function apiRequest(path, { method = 'GET', body, headers, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(DEFAULT_MESSAGES[0], { status: 0 });
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null; // Empty or non-JSON body (e.g. proxy error page).
  }

  if (!response.ok || payload?.success === false) {
    const status = response.status;
    const fallback = status >= 500 ? DEFAULT_MESSAGES[500] : DEFAULT_MESSAGES[status] || 'The request could not be completed.';
    // Never surface raw server messages for 5xx responses: they may leak internals.
    const message = status < 500 && payload?.message ? payload.message : fallback;
    throw new ApiError(message, { status, fieldErrors: extractFieldErrors(payload?.errors) });
  }

  return payload && 'data' in payload ? payload.data : payload;
}
