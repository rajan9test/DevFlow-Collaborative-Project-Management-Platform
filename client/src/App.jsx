
import ThemeToggle from './COMPONENTS/ThemeToggle';
import { Link, Route, Routes } from 'react-router-dom';
import TaskImportPage from './features/task-import/TaskImportPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

const features = [
  {
    number: '01',
    icon: '◫',
    title: 'Plan with clarity',
    description:
      'Give every project a clear home. Keep goals, priorities, and the next steps easy to understand.',
    tag: 'PROJECTS',
  },
  {
    number: '02',
    icon: '↗',
    title: 'Keep work moving',
    description:
      'Turn big goals into focused tasks, make progress visible, and keep the whole team aligned.',
    tag: 'TASK TRACKING',
  },
  {
    number: '03',
    icon: '⌘',
    title: 'Build as a team',
    description:
      'Share context, collaborate in the open, and learn the habits that make great engineering teams.',
    tag: 'COLLABORATION',
  },
];

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="DevFlow home">
      <span className="brand-mark" aria-hidden="true">
        d
      </span>
      <span>
        devflow<span className="brand-period">.</span>
      </span>
    </Link>
  );
}

function DashboardPreview() {
  return (
    <div
      className="preview-wrap"
      aria-label="Illustrative project dashboard preview"
    >
      <div className="preview-glow" />

      <div className="preview-window">
        <aside className="preview-sidebar">
          <div className="preview-mini-brand">
            <span className="brand-mark">d</span>
            <b>devflow</b>
          </div>

          <span className="sidebar-caption">WORKSPACE</span>
          <span className="sidebar-item active">
            <i /> Overview
          </span>
          <span className="sidebar-item">
            <i /> Projects
          </span>
          <span className="sidebar-item">
            <i /> My tasks
          </span>

          <span className="sidebar-caption sidebar-spaced">
            YOUR TEAM
          </span>
          <span className="sidebar-item">
            <i /> Engineering
          </span>
          <span className="sidebar-item">
            <i /> Design
          </span>

          <div className="sidebar-profile">
            <span className="avatar">AP</span>
            <span>
              <b>Alex Parker</b>
              <small>Workspace member</small>
            </span>
          </div>
        </aside>

        <div className="preview-main">
          <div className="preview-topbar">
            <span>Workspace / Overview</span>
            <span className="preview-date">◷ &nbsp; This week</span>
          </div>

          <div className="preview-heading">
            <div>
              <small>MONDAY, OCTOBER 21</small>
              <h3>
                Good morning, Alex <span>✳</span>
              </h3>
              <p>Here’s what’s happening across your workspace.</p>
            </div>
            <span className="preview-add">＋ New project</span>
          </div>

          <div className="stat-grid">
            <div className="stat-card">
              <small>ACTIVE PROJECTS</small>
              <strong>08</strong>
              <span className="stat-positive">↗ 2 this month</span>
            </div>

            <div className="stat-card">
              <small>OPEN TASKS</small>
              <strong>24</strong>
              <span className="stat-muted">Across 4 projects</span>
            </div>

            <div className="stat-card">
              <small>COMPLETED</small>
              <strong>36</strong>
              <span className="stat-positive">↗ 12% this week</span>
            </div>
          </div>

          <div className="preview-lower">
            <div className="project-panel">
              <div className="panel-heading">
                <b>Project progress</b>
                <span>View all ↗</span>
              </div>

              <div className="project-row">
                <span className="project-dot violet" />
                <span className="project-name">
                  Website redesign
                  <small>Design · 6 tasks</small>
                </span>
                <b>78%</b>
              </div>

              <div className="progress-track">
                <span style={{ width: '78%' }} />
              </div>

              <div className="project-row">
                <span className="project-dot mint" />
                <span className="project-name">
                  Mobile experience
                  <small>Product · 9 tasks</small>
                </span>
                <b>54%</b>
              </div>

              <div className="progress-track">
                <span
                  className="progress-mint"
                  style={{ width: '54%' }}
                />
              </div>

              <div className="project-row">
                <span className="project-dot amber" />
                <span className="project-name">
                  API foundation
                  <small>Engineering · 5 tasks</small>
                </span>
                <b>32%</b>
              </div>

              <div className="progress-track">
                <span
                  className="progress-amber"
                  style={{ width: '32%' }}
                />
              </div>
            </div>

            <div className="activity-panel">
              <div className="panel-heading">
                <b>Recent activity</b>
                <span>•••</span>
              </div>

              <div className="activity-item">
                <span className="activity-avatar avatar-violet">
                  JM
                </span>
                <span>
                  <b>Jordan Miller</b>
                  <small>updated a task</small>
                  <em>12 min ago</em>
                </span>
              </div>

              <div className="activity-item">
                <span className="activity-avatar avatar-mint">
                  SK
                </span>
                <span>
                  <b>Sam Kim</b>
                  <small>completed a milestone</small>
                  <em>1 hour ago</em>
                </span>
              </div>

              <div className="activity-item">
                <span className="activity-avatar avatar-amber">
                  AL
                </span>
                <span>
                  <b>Alex Lee</b>
                  <small>joined a project</small>
                  <em>3 hours ago</em>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="floating-note">
        <span className="floating-check">✓</span>
        <span>
          <b>Progress feels good.</b>
          <small>Your team is moving forward.</small>
        </span>
      </div>
    </div>
  );
}

