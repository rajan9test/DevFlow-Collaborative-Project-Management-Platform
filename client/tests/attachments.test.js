import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteAttachmentById,
  parseFilenameFromDisposition
} from '../src/api/attachments.js';

describe('Frontend Attachment API Client', () => {
  it('parses UTF-8 and quoted filenames from Content-Disposition headers', () => {
    assert.equal(
      parseFilenameFromDisposition(
        `attachment; filename="Release_Notes.txt"; filename*=UTF-8''Release%20Notes%20(v1).txt`
      ),
      'Release Notes (v1).txt'
    );

    assert.equal(
      parseFilenameFromDisposition('attachment; filename="report.pdf"'),
      'report.pdf'
    );

    assert.equal(
      parseFilenameFromDisposition('', 'fallback.bin'),
      'fallback.bin'
    );
  });

  it('sends authorized DELETE requests and surfaces backend errors', async () => {
    const originalFetch = globalThis.fetch;
    try {
      let capturedUrl = '';
      let capturedOptions = null;

      globalThis.fetch = async (url, options) => {
        capturedUrl = url;
        capturedOptions = options;
        return new Response(
          JSON.stringify({ success: true, message: 'Attachment deleted successfully' }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      };

      const res = await deleteAttachmentById('att-123', {
        token: 'jwt-token',
        organizationId: 'org-1',
        projectId: 'proj-1'
      });

      assert.equal(capturedUrl, '/api/attachments/att-123?projectId=proj-1');
      assert.equal(capturedOptions.method, 'DELETE');
      assert.equal(capturedOptions.headers.Authorization, 'Bearer jwt-token');
      assert.equal(capturedOptions.headers['x-organization-id'], 'org-1');
      assert.equal(res.success, true);

      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({ success: false, message: 'Only the uploader or a project admin can delete this attachment' }),
          { status: 403, headers: { 'content-type': 'application/json' } }
        );

      await assert.rejects(
        () => deleteAttachmentById('att-123', { token: 'jwt-token' }),
        /Only the uploader or a project admin/
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
