import {
  ACCEPTED_FILE_EXTENSIONS,
  ACCEPTED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
} from './constants.js';

function fileExtension(name) {
  const lower = String(name || '').toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot === -1 ? '' : lower.slice(dot);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Validates a File before it is read or uploaded.
 * @param {File | null | undefined} file
 * @returns {{ valid: true } | { valid: false, error: string }}
 */
export function validateImportFile(file) {
  if (!file) {
    return { valid: false, error: 'Choose a CSV or TSV file to import.' };
  }

  const extension = fileExtension(file.name);
  if (!ACCEPTED_FILE_EXTENSIONS.includes(extension)) {
    return {
      valid: false,
      error: `Unsupported file type${extension ? ` "${extension}"` : ''}. Use ${ACCEPTED_FILE_EXTENSIONS.join(' or ')}.`,
    };
  }

  const mimeType = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (mimeType && mimeType !== 'application/octet-stream' && !ACCEPTED_MIME_TYPES.includes(mimeType)) {
    return { valid: false, error: `Unsupported file content type "${file.type}". Use a CSV or TSV text file.` };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected file is empty.' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `The file is ${formatBytes(file.size)}. The maximum size is ${formatBytes(MAX_FILE_SIZE_BYTES)}.`,
    };
  }

  return { valid: true };
}

export function readFileText(file) {
  if (file && typeof file.text === 'function') {
    return file.text();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read the selected file.'));
    reader.readAsText(file);
  });
}
