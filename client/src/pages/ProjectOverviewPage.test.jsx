import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProjectOverviewPage from './ProjectOverviewPage.jsx';

const projectId = '11111111-1111-4111-8111-111111111111';

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

function renderPage() {
  render(
    <MemoryRouter
      initialEntries={[`/projects/${projectId}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/projects/:projectId" element={<ProjectOverviewPage />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.localStorage.clear();
});

describe('ProjectOverviewPage API states', () => {
  it('announces the loading state while the API request is pending', async () => {
    let resolveProject;
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveProject = resolve;
      }))
      .mockResolvedValueOnce(response({
        success: true,
        data: { items: [], pagination: { page: 1, totalPages: 0, hasNextPage: false } }
      })));

    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('Loading project');
    await act(async () => {
      resolveProject(response({
        success: true,
        data: {
          project: {
            id: projectId,
            name: 'Server project',
            description: null,
            status: 'ACTIVE',
            organization: { id: 'org-1', name: 'Engineering' }
          }
        }
      }));
    });
    await screen.findByRole('heading', { name: 'Server project' });
  });

  it('renders the server project and honest empty collections', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        success: true,
        data: {
          project: {
            id: projectId,
            name: 'Server project',
            description: null,
            status: 'ACTIVE',
            organization: { id: 'org-1', name: 'Engineering' }
          }
        }
      }))
      .mockResolvedValueOnce(response({
        success: true,
        data: { items: [], pagination: { page: 1, totalPages: 0, hasNextPage: false } }
      }));
    vi.stubGlobal('fetch', fetch);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Server project' })).toBeInTheDocument();
    expect(screen.getByText('Engineering')).toBeInTheDocument();
    expect(screen.getByText('Milestone tracking is not available for this project.')).toBeInTheDocument();
    expect(screen.getByText('No tasks have been added to this project yet.')).toBeInTheDocument();
    expect(screen.queryByText('DEMO DATA')).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('renders a not-found state for a project the API cannot expose', async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      success: false,
      code: 'PROJECT_NOT_FOUND',
      message: 'Project not found'
    }, 404));
    vi.stubGlobal('fetch', fetch);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument();
    expect(screen.getByText(/or you do not have access/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('shows a real server failure in the accessible error state', async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Project service unavailable'
    }, 503));
    vi.stubGlobal('fetch', fetch);

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Project service unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
