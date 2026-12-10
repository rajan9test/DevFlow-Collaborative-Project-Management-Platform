/**
 * Token storage for the signed-in session.
 * Kept behind this tiny module so the logout/session strategy (issue #13) can
 * swap the mechanism (e.g. httpOnly cookies) without touching UI code.
 * sessionStorage is used so the token does not outlive the browser tab.
 */
const TOKEN_KEY = 'devflow.authToken';

export function saveSession(token) {
  if (!token) return;
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); the session then lasts for this page only.
  }
}

export function getSessionToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}
