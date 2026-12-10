import crypto from 'crypto';

export const ALLOWED_MIME_TYPES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
  ['text/plain', '.txt']
]);

function createValidationError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Verifies that the file buffer's magic bytes match the declared MIME type.
 */
export function verifyFileSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  switch (mimeType) {
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/gif': {
      if (buffer.length < 6) return false;
      const header = buffer.subarray(0, 6).toString('ascii');
      return header === 'GIF87a' || header === 'GIF89a';
    }
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'text/plain': {
      // Reject null bytes and non-printable control characters (except tab, LF, CR)
      for (let i = 0; i < Math.min(buffer.length, 4096); i += 1) {
        const byte = buffer[i];
        if (byte === 0x00) return false;
        if (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) {
          return false;
        }
      }
      return true;
    }
    default:
      return false;
  }
}

/**
 * Rejects path traversal attempts or unsafe characters in user-supplied filenames.
 */
export function assertSafeOriginalFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim()) {
    throw createValidationError('Missing filename', 400);
  }
  if (filename.includes('\0') || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    throw createValidationError('Unsafe filename rejected', 400);
  }
}

/**
 * Generates an unpredictable server-side filename using a cryptographic UUID
 * and an extension derived strictly from the validated MIME type.
 */
export function generateServerFilename(mimeType) {
  const ext = ALLOWED_MIME_TYPES.get(mimeType);
  if (!ext) {
    throw createValidationError('Unsupported MIME type', 415);
  }
  return `${crypto.randomUUID()}${ext}`;
}

/**
 * Validates an uploaded file against size limits, MIME allowlist, filename safety, and magic bytes.
 */
export function validateUploadedFile({ buffer, mimeType, originalFilename, maxSizeBytes }) {
  assertSafeOriginalFilename(originalFilename);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createValidationError('Uploaded file is empty', 400);
  }

  if (buffer.length > maxSizeBytes) {
    throw createValidationError(`File exceeds maximum allowed size of ${maxSizeBytes} bytes`, 413);
  }

  const normalizedMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw createValidationError('Unsupported or disallowed MIME type', 415);
  }

  if (!verifyFileSignature(buffer, normalizedMime)) {
    throw createValidationError('File content does not match declared MIME type', 415);
  }

  return {
    mimeType: normalizedMime,
    size: buffer.length,
    serverFilename: generateServerFilename(normalizedMime)
  };
}
