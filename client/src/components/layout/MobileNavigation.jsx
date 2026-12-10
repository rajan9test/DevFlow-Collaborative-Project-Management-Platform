import NavigationLinks from './NavigationLinks.jsx';

export default function MobileNavigation({
  items,
  isOpen,
  onNavigate
}) {
  return (
    <nav
      id="layout-mobile-navigation"
      className="layout-mobile-navigation"
      aria-label="Mobile navigation"
      hidden={!isOpen}
    >
      <NavigationLinks
        items={items}
        onNavigate={onNavigate}
      />
    </nav>
  );
}