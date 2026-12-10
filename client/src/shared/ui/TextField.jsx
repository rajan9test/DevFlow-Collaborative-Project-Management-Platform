import { forwardRef, useId } from 'react';

/**
 * Labelled input with hint and inline error wiring.
 * - <label> is always associated via htmlFor/id.
 * - aria-invalid + aria-describedby point assistive tech to the hint and error text.
 */
const TextField = forwardRef(function TextField(
  { label, name, error, hint, type = 'text', required = false, endAdornment, className = '', ...inputProps },
  ref
) {
  const id = useId();
  const inputId = `${name}-${id}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`field ${error ? 'field--invalid' : ''} ${className}`.trim()}>
      <label className="field__label" htmlFor={inputId}>
        {label}
        {required && <span className="field__required" aria-hidden="true"> *</span>}
      </label>
      <div className="field__control">
        <input
          ref={ref}
          id={inputId}
          name={name}
          type={type}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="field__input"
          {...inputProps}
        />
        {endAdornment}
      </div>
      {hint && (
        <div id={hintId} className="field__hint">
          {hint}
        </div>
      )}
      {error && (
        <p id={errorId} className="field__error">
          <span aria-hidden="true">⚠ </span>
          {error}
        </p>
      )}
    </div>
  );
});

export default TextField;
