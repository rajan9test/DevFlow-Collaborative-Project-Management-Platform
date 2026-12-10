const API_BASE_URL = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

function buildHeaders({ token, organizationId } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (organizationId) {
    headers['x-organization-id'] = organizationId;
  }
  return headers;
}

function buildUrl(path, projectId) {
  const base = `${API_BASE_URL}${path}`;
  if (!projectId) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}projectId=${encodeURIComponent(projectId)}`;
}

async function extractErrorMessage(response, fallbackMessage) {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = await response.json();
      if (payload?.message) return payload.message;
    }
  } catch {
    // Ignore parse errors and use status fallback
  }
  return `${fallbackMessage} (HTTP ${response.status})`;
}

/**
 * Extracts the original filename from a Content-Disposition header.
 */
export function parseFilenameFromDisposition(dispositionHeader, fallbackName = 'attachment') {
  if (!dispositionHeader) return fallbackName;

  const utf8Match = dispositionHeader.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }

  const basicMatch = dispositionHeader.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i);
  const matched = basicMatch?.[1] || basicMatch?.[2];
  return matched ? matched.trim() : fallbackName;
}

/**
 * Lists attachments belonging to a task.
 */
export async function fetchTaskAttachments(taskId, { token, organizationId, projectId, signal } = {}) {
  const response = await fetch(
    buildUrl(`/api/tasks/${encodeURIComponent(taskId)}/attachments`, projectId),
    {
      method: 'GET',
      headers: buildHeaders({ token, organizationId }),
      signal
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Failed to load attachments'));
  }

  const payload = await response.json();
  return payload.data || [];
}

/**
 * Downloads an attachment as a Blob and triggers browser save preserving its original filename.
 */
export async function downloadAttachmentFile(
  attachmentId,
  { token, organizationId, projectId, fallbackName = 'attachment', signal } = {}
) {
  const response = await fetch(
    buildUrl(`/api/attachments/${encodeURIComponent(attachmentId)}/download`, projectId),
    {
      method: 'GET',
      headers: buildHeaders({ token, organizationId }),
      signal
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Failed to download attachment'));
  }

  const blob = await response.blob();
  const filename = parseFilenameFromDisposition(
    response.headers.get('content-disposition'),
    fallbackName
  );

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return { filename, size: blob.size };
}

/**
 * Deletes an attachment by ID.
 */
export async function deleteAttachmentById(
  attachmentId,
  { token, organizationId, projectId } = {}
) {
  const response = await fetch(
    buildUrl(`/api/attachments/${encodeURIComponent(attachmentId)}`, projectId),
    {
      method: 'DELETE',
      headers: buildHeaders({ token, organizationId })
    }
  );

  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Failed to delete attachment'));
  }

  return response.json();
}
