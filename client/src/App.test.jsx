import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';

const projectId = '11111111-1111-4111-8111-111111111111';

function response(payload) {
  return {
    ok: true,
    status: 200,
    json: async () => payload
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.localStorage.removeItem('devflow_token');
});

describe('application routes', () => {
  it('keeps the existing homepage route', () => {
    render(
      <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Good work happens/i })).toBeInTheDocument();
  });

  it.each(['/import', '/projects/11111111-1111-4111-8111-111111111111/import'])(
    'keeps the task import route at %s',
    (path) => {
      render(
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <App />
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: 'Import tasks from a file' })).toBeInTheDocument();
    }
  );

  it.each([
    [`/projects/${projectId}`, 'Project from API'],
    [`/projects/${projectId}/board`, 'Project from API board']
  ])('registers the authenticated project route %s', async (path, heading) => {
    globalThis.localStorage.setItem('devflow_token', 'user-token');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({
        success: true,
        data: {
          project: {
            id: projectId,
            name: 'Project from API',
            description: null,
            status: 'ACTIVE',
            organization: { id: 'org-1', name: 'Workspace' }
          }
        }
      }))
      .mockResolvedValueOnce(response({
        success: true,
        data: { items: [], pagination: { page: 1, totalPages: 0, hasNextPage: false } }
      })));

    render(
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('keeps the existing homepage fallback for unknown routes', () => {
    render(
      <MemoryRouter
        initialEntries={['/unmatched-route']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Good work happens/i })).toBeInTheDocument();
  });
});
