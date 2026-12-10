import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockFetchResponse, mockPendingFetch, renderRoute } from '../test/utils.jsx';

const emailInput = () => screen.getByLabelText(/^email/i);
const passwordInput = () => screen.getByLabelText(/^password/i, { selector: 'input' });
const submitButton = () => screen.getByRole('button', { name: /sign in/i });

describe('LoginPage', () => {
  it('renders an accessible form with labelled fields', () => {
    renderRoute('/login');
    expect(screen.getByRole('heading', { level: 1, name: /sign in to devflow/i })).toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('type', 'email');
    expect(emailInput()).toHaveAttribute('autocomplete', 'email');
    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: /create an account/i })).toHaveAttribute('href', '/register');
  });

  it('shows inline errors on submit, focuses the first invalid field and does not call the API', async () => {
    const user = userEvent.setup();
    const fetchSpy = mockFetchResponse(200, {});
    renderRoute('/login');

    await user.click(submitButton());

    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(emailInput()).toHaveAttribute('aria-invalid', 'true');
    expect(emailInput()).toHaveAccessibleDescription(/email is required/i);
    expect(emailInput()).toHaveFocus();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('validates a field on blur and clears the error once fixed', async () => {
    const user = userEvent.setup();
    renderRoute('/login');

    await user.type(emailInput(), 'jane@');
    expect(screen.queryByText(/valid email/i)).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();

    await user.type(emailInput(), 'example.com');
    expect(screen.queryByText(/enter a valid email/i)).not.toBeInTheDocument();
  });

  it('toggles password visibility with an accessible button', async () => {
    const user = userEvent.setup();
    renderRoute('/login');
    const toggle = screen.getByRole('button', { name: /show password/i });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(passwordInput()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide password/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a loading state while signing in, then a success state', async () => {
    const user = userEvent.setup();
    const { spy, respond } = mockPendingFetch();
    renderRoute('/login');

    await user.type(emailInput(), ' Jane@Example.com ');
    await user.type(passwordInput(), 'secret123');
    await user.click(submitButton());

    const busy = screen.getByRole('button', { name: /signing in/i });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveAttribute('aria-disabled', 'true');

    const [url, init] = spy.mock.calls[0];
    expect(url).toBe('/api/v1/auth/login');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ email: 'jane@example.com', password: 'secret123' });

    respond(200, { success: true, data: { token: 'jwt-token', user: { name: 'Jane' } } });

    expect(await screen.findByRole('heading', { name: /you're signed in/i })).toBeInTheDocument();
    expect(screen.getByText(/welcome back, jane/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem('devflow.authToken')).toBe('jwt-token');
  });

  it('prevents duplicate submissions while a request is in flight', async () => {
    const user = userEvent.setup();
    const { spy } = mockPendingFetch();
    renderRoute('/login');
    await user.type(emailInput(), 'jane@example.com');
    await user.type(passwordInput(), 'secret123');
    await user.click(submitButton());
    await user.click(screen.getByRole('button', { name: /signing in/i }));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('shows a generic message for invalid credentials (401)', async () => {
    const user = userEvent.setup();
    mockFetchResponse(401, { success: false, message: 'Invalid credentials' });
    renderRoute('/login');
    await user.type(emailInput(), 'jane@example.com');
    await user.type(passwordInput(), 'wrongpass1');
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/incorrect email or password/i);
    expect(submitButton()).not.toHaveAttribute('aria-busy');
  });

  it('shows a friendly error when the server cannot be reached', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderRoute('/login');
    await user.type(emailInput(), 'jane@example.com');
    await user.type(passwordInput(), 'secret123');
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i);
  });

  it('shows rate-limit feedback (429)', async () => {
    const user = userEvent.setup();
    mockFetchResponse(429, undefined);
    renderRoute('/login');
    await user.type(emailInput(), 'jane@example.com');
    await user.type(passwordInput(), 'secret123');
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i);
  });

  it('shows a success banner and prefills the email after registration', async () => {
    renderRoute('/login', { registered: true, email: 'jane@example.com' });
    expect(screen.getByRole('status')).toHaveTextContent(/account created/i);
    expect(emailInput()).toHaveValue('jane@example.com');
    await waitFor(() => expect(passwordInput()).toHaveFocus());
  });
});
