import { Link, useParams } from 'react-router-dom';
import ActivityTimeline from '../components/ActivityTimeline.jsx';

export default function TaskActivityPage() {
  const { projectId, taskId } = useParams();

  return (
    <main className="shell activity-page">
      <nav className="nav">
        <Link className="brand" to="/">◈ DevFlow</Link>
        <span className="nav-note">Team workspace</span>
      </nav>
      <div className="activity-page-content">
        <Link className="activity-back-link" to="/">← Back to workspace</Link>
        <p className="eyebrow">PROJECT / TASK</p>
        <h1 className="activity-page-title">Task activity</h1>
        <p className="activity-page-intro">
          Review the history of this task, including updates, assignments, status changes and comments.
        </p>
        <ActivityTimeline projectId={projectId} taskId={taskId} />
      </div>
      <footer>DevFlow · Collaborative Project Management Platform</footer>
    </main>
  );
}
