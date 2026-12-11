import { Link, useLocation, useParams } from 'react-router-dom';
import FilterControls from '../features/savedViews/FilterControls.jsx';
import SavedViewsPanel from '../features/savedViews/SavedViewsPanel.jsx';
import { useUrlFilters } from '../features/savedViews/useUrlFilters.js';

function Preview({ scope }) {
  const { filters, valid, invalid, applyFilters } = useUrlFilters(scope);
  const location = useLocation();
  return <>
    <FilterControls key={location.search} scope={scope} filters={filters} invalid={invalid} onApply={applyFilters} />
    <SavedViewsPanel scope={scope} filters={valid ? filters : null} onApply={applyFilters} api={null} />
  </>;
}

export default function SavedViewsPage() {
  const { organizationId, scope: routeScope } = useParams();
  const scope = routeScope === 'tasks' ? 'TASK' : routeScope === 'projects' ? 'PROJECT' : null;
  const base = '/organizations/' + encodeURIComponent(organizationId) + '/saved-views/';
  return <main className="shell">
    <nav className="nav"><Link className="brand" to="/">◈ DevFlow</Link><span className="nav-note">Saved views preview</span></nav>
    <h1>Saved views preview</h1>
    <p role="status">Non-production prototype. No saved-view network requests or persistence are enabled before backend issue #148 is integrated.</p>
    <nav aria-label="Saved view type" className="actions">
      <Link className="secondary" to={base + 'tasks'}>Task views</Link>
      <Link className="secondary" to={base + 'projects'}>Project views</Link>
      <Link className="secondary" to="/projects">Projects</Link>
    </nav>
    {scope ? <Preview key={scope} scope={scope} /> : <p role="alert">Choose tasks or projects.</p>}
  </main>;
}
