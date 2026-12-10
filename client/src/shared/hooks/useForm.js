import { useCallback, useRef, useState } from 'react';

/**
 * Small form-state hook with "validate on blur, re-validate on change" behaviour.
 *
 * - Errors only appear after a field is touched (blurred) or the form is submitted,
 *   so users are not shouted at while they are still typing.
 * - Once a field shows an error it re-validates on every keystroke so the message
 *   clears as soon as the input becomes valid.
 * - On submit every field is validated and focus moves to the first invalid one.
 */
export function useForm({ initialValues, validate, fieldOrder = Object.keys(initialValues) }) {
  const [values, setValues] = useState(initialValues);
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const refs = useRef({});

  const clientErrors = validate(values);
  const errors = {};
  fieldOrder.forEach((field) => {
    if (serverErrors[field]) errors[field] = serverErrors[field];
    else if (touched[field] && clientErrors[field]) errors[field] = clientErrors[field];
  });

  const register = useCallback(
    (name) => ({
      name,
      value: values[name],
      ref: (node) => {
        refs.current[name] = node;
      },
      onChange: (event) => {
        const { value } = event.target;
        setValues((prev) => ({ ...prev, [name]: value }));
        setServerErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
      },
      onBlur: () => setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true }))
    }),
    [values]
  );

  /** Validate everything; returns true when valid, otherwise focuses the first invalid field. */
  const validateAll = useCallback(() => {
    setTouched(Object.fromEntries(fieldOrder.map((field) => [field, true])));
    const firstInvalid = fieldOrder.find((field) => clientErrors[field]);
    if (firstInvalid) {
      refs.current[firstInvalid]?.focus();
      return false;
    }
    return true;
  }, [clientErrors, fieldOrder]);

  /** Show server-side field errors and focus the first one. */
  const applyServerErrors = useCallback(
    (fieldErrors = {}) => {
      const relevant = Object.fromEntries(Object.entries(fieldErrors).filter(([field]) => fieldOrder.includes(field)));
      setServerErrors(relevant);
      const first = fieldOrder.find((field) => relevant[field]);
      if (first) refs.current[first]?.focus();
      return Object.keys(relevant).length > 0;
    },
    [fieldOrder]
  );

  return { values, setValues, errors, register, validateAll, applyServerErrors };
}
