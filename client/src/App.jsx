import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import TaskActivityPage from './features/activity/TaskActivityPage.jsx';
import TaskImportPage from './features/task-import/TaskImportPage.jsx';
import ApiDocsPage from './pages/ApiDocsPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import FeedbackPreview from './pages/FeedbackPreview.jsx';
import AnalyticsDashboard from './pages/AnalyticsDashboard.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import ProjectBoardPage from './pages/ProjectBoardPage.jsx';
import ProjectOverviewPage from './pages/ProjectOverviewPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import OnboardingPage from './features/onboarding/OnboardingPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import { OrganizationPage, ProjectPage, InvitePage, InvitationAcceptPage } from './features/onboarding/WorkspacePages.jsx';
import { clearAccessToken, getStoredToken } from './lib/api.js';

const features = [
  {
    number: '01',
    icon: '◫',
    title: 'Plan with clarity',
    description: 'Give every project a clear home. Keep goals, priorities, and the next steps easy to understand.',
    tag: 'PROJECTS',
  },
  {
    number: '02',
    icon: '↗',
    title: 'Keep work moving',
    description: 'Turn big goals into focused tasks, make progress visible, and keep the whole team aligned.',
    tag: 'TASK TRACKING',
  },
  {
    number: '03',
    icon: '⌘',
    title: 'Build as a team',
    description: 'Share context, collaborate in the open, and learn the habits that make great engineering teams.',
    tag: 'COLLABORATION',
  },
];

function Brand() {
  return <Link className="brand" to="/" aria-label="DevFlow home">
    <span className="brand-mark" aria-hidden="true">d</span>
    <span>devflow<span className="brand-period">.</span></span>
  </Link>;
}

