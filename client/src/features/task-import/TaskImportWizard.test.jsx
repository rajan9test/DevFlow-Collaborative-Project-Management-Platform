import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TaskImportWizard from './TaskImportWizard.jsx';
import { commitTaskImport, previewTaskImport } from './api.js';
import { ApiError } from '../../lib/api.js';
import { MAX_FILE_SIZE_BYTES } from './constants.js';

vi.mock('./api.js', () => ({
  previewTaskImport: vi.fn(),
  commitTaskImport: vi.fn(),
}));

const validPreview = {
  columns: ['Title', 'Status'],
  mapping: { title: 'Title', status: 'Status' },
  summary: { total: 1, valid: 1, invalid: 0 },
  rows: [
    {
      rowNumber: 2,
      values: { title: 'Task A', status: 'TODO' },
      normalized: { title: 'Task A', status: 'TODO' },
      errors: [],
    },
  ],
};

const invalidPreview = {
  ...validPreview,
  summary: { total: 1, valid: 0, invalid: 1 },
  rows: [
    {
      rowNumber: 2,
      values: { title: '', status: 'BLOCKED' },
      normalized: { title: '', status: 'TODO' },
      errors: [{ field: 'title', code: 'REQUIRED', message: 'Title is required.' }],
    },
  ],
};

function csvFile(content = 'Title,Status\nTask A,TODO\n', name = 'tasks.csv') {
  return new File([content], name, { type: 'text/csv' });
}

async function upload(user, file) {
  await user.upload(screen.getByLabelText(/Choose a CSV or TSV file/), file);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TaskImportWizard', () => {
  it('rejects an invalid file before calling the API', async () => {
    const user = userEvent.setup();
    render(<TaskImportWizard projectId="project-1" />);

    const oversized = new File([new Uint8Array(MAX_FILE_SIZE_BYTES + 1)], 'big.csv', { type: 'text/csv' });
    await upload(user, oversized);

    expect(await screen.findByRole('alert')).toHaveTextContent(/maximum size/i);
    expect(previewTaskImport).not.toHaveBeenCalled();
  });

  it('renders row-level preview errors and blocks confirmation', async () => {
    const user = userEvent.setup();
    previewTaskImport.mockResolvedValue({ data: invalidPreview });
    render(<TaskImportWizard projectId="project-1" />);

    await upload(user, csvFile());
    await user.click(await screen.findByRole('button', { name: /Preview import/i }));

    expect(await screen.findByText('Title is required.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue to confirm/i })).toBeDisabled();
    expect(commitTaskImport).not.toHaveBeenCalled();
  });

  it('retries a failed preview', async () => {
    const user = userEvent.setup();
    previewTaskImport
      .mockRejectedValueOnce(new ApiError('Server unavailable', { status: 503 }))
      .mockResolvedValueOnce({ data: validPreview });
    render(<TaskImportWizard projectId="project-1" />);

    await upload(user, csvFile());
    await user.click(await screen.findByRole('button', { name: /Preview import/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Server unavailable/);
    await user.click(screen.getByRole('button', { name: /Retry preview/i }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(previewTaskImport).toHaveBeenCalledTimes(2);
  });

  it('only commits after the user explicitly confirms the preview', async () => {
    const user = userEvent.setup();
    previewTaskImport.mockResolvedValue({ data: validPreview });
    commitTaskImport.mockResolvedValue({ data: { imported: 1, projectId: 'project-1' } });
    render(<TaskImportWizard projectId="project-1" />);

    await upload(user, csvFile());
    await user.click(await screen.findByRole('button', { name: /Preview import/i }));
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: /Continue to confirm/i }));

    const importButton = screen.getByRole('button', { name: /Import 1 task/i });
    expect(importButton).toBeDisabled();
    expect(commitTaskImport).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: /I reviewed the preview/i }));
    await user.click(importButton);

    await waitFor(() =>
      expect(commitTaskImport).toHaveBeenCalledWith(
        'project-1',
        expect.objectContaining({ confirm: true, mapping: { title: 'Title', status: 'Status' } })
      )
    );
    expect(await screen.findByText(/Imported/)).toHaveTextContent('Imported 1 task');
  });

  it('retries a failed commit', async () => {
    const user = userEvent.setup();
    previewTaskImport.mockResolvedValue({ data: validPreview });
    commitTaskImport
      .mockRejectedValueOnce(new ApiError('Import service unavailable', { status: 503 }))
      .mockResolvedValueOnce({ data: { imported: 1, projectId: 'project-1' } });
    render(<TaskImportWizard projectId="project-1" />);

    await upload(user, csvFile());
    await user.click(await screen.findByRole('button', { name: /Preview import/i }));
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: /Continue to confirm/i }));
    await user.click(screen.getByRole('checkbox', { name: /I reviewed the preview/i }));
    await user.click(screen.getByRole('button', { name: /Import 1 task/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Import service unavailable/);
    await user.click(screen.getByRole('button', { name: /Retry import/i }));

    expect(await screen.findByText(/Imported/)).toHaveTextContent('Imported 1 task');
    expect(commitTaskImport).toHaveBeenCalledTimes(2);
  });
});
