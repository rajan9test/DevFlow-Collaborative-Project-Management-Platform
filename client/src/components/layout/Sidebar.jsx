import NavigationLinks from './NavigationLinks.jsx';

export default function Sidebar({ items }) {
  return (
    <aside className="layout-sidebar">
      <div className="layout-brand">
        ◈ DevFlow
      </div>

      <nav aria-label="Main navigation">
        <NavigationLinks items={items} />
      </nav>
    </aside>
  );
}