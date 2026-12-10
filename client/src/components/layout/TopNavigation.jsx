export default function TopNavigation({
  isMenuOpen,
  onMenuToggle,
  menuButtonRef
}) {
  return (
    <header className="layout-top-navigation">

      <button
        ref={menuButtonRef}
        type="button"
        className="layout-menu-button"
        aria-label={
          isMenuOpen
            ? 'Close navigation'
            : 'Open navigation'
        }
        aria-expanded={isMenuOpen}
        aria-controls="layout-mobile-navigation"
        onClick={onMenuToggle}
      >
        <span aria-hidden="true">
          {isMenuOpen ? '✕' : '☰'}
        </span>
      </button>

      <span className="layout-top-title">
        Team workspace
      </span>

    </header>
  );
}