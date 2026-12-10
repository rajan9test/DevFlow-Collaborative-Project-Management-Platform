/**
 * Client-side validation rules for the auth forms.
 * They mirror the server contract (issues #9/#10) so users get instant feedback,
 * but the server remains the source of truth.
 */

export const PASSWORD_MIN_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const passwordRules = [
  { id: 'length', label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (v) => v.length >= PASSWORD_MIN_LENGTH },
  { id: 'letter', label: 'At least one letter', test: (v) => /[A-Za-z]/.test(v) },
  { id: 'number', label: 'At least one number', test: (v) => /\d/.test(v) }
];

export function validateEmail(email) {
  const value = email.trim();
  if (!value) return 'Email is required.';
  if (!EMAIL_PATTERN.test(value)) return 'Enter a valid email address, like name@example.com.';
  return undefined;
}

export function validateLogin({ email, password }) {
  const errors = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  if (!password) errors.password = 'Password is required.';
  return errors;
}

export function validateRegister({ name, email, password, confirmPassword }) {
  const errors = {};
  const trimmedName = name.trim();
  if (!trimmedName) errors.name = 'Full name is required.';
  else if (trimmedName.length < 2) errors.name = 'Name must be at least 2 characters.';
  else if (trimmedName.length > 80) errors.name = 'Name must be 80 characters or fewer.';

  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;

  if (!password) errors.password = 'Password is required.';
  else {
    const failed = passwordRules.find((rule) => !rule.test(password));
    if (failed) errors.password = `Password needs: ${failed.label.toLowerCase()}.`;
  }

  if (!confirmPassword) errors.confirmPassword = 'Please confirm your password.';
  else if (password && confirmPassword !== password) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}
