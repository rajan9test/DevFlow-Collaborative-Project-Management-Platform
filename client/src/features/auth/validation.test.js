import { describe, expect, it } from 'vitest';
import { validateEmail, validateLogin, validateRegister } from './validation.js';

describe('validateEmail', () => {
  it('requires a value', () => expect(validateEmail('  ')).toMatch(/required/));
  it('rejects malformed emails', () => expect(validateEmail('jane@example')).toMatch(/valid email/));
  it('accepts valid emails with surrounding whitespace', () => expect(validateEmail(' jane@example.com ')).toBeUndefined());
});

describe('validateLogin', () => {
  it('flags missing fields', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      email: 'Email is required.',
      password: 'Password is required.'
    });
  });
  it('passes with valid input', () => expect(validateLogin({ email: 'a@b.io', password: 'x' })).toEqual({}));
});

describe('validateRegister', () => {
  const valid = { name: 'Jane Doe', email: 'jane@example.com', password: 'secret123', confirmPassword: 'secret123' };

  it('passes with valid input', () => expect(validateRegister(valid)).toEqual({}));
  it('requires a name of at least 2 characters', () => {
    expect(validateRegister({ ...valid, name: ' ' }).name).toMatch(/required/);
    expect(validateRegister({ ...valid, name: 'J' }).name).toMatch(/at least 2/);
  });
  it('rejects weak passwords', () => {
    expect(validateRegister({ ...valid, password: 'short1', confirmPassword: 'short1' }).password).toMatch(/8 characters/);
    expect(validateRegister({ ...valid, password: 'longpassword', confirmPassword: 'longpassword' }).password).toMatch(/number/);
    expect(validateRegister({ ...valid, password: '12345678', confirmPassword: '12345678' }).password).toMatch(/letter/);
  });
  it('requires matching confirmation', () => {
    expect(validateRegister({ ...valid, confirmPassword: 'other123' }).confirmPassword).toMatch(/do not match/);
  });
});