function Home() {
  return (
    <main className="site-shell">
      <header className="site-header">
        <div className="header-inner">
          <Brand />

          <nav className="main-nav" aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <Link to="/import">Import tasks</Link>
            <a href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform">
              GitHub
            </a>
          </nav>

          <div className="nav-actions">
            <ThemeToggle />
            <a
              className="header-cta"
              href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"
            >
              Explore the project <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <a
            className="announcement"
            href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"
          >
            <span className="announcement-dot" />
            Built in the open by a student engineering team
            <span>↗</span>
          </a>

          <p className="eyebrow">LESS CHAOS. MORE MOMENTUM.</p>

          <h1>
            Good work happens
            <br />
            when teams <span>flow.</span>
          </h1>

          <p className="hero-description">
            One calm, connected space to plan projects, move tasks
            forward, and do your best work together.
          </p>

          <div className="hero-actions">
            <a
              className="button button-primary"
              href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"
            >
              Explore the project <span>↗</span>
            </a>

            <a className="button button-quiet" href="#features">
              <span className="play-icon">↓</span>
              See what you can do
            </a>
          </div>

          <div className="hero-proof">
            <div className="avatar-stack">
              <span>AP</span>
              <span>JM</span>
              <span>SK</span>
              <span>＋</span>
            </div>

            <p>
              <b>Built collaboratively.</b>
              <br />
              Designed for teams that learn by shipping.
            </p>
          </div>
        </div>

        <DashboardPreview />
      </section>

      <section className="trust-strip" aria-label="Technology stack">
        <span>BUILT WITH A MODERN STACK</span>

        <div>
          <b>React</b>
          <i />
          <b>Node.js</b>
          <i />
          <b>Express</b>
          <i />
          <b>PostgreSQL</b>
          <i />
          <b>Prisma</b>
        </div>
      </section>

      <section className="features-section section-pad" id="features">
        <div className="section-intro">
          <p className="eyebrow">A BETTER WAY TO WORK</p>

          <h2>
            Everything has a place.
            <br />
            <span>Everyone has a part.</span>
          </h2>

          <p>
            Keep the moving pieces connected, so your team can spend
            less time searching and more time making progress.
          </p>
        </div>

        <div className="feature-grid">
          {features.map((feature) => (
            <article className="feature-card" key={feature.number}>
              <div className="feature-top">
                <span className="feature-icon">{feature.icon}</span>
                <span className="feature-number">
                  {feature.number}
                </span>
              </div>

              <span className="feature-tag">{feature.tag}</span>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <span className="feature-arrow" aria-hidden="true">
                ↗
              </span>
            </article>
          ))}
        </div>
      </section>

      <section className="workflow-section section-pad" id="workflow">
        <div className="workflow-copy">
          <p className="eyebrow">FROM IDEA TO DONE</p>

          <h2>
            Make progress
            <br />
            feel <span>visible.</span>
          </h2>

          <p>
            Start with a shared plan. Give the work an owner. Keep the
            next step clear. DevFlow brings the rhythm of good teamwork
            into one place.
          </p>

          <a
            className="text-link"
            href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"
          >
            See how the project is built <span>↗</span>
          </a>
        </div>

        <div className="workflow-steps">
          <div className="workflow-line" />

          <div className="workflow-step">
            <span className="step-icon step-violet">✳</span>
            <div>
              <small>STEP 01</small>
              <h3>Bring the plan together</h3>
              <p>
                Give the team a shared direction and a clear definition
                of done.
              </p>
            </div>
          </div>

          <div className="workflow-step">
            <span className="step-icon step-mint">↗</span>
            <div>
              <small>STEP 02</small>
              <h3>Turn plans into action</h3>
              <p>
                Break work into manageable tasks and make ownership
                visible.
              </p>
            </div>
          </div>

          <div className="workflow-step">
            <span className="step-icon step-amber">✓</span>
            <div>
              <small>STEP 03</small>
              <h3>Celebrate real progress</h3>
              <p>
                Keep momentum visible as the team learns, ships, and
                improves.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="closing-cta">
        <div>
          <p className="eyebrow">
            YOUR NEXT GOOD IDEA STARTS HERE
          </p>

          <h2>
            Let’s make something
            <br />
            <span>great together.</span>
          </h2>

          <p>
            Explore the codebase, meet the contributors, and help shape
            what DevFlow becomes.
          </p>
        </div>

        <a
          className="button button-light"
          href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform"
        >
          Visit DevFlow on GitHub <span>↗</span>
        </a>
      </section>

      <footer className="site-footer">
        <Brand />
        <p>Make teamwork flow naturally.</p>
        <span>
          © {new Date().getFullYear()} DevFlow. Built together, in the open.
        </span>
      </footer>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <ErrorBoundary>
            <Home />
          </ErrorBoundary>
        }
      />

      <Route
        path="/import"
        element={
          <ErrorBoundary>
            <TaskImportPage />
          </ErrorBoundary>
        }
      />

      <Route
        path="/projects/:projectId/import"
        element={
          <ErrorBoundary>
            <TaskImportPage />
          </ErrorBoundary>
        }
      />

      <Route
        path="*"
        element={
          <ErrorBoundary>
            <Home />
          </ErrorBoundary>
        }
      />
    </Routes>
  );
}
