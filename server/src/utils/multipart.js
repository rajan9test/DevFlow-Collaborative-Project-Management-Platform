import Busboy from 'busboy';

function requestError(message, statusCode = 400, code = 'INVALID_MULTIPART') {
  const error = new Error(message); error.statusCode = statusCode; error.code = code; return error;
}

/** Stream multipart input with hard file/field/part limits; never buffer an unbounded request. */
export function parseMultipartUpload(req, maxFileSizeBytes) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let uploadedFile = null;
    const fields = {};
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    let parser;
    try {
      parser = Busboy({
        headers: req.headers,
        limits: { fileSize: maxFileSizeBytes, files: 1, fields: 8, fieldSize: 8192, parts: 9 },
      });
    } catch {
      fail(requestError('Content-Type must be multipart/form-data with a valid boundary.'));
      return;
    }

    parser.on('field', (name, value, info) => {
      if (info?.nameTruncated || info?.valueTruncated || Object.hasOwn(fields, name)) {
        fail(requestError('Multipart fields are malformed or duplicated.'));
        return;
      }
      fields[name] = value;
    });
    parser.on('file', (fieldName, stream, info) => {
      if (fieldName !== 'file' || uploadedFile) {
        stream.resume();
        fail(requestError('Provide exactly one file using the file field.'));
        return;
      }
      const chunks = [];
      let total = 0;
      stream.on('data', (chunk) => { total += chunk.length; chunks.push(chunk); });
      stream.on('limit', () => fail(requestError('The uploaded file exceeds the maximum allowed size.', 413, 'ATTACHMENT_TOO_LARGE')));
      stream.on('error', fail);
      stream.on('end', () => {
        if (!stream.truncated && !settled) {
          uploadedFile = {
            originalFilename: info.filename,
            mimeType: info.mimeType,
            buffer: Buffer.concat(chunks, total),
          };
        }
      });
    });
    parser.on('filesLimit', () => fail(requestError('Only one file upload per request is supported.')));
    parser.on('fieldsLimit', () => fail(requestError('Too many multipart fields.')));
    parser.on('partsLimit', () => fail(requestError('Too many multipart parts.')));
    parser.on('error', () => fail(requestError('Malformed multipart request.')));
    parser.on('close', () => {
      if (settled) return;
      if (!uploadedFile) return fail(requestError('No file was provided.'));
      settled = true;
      resolve({ fields, file: uploadedFile });
    });
    req.pipe(parser);
  });
}
