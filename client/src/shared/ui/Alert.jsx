/**
 * Status banner for form-level feedback.
 * Errors use role="alert" (assertive); success/info use role="status" (polite).
 */
export default function Alert({ variant = 'info', title, children, id }) {
  const role = variant === 'error' ? 'alert' : 'status';
  return (
    <div id={id} className={`alert alert--${variant}`} role={role}>
      <span className="alert__icon" aria-hidden="true">{variant === 'error' ? '!' : variant === 'success' ? '✓' : 'i'}</span>
      <div>
        {title && <p className="alert__title">{title}</p>}
        {children && <div className="alert__body">{children}</div>}
      </div>
    </div>
  );
}
