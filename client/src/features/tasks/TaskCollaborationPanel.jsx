import TaskAttachments from '../attachments/TaskAttachments.jsx';
import TaskCommentsPanel from '../comments/TaskCommentsPanel.jsx';

export default function TaskCollaborationPanel({ taskId, currentUserId, canModerate = false }) {
  return (
    <div className="task-collaboration-panel">
      <TaskAttachments taskId={taskId} />
      <TaskCommentsPanel taskId={taskId} currentUserId={currentUserId} canModerate={canModerate} />
    </div>
  );
}
