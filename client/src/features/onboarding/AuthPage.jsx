import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  clearAccessToken,
  getStoredToken,
  loginAccount,
  registerAccount,
  setAccessToken,
} from '../../lib/api.js';
import { getCurrentUser } from './api.js';

function formatAuthError(error) {
  if (Array.isArray(error?.errors) && error.errors.length > 0) {
    const details = error.errors
      .map((item) => item?.message)
      .filter(Boolean)
      .join(' ');
    if (details) return details;
  }
  return error?.message || 'Authentication failed';
}

export default function AuthPage({ mode }) {
  const registering = mode === 'register';
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(getStoredToken()));

  const next = params.get('next');
  const defaultDestination = registering ? '/onboarding' : '/dashboard';
  const destination =
    next?.startsWith('/') && !next.startsWith('//') && !next.includes('\\')
      ? next
      : defaultDestination;

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setCheckingSession(false);
      return undefined;
    }

    let active = true;
    getCurrentUser()
      .then((user) => {
        if (!active) return;
        if (user) {
          navigate(destination, { replace: true });
        } else {
          clearAccessToken();
          setCheckingSession(false);
        }
      })
      .catch(() => {
        if (!active) return;
        clearAccessToken();
        setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [destination, navigate]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = registering
        ? await registerAccount({ name, email, password })
        : await loginAccount({ email, password });
      setAccessToken(session.accessToken);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="onboarding-shell">
      <nav className="onboarding-nav">
        <Link className="brand" to="/">◈ DevFlow</Link>
        <Link to="/">Back home</Link>
      </nav>
      <section className="onboarding-content">
        <p className="eyebrow">YOUR WORKSPACE STARTS HERE</p>
        <h1>{registering ? 'Create your account' : 'Welcome back'}</h1>
        {checkingSession ? (
          <p role="status">Checking your session…</p>
        ) : (
          <>
            <form className="product-form" onSubmit={submit}>
              {registering && (
                <label>
                  Name
                  <input
                    required
                    minLength="2"
                    maxLength="100"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              )}
              <label>
                Email
                <input
                  required
                  type="email"
                  maxLength="254"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  minLength={registering ? 12 : 1}
                  maxLength="72"
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {registering && (
                  <small className="field-hint">
                    Use at least 12 characters with uppercase, lowercase, a number, and a symbol.
                  </small>
                )}
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="primary button" disabled={busy}>
                {busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
              </button>
            </form>
            <p>
              {registering ? 'Already have an account?' : 'New to DevFlow?'}{' '}
              <Link to={registering ? '/login' : '/register'}>
                {registering ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
