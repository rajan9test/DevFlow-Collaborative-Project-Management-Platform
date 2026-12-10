const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = import.meta.env.VITE_AUTH_TOKEN_STORAGE_KEY || 'accessToken';

function getAccessToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function fetchProjectActivities({ projectId, page = 1, limit = 20, signal }) {
  const token = getAccessToken();
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  const response = await fetch(
    `${API_BASE_URL}/projects/${encodeURIComponent(projectId)}/activities?${params}`,
    { method: 'GET', headers, signal, credentials: 'include' },
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.message || 'Unable to load activity right now.');
    error.status = response.status;
    throw error;
  }

  const data = payload?.data ?? payload;
  return {
    activities: Array.isArray(data?.activities) ? data.activities : [],
    pagination: data?.pagination ?? { page, totalPages: page },
  };
}
