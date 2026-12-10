import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ColumnMapping from './ColumnMapping.jsx';

const headers = ['Title', 'Priority'];

describe('ColumnMapping', () => {
  it('renders an accessible select per field and shows sample values', () => {
    render(
      <ColumnMapping
        headers={headers}
        mapping={{ title: 'Title' }}
        sampleRow={['Fix login', 'HIGH']}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByRole('group', { name: /Map file columns to task fields/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue('Title');
    expect(screen.getByLabelText(/Priority/)).toHaveValue('');
    expect(screen.getByText(/Example:/)).toHaveTextContent('Fix login');
  });

  it('reports field errors and calls onChange with the field and column', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <ColumnMapping
        headers={headers}
        mapping={{ title: 'Title' }}
        errors={[{ field: 'priority', code: 'INVALID_VALUE', message: 'Priority is required.' }]}
        onChange={onChange}
      />
    );

    const priority = screen.getByLabelText(/Priority/);
    expect(priority).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Priority is required.')).toBeInTheDocument();

    await user.selectOptions(priority, 'Priority');
    expect(onChange).toHaveBeenCalledWith('priority', 'Priority');
  });

  it('disables every control while a request is in flight', () => {
    render(<ColumnMapping headers={headers} mapping={{}} disabled onChange={vi.fn()} />);
    expect(screen.getByLabelText(/Title/)).toBeDisabled();
    expect(screen.getByLabelText(/Priority/)).toBeDisabled();
  });
});
