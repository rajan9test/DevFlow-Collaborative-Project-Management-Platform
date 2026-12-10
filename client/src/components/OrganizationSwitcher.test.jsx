import { describe, it, expect, vi, afterEach } from 'vitest';

import {
  render,
  screen,
  cleanup
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import '@testing-library/jest-dom/vitest';

import OrganizationSwitcher from './OrganizationSwitcher';

afterEach(cleanup);

const organizations = [
  {
    id: 'org-1',
    name: 'DevFlow Engineering',
    role: 'Admin'
  },
  {
    id: 'org-2',
    name: 'AI & ML Team',
    role: 'Member'
  }
];

describe('OrganizationSwitcher', () => {

  // Test 1: Display organizations

  it('displays available organizations', () => {

    render(
      <OrganizationSwitcher
        organizations={organizations}
        selectedId="org-1"
        onChange={vi.fn()}
      />
    );

    expect(
      screen.getByRole('option', {
        name: 'DevFlow Engineering'
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('option', {
        name: 'AI & ML Team'
      })
    ).toBeInTheDocument();

  });


  // Test 2: Display selected organization

  it('displays the selected organization', () => {

    render(
      <OrganizationSwitcher
        organizations={organizations}
        selectedId="org-1"
        onChange={vi.fn()}
      />
    );

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('org-1');

  });


  // Test 3: Switch organization

  it('allows users to switch organizations', async () => {

    const handleChange = vi.fn();

    const user = userEvent.setup();

    render(
      <OrganizationSwitcher
        organizations={organizations}
        selectedId="org-1"
        onChange={handleChange}
      />
    );

    await user.selectOptions(
      screen.getByRole('combobox'),
      'org-2'
    );

    expect(handleChange).toHaveBeenCalledWith('org-2');

  });


  // Test 4: Loading state

  it('displays the loading state', () => {

    render(
      <OrganizationSwitcher loading={true} />
    );

    expect(
      screen.getByText('Loading organizations...')
    ).toBeInTheDocument();

  });


  // Test 5: Empty state

  it('displays the empty state', () => {

    render(
      <OrganizationSwitcher organizations={[]} />
    );

    expect(
      screen.getByText('No organizations available.')
    ).toBeInTheDocument();

  });


  // Test 6: Error state

  it('displays the error state', () => {

    render(
      <OrganizationSwitcher error="Request failed" />
    );

    expect(
      screen.getByRole('alert')
    ).toHaveTextContent('Unable to load organizations.');

  });


  // Test 7: Retry functionality

  it('allows users to retry after an error', async () => {

    const handleRetry = vi.fn();

    const user = userEvent.setup();

    render(
      <OrganizationSwitcher
        error="Request failed"
        onRetry={handleRetry}
      />
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Try again'
      })
    );

    expect(handleRetry).toHaveBeenCalledTimes(1);

  });


  // Test 8: Invalid organization ID

  it('handles an invalid selected organization', () => {

    render(
      <OrganizationSwitcher
        organizations={organizations}
        selectedId="invalid-id"
        onChange={vi.fn()}
      />
    );

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('');

  });


  // Test 9: Keyboard accessibility

  it('allows keyboard focus on the selector', async () => {

    const user = userEvent.setup();

    render(
      <OrganizationSwitcher
        organizations={organizations}
        selectedId="org-1"
        onChange={vi.fn()}
      />
    );

    await user.tab();

    expect(
      screen.getByRole('combobox')
    ).toHaveFocus();

  });

});