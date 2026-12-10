import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PreviewTable from './PreviewTable.jsx';

const preview = {
  columns: ['Title', 'Status'],
  mapping: { title: 'Title', status: 'Status' },
  summary: { total: 2, valid: 1, invalid: 1 },
  rows: [
    {
      rowNumber: 2,
      values: { title: 'Write docs', status: 'TODO' },
      normalized: { title: 'Write docs', status: 'TODO' },
      errors: [],
    },
    {
      rowNumber: 3,
      values: { title: '', status: 'BLOCKED' },
      normalized: { title: '', status: 'TODO' },
      errors: [
        { field: 'title', code: 'REQUIRED', message: 'Title is required.' },
        { field: 'status', code: 'INVALID_VALUE', message: 'Status "BLOCKED" is not recognized.' },
      ],
    },
  ],
};

describe('PreviewTable', () => {
  it('summarizes the preview and marks each row', () => {
    render(<PreviewTable preview={preview} />);

    expect(screen.getByLabelText('Preview summary')).toHaveTextContent('Rows in file2');
    expect(screen.getByLabelText('Preview summary')).toHaveTextContent('Ready to import1');
    expect(screen.getByLabelText('Preview summary')).toHaveTextContent('Rows with errors1');

    expect(screen.getByRole('table', { name: /Task import preview/i })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: '3' })).toBeInTheDocument();
    expect(screen.getAllByText('Error')).toHaveLength(1);
    expect(screen.getAllByText('Ready')).toHaveLength(1);
  });

  it('identifies the exact field and message for every row error', () => {
    render(<PreviewTable preview={preview} />);

    expect(screen.getByText('Title is required.')).toBeInTheDocument();
    expect(screen.getByText('Status "BLOCKED" is not recognized.')).toBeInTheDocument();
    expect(screen.getByText('Title:')).toBeInTheDocument();
    expect(screen.getByText('Status:')).toBeInTheDocument();
  });

  it('renders an empty state when there are no rows', () => {
    render(<PreviewTable preview={{ ...preview, summary: { total: 0, valid: 0, invalid: 0 }, rows: [] }} />);
    expect(screen.getByText('There are no rows to preview.')).toBeInTheDocument();
  });
});
