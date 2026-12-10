import { useId } from 'react';
import './OrganizationSwitcher.css';

export default function OrganizationSwitcher({
  organizations = [],
  selectedId = '',
  onChange,
  loading = false,
  error = null,
  onRetry
}) {
  const selectId = useId();

  if (loading) {
    return (
      <div className="org-switcher" role="status">
        Loading organizations...
      </div>
    );
  }

  if (error) {
    return (
      <div className="org-switcher" role="alert">
        <p>Unable to load organizations.</p>

        {onRetry && (
          <button
            className="org-retry"
            onClick={onRetry}
          >
            Try again
          </button>
        )}
      </div>
    );
  }

  if (organizations.length === 0) {
    return (
      <div className="org-switcher" role="status">
        No organizations available.
      </div>
    );
  }

  const selectedOrganization = organizations.find(
    (org) => org.id === selectedId
  );

  return (
    <div className="org-switcher">

      <div className="org-label">
        <label htmlFor={selectId}>
          YOUR ORGANIZATION
        </label>
      </div>

      <div className="org-control">

        <div className="org-avatar" aria-hidden="true">
          {selectedOrganization?.name
            ?.charAt(0)
            .toUpperCase() || 'O'}
        </div>

        <div className="org-details">

          <select
            id={selectId}
            className="org-select"
            value={selectedOrganization?.id || ''}
            onChange={(e) => onChange(e.target.value)}
          >
            {!selectedOrganization && (
              <option value="" disabled>
                Select organization
              </option>
            )}

            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>

          <span
            className="org-role"
            aria-live="polite"
          >
            {selectedOrganization
              ? `${selectedOrganization.role} · Active workspace`
              : 'Choose your workspace'}
          </span>

        </div>

      </div>

    </div>
  );
}