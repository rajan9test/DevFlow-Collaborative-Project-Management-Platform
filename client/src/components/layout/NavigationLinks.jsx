import { NavLink } from 'react-router-dom';

export default function NavigationLinks({
  items,
  onNavigate
}) {
  return (
    <ul className="layout-nav-list">
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              isActive
                ? 'layout-nav-link layout-nav-link-active'
                : 'layout-nav-link'
            }
          >
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}