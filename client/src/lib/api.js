const DEFAULT_API_BASE_URL = '/api/v1';

export function resolveApiBaseUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

// Relative by default so the app works behind the Vite proxy or any reverse
// proxy. Deployments can override it with VITE_API_URL.
export const API_BASE_URL = resolveApiBaseUrl(import.meta.env?.VITE_API_URL);

export class ApiError extends Error {
  constructor(message, { status = 0, code, details, errors, cause } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.errors = errors;
    if (cause) this.cause = cause;
  }
}

export function getStoredToken(storage) {
  try {
    const tokenStorage = storage ?? globalThis.localStorage;
    return tokenStorage?.getItem('devflow_token') || null;
  } catch {
    return null;
  }
}

export async function apiRequest(path, {
  method = 'GET',
  body,
  token,
  headers = {},
  signal,
  fetchImpl = globalThis.fetch,
} = {}) {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const authToken = token === undefined ? getStoredToken() : token;
  const requestHeaders = { Accept: 'application/json', ...headers };
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  if (body !== undefined && !isFormData) requestHeaders['Content-Type'] = 'application/json';
  if (authToken) requestHeaders.Authorization = `Bearer ${authToken}`;

  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : (isFormData ? body : JSON.stringify(body)),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Unable to reach the server. Check your connection and try again.', { cause: error });
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new ApiError(payload?.message || `Request failed with status ${response.status}.`, {
      status: response.status,
      code: payload?.code,
      details: payload?.details,
      errors: payload?.errors,
    });
  }

  return payload;
}
