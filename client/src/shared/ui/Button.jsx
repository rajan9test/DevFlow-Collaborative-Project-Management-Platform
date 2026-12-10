/**
 * Primary action button with a built-in loading state.
 * While loading it stays focusable-but-inert via aria-disabled so screen readers
 * keep their place, and announces the busy label.
 */
export default function Button({ loading = false, loadingText = 'Please wait…', children, className = '', type = 'button', onClick, ...rest }) {
  const handleClick = (event) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  return (
    <button
      type={type}
      className={`button ${className}`.trim()}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={handleClick}
      {...rest}
    >
      {loading && <span className="spinner" aria-hidden="true" />}
      <span>{loading ? loadingText : children}</span>
    </button>
  );
}
