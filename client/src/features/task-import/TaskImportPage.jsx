import { Link, useParams } from 'react-router-dom';
import TaskImportWizard from './TaskImportWizard.jsx';
import './task-import.css';

export default function TaskImportPage() {
  const { projectId } = useParams();

  return (
    <main className="shell import-shell">
      <nav className="nav">
        <Link className="brand" to="/">◈ DevFlow</Link>
        <Link className="nav-note nav-link" to="/">Back to home</Link>
      </nav>

      <header className="import-hero">
        <p className="eyebrow">TASKS · IMPORT</p>
        <h1>Import tasks from a file</h1>
        <p className="intro">
          Upload a CSV or TSV file, map your columns, review the validation preview and confirm before anything is saved.
        </p>
      </header>

      <TaskImportWizard projectId={projectId} />

      <footer>DevFlow · Collaborative Project Management Platform</footer>
    </main>
  );
}
