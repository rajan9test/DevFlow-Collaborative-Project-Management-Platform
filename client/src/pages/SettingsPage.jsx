import { Link } from 'react-router-dom';
import UnavailableNotice from '../components/UnavailableNotice.jsx';

function ProfileSection() {
  return (
    <section className="settings-card" aria-labelledby="profile-title">
      <div className="settings-card-heading">
        <span className="profile-placeholder" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z" />
          </svg>
        </span>
        <div>
          <p className="settings-eyebrow">PERSONAL INFORMATION</p>
          <h2 id="profile-title">Profile</h2>
        </div>
      </div>
      <UnavailableNotice title="Current-user profile API — PR #192 pending merge">
        PR #192 proposes GET /api/v1/users/me, but it is open and is not
        available on the current main branch. This page does not fetch or
        display user information until that API is available.
      </UnavailableNotice>
      <UnavailableNotice title="Profile editing and avatar support unavailable">
        The current backend has no profile-update API, bio or avatar fields, or
        avatar-upload API. Profile changes and uploads are not available.
      </UnavailableNotice>
    </section>
  );
}

function AccountSection() {
  return (
    <section className="settings-card" aria-labelledby="account-title">
      <div className="settings-card-heading">
        <span className="account-icon" aria-hidden="true">◎</span>
        <div>
          <p className="settings-eyebrow">ACCESS &amp; PREFERENCES</p>
          <h2 id="account-title">Account settings</h2>
        </div>
      </div>
      <UnavailableNotice title="Password change — PR #115 pending backend reconciliation">
        PR #115 proposes password changes, but it is open and unavailable on
        current main. Its endpoint still needs reconciliation with the shared
        authentication middleware and versioned API route before it can be
        integrated.
      </UnavailableNotice>
      <UnavailableNotice title="Account deactivation — PR #88 pending merge">
        PR #88 proposes POST /api/v1/users/me/deactivate with explicit
        confirmation, but it is open and unavailable on current main. No
        deactivation action is offered here.
      </UnavailableNotice>
      <UnavailableNotice title="Account status unavailable">
        The current-user API proposed in PR #192 returns only id, name, and
        email, so it does not provide account status. Account status cannot be
        displayed until the backend exposes it.
      </UnavailableNotice>
    </section>
  );
}

export default function SettingsPage() {
  return (
    <main className="settings-shell">
      <nav className="settings-nav" aria-label="Main navigation">
        <Link className="brand" to="/">◈ DevFlow</Link>
        <Link className="settings-nav-link" to="/">Back to home</Link>
      </nav>

      <header className="settings-heading">
        <p className="settings-eyebrow">YOUR WORKSPACE</p>
        <h1>Profile &amp; account settings</h1>
        <p>
          Profile and account tools will be available here when the supporting
          services are ready.
        </p>
      </header>

      <div className="settings-grid">
        <ProfileSection />
        <AccountSection />
      </div>

      <p className="settings-footnote">
        This page does not make profile or account API requests. It will not
        store or submit information until the backend contracts are available.
      </p>
    </main>
  );
}
