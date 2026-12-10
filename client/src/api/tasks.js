const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

async function request(path, options = {}) {
  const token = localStorage.getItem('devflow_token');
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Request failed');
  return body.data;
}

export function getProjectTasks(projectId) { return request(`/projects/${projectId}/tasks?limit=100`); }
export function updateTaskStatus(taskId, status) {
  return request(`/tasks/${taskId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}
