import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';

afterEach(cleanup);

function renderAt(path) {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App />
    </MemoryRouter>
  );
}

describe('settings page', () => {
  it('is reachable from the existing home navigation', () => {
    renderAt('/');

    fireEvent.click(screen.getByRole('link', { name: 'Profile & settings' }));

    expect(
      screen.getByRole('heading', { name: 'Profile & account settings' })
    ).toBeTruthy();
  });

  it('distinguishes proposed APIs from unsupported profile features without fake actions', () => {
    renderAt('/settings');

    expect(screen.getByRole('heading', { name: 'Profile' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Account settings' })
    ).toBeTruthy();
    expect(screen.getAllByRole('status')).toHaveLength(5);
    expect(
      screen.getByRole('heading', { name: /current-user profile API.*PR #192.*pending merge/i })
    ).toBeTruthy();
    expect(
      screen.getByText(/does not fetch or display user information/i)
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /profile editing and avatar support unavailable/i })
    ).toBeTruthy();
    expect(
      screen.getByText(/no profile-update API, bio or avatar fields, or avatar-upload API/i)
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /password change.*PR #115.*pending backend reconciliation/i })
    ).toBeTruthy();
    expect(
      screen.getByText(/shared authentication middleware and versioned API route/i)
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /account deactivation.*PR #88.*pending merge/i })
    ).toBeTruthy();
    expect(
      screen.getByText(/no deactivation action is offered here/i)
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Account status unavailable' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
