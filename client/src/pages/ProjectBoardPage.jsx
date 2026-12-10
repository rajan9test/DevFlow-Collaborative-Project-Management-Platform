import { useParams } from 'react-router-dom';
import AppLayout from '../shared/AppLayout.jsx';
import ProjectBoard from '../features/projects/ProjectBoard.jsx';
import ProjectLoadState from '../features/projects/ProjectLoadState.jsx';
import useProjectOverview from '../features/projects/hooks/useProjectOverview.js';

export default function ProjectBoardPage() {
  const { projectId } = useParams();
  const state = useProjectOverview(projectId);

  return (
    <AppLayout projectId={projectId} workspaceName={state.project?.organization.name}>
      {state.status === 'success'
        ? <ProjectBoard project={state.project} />
        : <ProjectLoadState status={state.status} onRetry={state.retry} error={state.error} resource="board" />}
    </AppLayout>
  );
}
