import { useCallback, useEffect, useState } from 'react';
import { getProjectById } from '../projectService.js';

export default function useProjectOverview(projectId) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ projectId, status: 'loading' });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState((current) => (
      current.projectId === projectId && current.status === 'success'
        ? current
        : { projectId, status: 'loading' }
    ));

    getProjectById(projectId, { signal: controller.signal })
      .then((project) => {
        if (active) setState(project
          ? { projectId, status: 'success', project }
          : { projectId, status: 'notFound' });
      })
      .catch((error) => {
        if (active && error?.name !== 'AbortError') {
          setState({ projectId, status: 'error', error });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [projectId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return state.projectId === projectId ? { ...state, retry } : { status: 'loading', retry };
}
