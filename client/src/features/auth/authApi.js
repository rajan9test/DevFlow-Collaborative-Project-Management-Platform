import { apiRequest } from '../../shared/api/client.js';

/** POST /api/v1/auth/login — see issue #10. Resolves to `{ token, user }`. */
export function login({ email, password }, options) {
  return apiRequest('/v1/auth/login', { method: 'POST', body: { email: email.trim().toLowerCase(), password }, ...options });
}

/** POST /api/v1/auth/register — see issue #9. Resolves to the created user (without passwordHash). */
export function register({ name, email, password }, options) {
  return apiRequest('/v1/auth/register', {
    method: 'POST',
    body: { name: name.trim(), email: email.trim().toLowerCase(), password },
    ...options
  });
}
