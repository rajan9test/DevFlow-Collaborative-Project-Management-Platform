import { API_BASE_URL, ApiError, apiRequest, getStoredToken } from '../../lib/api.js';

export function listTaskAttachments(taskId, options = {}) {
  return apiRequest(`/tasks/${encodeURIComponent(taskId)}/attachments`, options);
}

export function uploadTaskAttachment(taskId, file, options = {}) {
  const form = new FormData();
  form.append('file', file);
  return apiRequest(`/tasks/${encodeURIComponent(taskId)}/attachments`, {
    method: 'POST',
    body: form,
    ...options,
  });
}

export function deleteTaskAttachment(attachmentId, options = {}) {
  return apiRequest(`/attachments/${encodeURIComponent(attachmentId)}`, {
    method: 'DELETE',
    ...options,
  });
}

function filenameFromHeader(header, fallback) {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded); } catch { return fallback; }
  }
  const plain = header?.match(/filename="([^"]*)"/i)?.[1];
  return plain || fallback;
}

export async function downloadTaskAttachment(attachmentId, { token, fetchImpl = globalThis.fetch, signal } = {}) {
  const authToken = token === undefined ? getStoredToken() : token;
  const headers = authToken ? { Authorization: `Bearer ${authToken}` } : {};
  let response;
  try {
    response = await fetchImpl(`${API_BASE_URL}/attachments/${encodeURIComponent(attachmentId)}/download`, { headers, signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Unable to reach the server. Check your connection and try again.', { cause: error });
  }
  if (!response.ok) {
    let payload = null;
    try { payload = await response.json(); } catch { payload = null; }
    throw new ApiError(payload?.message || `Download failed with status ${response.status}.`, {
      status: response.status, code: payload?.code, details: payload?.details,
    });
  }
  return {
    blob: await response.blob(),
    filename: filenameFromHeader(response.headers.get('content-disposition'), 'attachment'),
  };
}
