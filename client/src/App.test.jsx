import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';

vi.mock('./components/ThemeToggle.jsx', () => ({ default: () => null }));

const projectId = '11111111-1111-4111-8111-111111111111';
const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

function response(payload) {
  return { ok: true, status: 200, json: async () => payload };
}

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]} future={routerFuture}>
      <App />
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.localStorage.removeItem('devflow_token');
});

describe('application routes', () => {
  it('keeps the existing homepage route', () => {
    renderApp('/');
    expect(screen.getByRole('heading', { name: /Good work happens/i })).toBeInTheDocument();
  });

  it.each(['/import', '/projects/11111111-1111-4111-8111-111111111111/import'])(
    'keeps the task import route at %s',
    (path) => {
      renderApp(path);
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

    renderApp(path);
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('registers the task activity timeline route', async () => {
    renderApp(`/projects/${projectId}/tasks/task-1/activity?demo=1`);
    expect(await screen.findByRole('heading', { name: 'Task Activity' })).toBeInTheDocument();
  });

  it('shows dashboard navigation on home when signed in', () => {
    globalThis.localStorage.setItem('devflow_token', 'user-token');
    renderApp('/');
    expect(screen.getAllByRole('link', { name: /Open dashboard/i })[0]).toHaveAttribute('href', '/dashboard');
  });

  it('registers the dashboard route for authenticated users', async () => {
    globalThis.localStorage.setItem('devflow_token', 'user-token');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ success: true, data: { user: { id: 'u1', name: 'Ada', email: 'ada@example.com' } } }))
      .mockResolvedValueOnce(response({ success: true, data: { items: [] } }))
      .mockResolvedValueOnce(response({ success: true, data: { completed: true, dismissed: false, steps: [] } })));

    renderApp('/dashboard');
    expect(await screen.findByRole('heading', { name: /Welcome back, Ada/i })).toBeInTheDocument();
  });

  it('registers the API documentation route and renders modules from the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({
      success: true,
      data: {
        name: 'DevFlow API',
        version: '1.0.0',
        basePath: '/api',
        modules: [
          { name: 'Users', paths: ['/api/v1/users'], description: 'User lifecycle operations.' }
        ],
        conventions: { authentication: 'Protected routes require a Bearer JWT.' }
      }
    })));

    renderApp('/api-docs');
    expect(await screen.findByRole('heading', { name: /Explore the DevFlow API/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(screen.getByText('/api/v1/users')).toBeInTheDocument();
  });

  it('keeps the existing homepage fallback for unknown routes', () => {
    renderApp('/unmatched-route');
    expect(screen.getByRole('heading', { name: /Good work happens/i })).toBeInTheDocument();
  });
});
