import crypto from 'node:crypto';
import path from 'node:path';

export const ALLOWED_MIME_TYPES = new Map([
  ['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/gif', '.gif'],
  ['image/webp', '.webp'], ['application/pdf', '.pdf'], ['text/plain', '.txt'],
]);

function validationError(message, statusCode = 400) {
  const error = new Error(message); error.statusCode = statusCode; error.code = 'INVALID_ATTACHMENT'; return error;
}

export function assertSafeOriginalFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim()) throw validationError('A filename is required.');
  const hasControlCharacter = [...filename].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
  if (filename.length > 255 || hasControlCharacter || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw validationError('The filename contains unsupported characters.');
  }
}

export function verifyFileSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  switch (mimeType) {
    case 'image/jpeg': return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png': return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    case 'image/gif': return ['GIF87a','GIF89a'].includes(buffer.subarray(0,6).toString('ascii'));
    case 'image/webp': return buffer.length >= 12 && buffer.subarray(0,4).toString('ascii') === 'RIFF' && buffer.subarray(8,12).toString('ascii') === 'WEBP';
    case 'application/pdf': return buffer.subarray(0,5).toString('ascii') === '%PDF-';
    case 'text/plain':
      for (const byte of buffer.subarray(0,4096)) {
        if (byte === 0 || (byte < 0x20 && ![0x09,0x0a,0x0d].includes(byte))) return false;
      }
      return true;
    default: return false;
  }
}

export function validateUploadedFile({ buffer, mimeType, originalFilename, maxSizeBytes }) {
  assertSafeOriginalFilename(originalFilename);
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw validationError('The uploaded file is empty.');
  if (!Number.isSafeInteger(maxSizeBytes) || maxSizeBytes <= 0) throw new Error('Attachment size limit is not configured correctly.');
  if (buffer.length > maxSizeBytes) {
    const error = validationError('The uploaded file exceeds the maximum allowed size.', 413);
    error.code = 'ATTACHMENT_TOO_LARGE';
    throw error;
  }
  const normalizedMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  const extension = ALLOWED_MIME_TYPES.get(normalizedMime);
  if (!extension) {
    const error = validationError('This file type is not allowed.', 415);
    error.code = 'UNSUPPORTED_ATTACHMENT_TYPE';
    throw error;
  }
  const suppliedExtension = path.extname(originalFilename).toLowerCase();
  if (suppliedExtension && suppliedExtension !== extension) {
    const error = validationError('The filename extension does not match the detected file type.', 415);
    error.code = 'ATTACHMENT_TYPE_MISMATCH';
    throw error;
  }
  if (!verifyFileSignature(buffer, normalizedMime)) {
    const error = validationError('The file content does not match its declared type.', 415);
    error.code = 'ATTACHMENT_SIGNATURE_MISMATCH';
    throw error;
  }
  return { mimeType: normalizedMime, size: buffer.length, filename: `${crypto.randomUUID()}${extension}` };
}
