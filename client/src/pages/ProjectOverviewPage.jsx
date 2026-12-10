import { useParams } from 'react-router-dom';
import AppLayout from '../shared/AppLayout.jsx';
import ProjectLoadState from '../features/projects/ProjectLoadState.jsx';
import ProjectOverview from '../features/projects/ProjectOverview.jsx';
import useProjectOverview from '../features/projects/hooks/useProjectOverview.js';

export default function ProjectOverviewPage() {
  const { projectId } = useParams();
  const state = useProjectOverview(projectId);

  return (
    <AppLayout projectId={projectId} workspaceName={state.project?.organization.name}>
      {state.status === 'success'
        ? <ProjectOverview project={state.project} />
        : <ProjectLoadState status={state.status} onRetry={state.retry} error={state.error} />}
    </AppLayout>
  );
}
