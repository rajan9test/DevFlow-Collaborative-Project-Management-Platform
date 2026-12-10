import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockFetchResponse, mockPendingFetch, renderRoute } from '../test/utils.jsx';

const field = (label) => screen.getByLabelText(new RegExp(`^${label}`, 'i'), { selector: 'input' });
const submitButton = () => screen.getByRole('button', { name: /create account/i });

async function fillValidForm(user, overrides = {}) {
  const values = { name: 'Jane Doe', email: 'jane@example.com', password: 'secret123', confirm: 'secret123', ...overrides };
  await user.type(field('full name'), values.name);
  await user.type(field('email'), values.email);
  await user.type(field('password'), values.password);
  await user.type(field('confirm password'), values.confirm);
}

describe('RegisterPage', () => {
  it('renders labelled fields with correct autocomplete hints', () => {
    renderRoute('/register');
    expect(screen.getByRole('heading', { level: 1, name: /create your account/i })).toBeInTheDocument();
    expect(field('full name')).toHaveAttribute('autocomplete', 'name');
    expect(field('email')).toHaveAttribute('autocomplete', 'email');
    expect(field('password')).toHaveAttribute('autocomplete', 'new-password');
    expect(field('confirm password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
  });

  it('validates every field on submit and focuses the first invalid one', async () => {
    const user = userEvent.setup();
    const fetchSpy = mockFetchResponse(201, {});
    renderRoute('/register');
    await user.click(submitButton());

    expect(screen.getByText('Full name is required.')).toBeInTheDocument();
    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(screen.getByText('Please confirm your password.')).toBeInTheDocument();
    expect(field('full name')).toHaveFocus();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('updates the password checklist live and flags mismatched confirmation', async () => {
    const user = userEvent.setup();
    renderRoute('/register');
    const checklist = within(field('password').closest('.field'));

    expect(checklist.getByText(/at least 8 characters/i)).toHaveTextContent('(not met)');
    await user.type(field('password'), 'abc12345');
    expect(checklist.getByText(/at least 8 characters/i)).toHaveTextContent('(met)');
    expect(checklist.getByText(/at least one number/i)).toHaveTextContent('(met)');

    await user.type(field('confirm password'), 'abc1234x');
    await user.tab();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('submits normalised data, shows loading, then redirects to login on success', async () => {
    const user = userEvent.setup();
    const { spy, respond } = mockPendingFetch();
    renderRoute('/register');
    await fillValidForm(user, { name: '  Jane Doe ', email: 'Jane@Example.COM' });
    await user.click(submitButton());

    expect(screen.getByRole('button', { name: /creating account/i })).toHaveAttribute('aria-busy', 'true');
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/v1/auth/register');
    expect(JSON.parse(init.body)).toEqual({ name: 'Jane Doe', email: 'jane@example.com', password: 'secret123' });

    respond(201, { success: true, data: { id: 'u1', name: 'Jane Doe', email: 'jane@example.com' } });

    expect(await screen.findByRole('heading', { name: /sign in to devflow/i })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
    expect(screen.getByRole('status')).toHaveTextContent(/account created/i);
    expect(screen.getByLabelText(/^email/i)).toHaveValue('jane@example.com');
  });

  it('handles a duplicate email (409) with an inline error and a sign-in link', async () => {
    const user = userEvent.setup();
    mockFetchResponse(409, { success: false, message: 'Email already registered' });
    renderRoute('/register');
    await fillValidForm(user);
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/already exists/i);
    expect(within(alert).getByRole('link', { name: /sign in instead/i })).toHaveAttribute('href', '/login');
    expect(field('email')).toHaveAttribute('aria-invalid', 'true');
    expect(field('email')).toHaveFocus();

    // Editing the field clears the server-side error.
    await user.type(field('email'), 'x');
    expect(field('email')).not.toHaveAttribute('aria-invalid');
  });

  it('maps server validation errors onto the matching fields', async () => {
    const user = userEvent.setup();
    mockFetchResponse(400, {
      success: false,
      message: 'Validation failed',
      errors: [{ path: ['password'], message: 'Password is too common.' }]
    });
    renderRoute('/register');
    await fillValidForm(user);
    await user.click(submitButton());

    expect(await screen.findByText('Password is too common.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/fix the highlighted fields/i);
    expect(field('password')).toHaveFocus();
  });

  it('shows a safe generic message for server errors', async () => {
    const user = userEvent.setup();
    mockFetchResponse(500, { success: false, message: 'TypeError: cannot read properties of undefined' });
    renderRoute('/register');
    await fillValidForm(user);
    await user.click(submitButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/something went wrong/i);
    expect(alert).not.toHaveTextContent(/TypeError/);
  });
});
