function createRequestError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Reads a multipart/form-data request stream with a strict byte limit,
 * extracting form fields and the uploaded file part.
 */
export async function parseMultipartUpload(req, maxFileSizeBytes) {
  const contentType = req.headers['content-type'] || '';
  const boundaryMatch = contentType.match(/multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw createRequestError('Content-Type must be multipart/form-data with a valid boundary', 400);
  }

  const boundary = boundaryMatch[1] || boundaryMatch[2];
  // Allow modest overhead for multipart headers and form fields
  const maxBodyBytes = maxFileSizeBytes + 64 * 1024;

  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBodyBytes) {
      throw createRequestError(`Payload exceeds maximum allowed size of ${maxFileSizeBytes} bytes`, 413);
    }
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks);
  const boundaryBuffer = Buffer.from(`--${boundary}`);
  const parts = [];

  let start = body.indexOf(boundaryBuffer);
  if (start === -1) {
    throw createRequestError('Malformed multipart payload: missing boundary', 400);
  }

  while (start !== -1) {
    const next = body.indexOf(boundaryBuffer, start + boundaryBuffer.length);
    if (next === -1) break;

    let part = body.subarray(start + boundaryBuffer.length, next);
    // Strip leading CRLF and trailing CRLF
    if (part.subarray(0, 2).toString() === '\r\n') part = part.subarray(2);
    if (part.subarray(part.length - 2).toString() === '\r\n') part = part.subarray(0, part.length - 2);

    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd !== -1) {
      const rawHeaders = part.subarray(0, headerEnd).toString('utf8');
      const content = part.subarray(headerEnd + 4);
      parts.push({ rawHeaders, content });
    }

    start = next;
  }

  const fields = {};
  let file = null;

  for (const part of parts) {
    const nameMatch = part.rawHeaders.match(/name="([^"]+)"/i);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1];
    const filenameMatch = part.rawHeaders.match(/filename="([^"]*)"/i);

    if (filenameMatch) {
      if (file) {
        throw createRequestError('Only a single file upload per request is supported', 400);
      }
      const typeMatch = part.rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);
      file = {
        fieldName,
        originalFilename: filenameMatch[1],
        mimeType: typeMatch ? typeMatch[1].trim() : '',
        buffer: part.content
      };
    } else {
      fields[fieldName] = part.content.toString('utf8');
    }
  }

  if (!file) {
    throw createRequestError('No file provided in multipart request', 400);
  }

  return { fields, file };
}
