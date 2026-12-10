import { Link, useParams } from 'react-router-dom';
import AttachmentList from '../components/AttachmentList.jsx';

export default function TaskAttachmentsPage() {
  const { taskId } = useParams();
  const token = typeof window !== 'undefined' ? window.localStorage.getItem('devflow_token') || '' : '';

  return (
    <main className="shell">
      <nav className="nav">
        <Link className="brand" to="/">◈ DevFlow</Link>
        <span className="nav-note">Task Attachments</span>
      </nav>
      <div className="attachment-page-body">
        <AttachmentList taskId={taskId} token={token} />
      </div>
      <footer>DevFlow · Collaborative Project Management Platform</footer>
    </main>
  );
}
