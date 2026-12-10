import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';

import OrganizationSwitcher from './components/OrganizationSwitcher';

// Temporary sample data for UI development
const organizations = [
  {
    id: 'org-1',
    name: 'DevFlow Engineering',
    role: 'Admin'
  },
  {
    id: 'org-2',
    name: 'AI & ML Team',
    role: 'Member'
  },
  {
    id: 'org-3',
    name: 'Web Development',
    role: 'Member'
  }
];

const STORAGE_KEY = 'devflow.demo.activeOrganization';

function Home() {

  const [selectedId, setSelectedId] = useState(() => {

    try {
      const savedId = localStorage.getItem(STORAGE_KEY);

      const isValid = organizations.some(
        (org) => org.id === savedId
      );

      if (isValid) {
        return savedId;
      }

    } catch {
      // Continue if browser storage is unavailable.
    }

    return organizations[0]?.id || '';
  });

  function handleOrganizationChange(id) {

    const isValid = organizations.some(
      (org) => org.id === id
    );

    if (!isValid) {
      return;
    }

    setSelectedId(id);

    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Switching still works without browser storage.
    }
  }

  const activeOrganization = organizations.find(
    (org) => org.id === selectedId
  );

  return (
    <main className="shell">

      <nav className="nav">

        <Link className="brand" to="/">
          ◈ DevFlow
        </Link>

        <div className="nav-right">

          <span className="nav-note">
            Team workspace
          </span>

          <OrganizationSwitcher
            organizations={organizations}
            selectedId={selectedId}
            onChange={handleOrganizationChange}
          />

        </div>

      </nav>

      <section className="hero">

        <p className="eyebrow">
          COLLABORATE · PLAN · DELIVER
        </p>

        <h1>
          Make teamwork
          <br />
          <span>flow naturally.</span>
        </h1>

        <p className="intro">
          A shared workspace for projects, tasks and teams.
          Built collaboratively by our student engineering team.
        </p>

        <p className="active-workspace" role="status">
          Active workspace:{' '}
          <strong>
            {activeOrganization?.name || 'None'}
          </strong>
        </p>

        <div className="actions">

          <a
            className="primary"
            href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"
          >
            Explore student issues
          </a>

          <a className="secondary" href="/api-docs">
            API documentation
          </a>

        </div>

      </section>

      <section className="cards">

        <article>
          <b>01 / PLAN</b>
          <h2>Organize projects</h2>
          <p>
            Bring work, people and priorities into one place.
          </p>
        </article>

        <article>
          <b>02 / TRACK</b>
          <h2>Move work forward</h2>
          <p>
            Break projects into actionable tasks and milestones.
          </p>
        </article>

        <article>
          <b>03 / LEARN</b>
          <h2>Build together</h2>
          <p>
            Practice real GitHub collaboration through
            student-owned issues.
          </p>
        </article>

      </section>

      <footer>
        DevFlow · Collaborative Project Management Platform
      </footer>

    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}