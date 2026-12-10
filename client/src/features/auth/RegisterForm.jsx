import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, PasswordField, TextField } from '../../shared/ui/index.js';
import { useForm } from '../../shared/hooks/useForm.js';
import { register as registerUser } from './authApi.js';
import PasswordChecklist from './PasswordChecklist.jsx';
import { validateRegister } from './validation.js';

const DUPLICATE_EMAIL_MESSAGE = 'An account with this email already exists.';

/**
 * Registration form: inline validation, password requirements checklist,
 * loading state and API error handling (validation errors, duplicate email, network).
 * Calls `onSuccess({ user, email })` once the account is created.
 */
export default function RegisterForm({ onSuccess }) {
  const { values, errors, register, validateAll, applyServerErrors } = useForm({
    initialValues: { name: '', email: '', password: '', confirmPassword: '' },
    validate: validateRegister
  });
  const [status, setStatus] = useState('idle'); // idle | submitting
  const [formError, setFormError] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (status === 'submitting') return;
    setFormError(null);
    if (!validateAll()) return;

    setStatus('submitting');
    abortRef.current = new AbortController();
    try {
      const user = await registerUser(values, { signal: abortRef.current.signal });
      setStatus('idle');
      onSuccess?.({ user, email: values.email.trim().toLowerCase() });
    } catch (error) {
      if (error.name === 'AbortError') return;
      setStatus('idle');
      if (error.status === 409) {
        applyServerErrors({ email: DUPLICATE_EMAIL_MESSAGE });
        setFormError({ duplicate: true, message: DUPLICATE_EMAIL_MESSAGE });
        return;
      }
      const hasFieldErrors = applyServerErrors(error.fieldErrors);
      setFormError({ message: hasFieldErrors ? 'Please fix the highlighted fields and try again.' : error.message });
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit} aria-describedby={formError ? 'register-error' : undefined}>
      {formError && (
        <Alert id="register-error" variant="error" title="We couldn't create your account">
          {formError.message}{' '}
          {formError.duplicate && (
            <Link to="/login" state={{ email: values.email.trim().toLowerCase() }}>
              Sign in instead
            </Link>
          )}
        </Alert>
      )}
      <TextField label="Full name" autoComplete="name" required error={errors.name} {...register('name')} />
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        error={errors.email}
        {...register('email')}
      />
      <PasswordField
        label="Password"
        autoComplete="new-password"
        required
        error={errors.password}
        hint={<PasswordChecklist password={values.password} />}
        {...register('password')}
      />
      <PasswordField
        label="Confirm password"
        autoComplete="new-password"
        required
        error={errors.confirmPassword}
        {...register('confirmPassword')}
      />
      <Button type="submit" className="button--primary button--block" loading={status === 'submitting'} loadingText="Creating account…">
        Create account
      </Button>
    </form>
  );
}
