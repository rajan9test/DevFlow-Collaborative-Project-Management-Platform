import { apiRequest } from '../../lib/api.js';

export function previewTaskImport(projectId, { csvText, mapping }, options = {}) {
  return apiRequest(`/projects/${encodeURIComponent(projectId)}/imports/preview`, {
    method: 'POST',
    body: { csvText, mapping },
    ...options,
  });
}

export function commitTaskImport(projectId, { csvText, mapping, confirm = true, idempotencyKey }, options = {}) {
  return apiRequest(`/projects/${encodeURIComponent(projectId)}/imports/commit`, {
    method: 'POST',
    body: { csvText, mapping, confirm, idempotencyKey },
    ...options,
  });
}
