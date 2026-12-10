import test from 'node:test';
import assert from 'node:assert/strict';
import { sendError, sendSuccess } from '../src/utils/api-response.js';

function mockResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('sendSuccess emits the standard success envelope', () => {
  const res = mockResponse();
  const returned = sendSuccess(res, {
    message: 'User fetched successfully',
    data: { id: 'user-1' },
  });

  assert.equal(returned, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    success: true,
    message: 'User fetched successfully',
    data: { id: 'user-1' },
  });
});

test('sendSuccess supports command-style 201 and 202 responses with null data', () => {
  const created = mockResponse();
  sendSuccess(created, { statusCode: 201, message: 'Created' });
  assert.equal(created.statusCode, 201);
  assert.deepEqual(created.body, {
    success: true,
    message: 'Created',
    data: null,
  });

  const accepted = mockResponse();
  sendSuccess(accepted, { statusCode: 202, message: 'Accepted' });
  assert.equal(accepted.statusCode, 202);
  assert.equal(accepted.body.data, null);
});

test('sendSuccess normalizes invalid status codes and includes requestId only when provided', () => {
  const res = mockResponse();
  sendSuccess(res, { statusCode: 500, requestId: 'req-1' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.requestId, 'req-1');

  const withoutRequestId = mockResponse();
  sendSuccess(withoutRequestId);
  assert.equal('requestId' in withoutRequestId.body, false);
});

test('sendError emits the standard error envelope with optional validation details and correlation ID', () => {
  const res = mockResponse();
  sendError(res, {
    statusCode: 400,
    message: 'Validation failed',
    requestId: 'req-2',
    errors: [{ field: 'email', message: 'Invalid email' }],
  });

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, {
    success: false,
    message: 'Validation failed',
    requestId: 'req-2',
    errors: [{ field: 'email', message: 'Invalid email' }],
  });
});

test('sendError normalizes invalid status codes and omits empty optional fields', () => {
  const res = mockResponse();
  sendError(res, {
    statusCode: 200,
    message: 'Something went wrong',
    errors: [],
    stack: '',
  });

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, {
    success: false,
    message: 'Something went wrong',
  });
});

test('sendError supports a development stack without changing the base envelope', () => {
  const res = mockResponse();
  sendError(res, {
    statusCode: 500,
    message: 'Internal server error',
    stack: 'Error: test',
  });

  assert.deepEqual(res.body, {
    success: false,
    message: 'Internal server error',
    stack: 'Error: test',
  });
});