function DashboardPreview() {
  return (
    <div className="preview-wrap" role="img" aria-label="Illustrative workspace interface layout without project data">
      <div className="preview-glow" />
      <div className="preview-window" aria-hidden="true">
        <aside className="preview-sidebar">
          <div className="preview-mini-brand"><span className="brand-mark">d</span><b>devflow</b></div>
          <span className="sidebar-caption">WORKSPACE</span>
          <span className="sidebar-item active"><i /> Overview</span>
          <span className="sidebar-item"><i /> Projects</span>
          <span className="sidebar-item"><i /> Tasks</span>
        </aside>
        <div className="preview-main">
          <div className="preview-topbar"><span>Workspace overview</span></div>
          <div className="preview-heading">
            <div><span className="preview-skeleton preview-skeleton-title" /><span className="preview-skeleton preview-skeleton-copy" /></div>
            <span className="preview-skeleton preview-skeleton-action" />
          </div>
          <div className="stat-grid">
            <div className="stat-card"><span className="preview-skeleton preview-skeleton-label" /><span className="preview-skeleton preview-skeleton-value" /><span className="preview-skeleton preview-skeleton-copy" /></div>
            <div className="stat-card"><span className="preview-skeleton preview-skeleton-label" /><span className="preview-skeleton preview-skeleton-value" /><span className="preview-skeleton preview-skeleton-copy" /></div>
            <div className="stat-card"><span className="preview-skeleton preview-skeleton-label" /><span className="preview-skeleton preview-skeleton-value" /><span className="preview-skeleton preview-skeleton-copy" /></div>
          </div>
          <div className="preview-lower">
            <div className="project-panel">
              <div className="panel-heading"><span className="preview-skeleton preview-skeleton-label" /></div>
              <span className="preview-skeleton preview-skeleton-row" /><span className="preview-skeleton preview-skeleton-row" /><span className="preview-skeleton preview-skeleton-row" />
            </div>
            <div className="activity-panel">
              <div className="panel-heading"><span className="preview-skeleton preview-skeleton-label" /></div>
              <span className="preview-skeleton preview-skeleton-row" /><span className="preview-skeleton preview-skeleton-row" /><span className="preview-skeleton preview-skeleton-row" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Home() {
  const [signedIn, setSignedIn] = useState(() => Boolean(getStoredToken()));

  function handleSignOut() {
    clearAccessToken();
    setSignedIn(false);
  }

  return (
    <main className="site-shell">
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav className="main-nav" aria-label="Main navigation">
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <Link to="/import">Import tasks</Link>
            <Link to="/api-docs">API docs</Link>
            <Link to="/feedback">Feedback UI</Link>
            <Link to="/projects">Projects</Link>
            {signedIn ? (
              <>
                <Link to="/dashboard">Dashboard</Link>
                <Link to="/organizations/new">Workspaces</Link>
                <button type="button" className="nav-signout" onClick={handleSignOut}>Sign out</button>
              </>
            ) : (
              <>
                <Link to="/onboarding">Get started</Link>
                <Link to="/register">Create account</Link>
                <Link to="/login">Sign in</Link>
              </>
            )}
            <a href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform">GitHub</a>
          </nav>
          {signedIn ? (
            <Link className="header-cta" to="/dashboard">Open dashboard <span aria-hidden="true">→</span></Link>
          ) : (
            <a className="header-cta" href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues">Explore the project <span aria-hidden="true">↗</span></a>
          )}
        </div>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <a className="announcement" href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues"><span className="announcement-dot" /> Built in the open by a student engineering team <span>↗</span></a>
          <p className="eyebrow">LESS CHAOS. MORE MOMENTUM.</p>
          <h1>Good work happens<br />when teams <span>flow.</span></h1>
          <p className="hero-description">One calm, connected space to plan projects, move tasks forward, and do your best work together.</p>
          <div className="hero-actions">
            {signedIn ? (
              <>
                <Link className="button button-primary" to="/dashboard">Open dashboard <span>→</span></Link>
                <Link className="button button-quiet" to="/organizations/new">Workspaces &amp; projects</Link>
              </>
            ) : (
              <>
                <a className="button button-primary" href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues">Explore the project <span>↗</span></a>
                <a className="button button-quiet" href="#features"><span className="play-icon">↓</span> See what you can do</a>
              </>
            )}
          </div>
          <div className="hero-proof"><span className="proof-mark" aria-hidden="true">✓</span><p><b>Built collaboratively.</b><br />Designed for teams that learn by shipping.</p></div>
        </div>
        <DashboardPreview />
      </section>

      <section className="trust-strip" aria-label="Technology stack">
        <span>BUILT WITH A MODERN STACK</span>
        <div><b>React</b><i /> <b>Node.js</b><i /> <b>Express</b><i /> <b>PostgreSQL</b><i /> <b>Prisma</b></div>
      </section>

      <section className="features-section section-pad" id="features">
        <div className="section-intro"><p className="eyebrow">A BETTER WAY TO WORK</p><h2>Everything has a place.<br /><span>Everyone has a part.</span></h2><p>Keep the moving pieces connected, so your team can spend less time searching and more time making progress.</p></div>
        <div className="feature-grid">{features.map((feature) => <article className="feature-card" key={feature.number}><div className="feature-top"><span className="feature-icon">{feature.icon}</span><span className="feature-number">{feature.number}</span></div><span className="feature-tag">{feature.tag}</span><h3>{feature.title}</h3><p>{feature.description}</p><span className="feature-arrow" aria-hidden="true">↗</span></article>)}</div>
      </section>

      <section className="workflow-section section-pad" id="workflow">
        <div className="workflow-copy"><p className="eyebrow">FROM IDEA TO DONE</p><h2>Make progress<br />feel <span>visible.</span></h2><p>Start with a shared plan. Give the work an owner. Keep the next step clear. DevFlow brings the rhythm of good teamwork into one place.</p><a className="text-link" href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform/issues">See how the project is built <span>↗</span></a></div>
        <div className="workflow-steps"><div className="workflow-line" /><div className="workflow-step"><span className="step-icon step-violet">✳</span><div><small>STEP 01</small><h3>Bring the plan together</h3><p>Give the team a shared direction and a clear definition of done.</p></div></div><div className="workflow-step"><span className="step-icon step-mint">↗</span><div><small>STEP 02</small><h3>Turn plans into action</h3><p>Break work into manageable tasks and make ownership visible.</p></div></div><div className="workflow-step"><span className="step-icon step-amber">✓</span><div><small>STEP 03</small><h3>Celebrate real progress</h3><p>Keep momentum visible as the team learns, ships, and improves.</p></div></div></div>
      </section>

      <section className="closing-cta"><div><p className="eyebrow">YOUR NEXT GOOD IDEA STARTS HERE</p><h2>Let’s make something<br /><span>great together.</span></h2><p>Explore the codebase, meet the contributors, and help shape what DevFlow becomes.</p></div><a className="button button-light" href="https://github.com/rajan9test/DevFlow-Collaborative-Project-Management-Platform">Visit DevFlow on GitHub <span>↗</span></a></section>

      <footer className="site-footer"><Brand /><p>Make teamwork flow naturally.</p><span>© {new Date().getFullYear()} DevFlow. Built together, in the open.</span></footer>
    </main>
  );
}

export default function App() {
  return (
    <>
      <div className="global-theme-control"><ThemeToggle /></div>
      <Routes>
      <Route path="/" element={<ErrorBoundary><Home /></ErrorBoundary>} />
      <Route path="/register" element={<ErrorBoundary><RegisterPage /></ErrorBoundary>} />
      <Route path="/login" element={<ErrorBoundary><LoginPage /></ErrorBoundary>} />
      <Route path="/dashboard" element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
      <Route path="/onboarding" element={<ErrorBoundary><OnboardingPage /></ErrorBoundary>} />
      <Route path="/organizations/new" element={<ErrorBoundary><OrganizationPage /></ErrorBoundary>} />
      <Route path="/projects/new" element={<ErrorBoundary><ProjectPage /></ErrorBoundary>} />
      <Route path="/projects" element={<ErrorBoundary><ProjectsPage /></ErrorBoundary>} />
      <Route path="/team/invite" element={<ErrorBoundary><InvitePage /></ErrorBoundary>} />
      <Route path="/invitations/accept" element={<ErrorBoundary><InvitationAcceptPage /></ErrorBoundary>} />
      <Route path="/import" element={<ErrorBoundary><TaskImportPage /></ErrorBoundary>} />
      <Route path="/projects/:projectId/import" element={<ErrorBoundary><TaskImportPage /></ErrorBoundary>} />
      <Route path="/projects/:projectId" element={<ErrorBoundary><ProjectOverviewPage /></ErrorBoundary>} />
      <Route path="/projects/:projectId/board" element={<ErrorBoundary><ProjectBoardPage /></ErrorBoundary>} />
      <Route path="/projects/:projectId/tasks/:taskId/activity" element={<ErrorBoundary><TaskActivityPage /></ErrorBoundary>} />
      <Route path="/api-docs" element={<ErrorBoundary><ApiDocsPage /></ErrorBoundary>} />
      <Route path="/feedback" element={<ErrorBoundary><FeedbackPreview /></ErrorBoundary>} />
      <Route path="/analytics" element={<ErrorBoundary><AnalyticsDashboard /></ErrorBoundary>} />
      <Route path="*" element={<ErrorBoundary><Home /></ErrorBoundary>} />
    </Routes>
    </>
  );
}
