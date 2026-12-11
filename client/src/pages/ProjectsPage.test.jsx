import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProjectsPage from './ProjectsPage.jsx';
import { getAllOrganizationProjects, getOrganizations } from '../features/projects/projectListApi.js';

vi.mock('../features/projects/projectListApi.js', () => ({
  getOrganizations: vi.fn(),
  getAllOrganizationProjects: vi.fn(),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function renderPage(path = '/projects') {
  globalThis.localStorage.setItem('devflow_token', 'test-token');
  return render(<MemoryRouter initialEntries={[path]}><ProjectsPage /></MemoryRouter>);
}

describe('ProjectsPage', () => {
  it('loads real projects for the selected organization', async () => {
    getOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Workspace' }]);
    getAllOrganizationProjects.mockResolvedValue([{ id: 'project-1', name: 'Launch', status: 'ACTIVE', description: 'Release plan' }]);
    renderPage();
    expect(await screen.findByRole('link', { name: 'Launch' })).toHaveAttribute('href', '/projects/project-1');
    expect(screen.getByText('Release plan')).toBeInTheDocument();
  });

  it('restores URL filters against the complete loaded project collection', async () => {
    getOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Workspace' }]);
    getAllOrganizationProjects.mockResolvedValue([
      { id: 'p1', name: 'Launch', status: 'ACTIVE' },
      { id: 'p2', name: 'Old launch', status: 'ARCHIVED' },
      { id: 'p3', name: 'Other', status: 'ACTIVE' },
    ]);
    renderPage('/projects?status=ACTIVE&search=launch');
    expect(await screen.findByRole('link', { name: 'Launch' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Old launch' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull();
  });

  it('shows a useful empty state when the organization has no projects', async () => {
    getOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Workspace' }]);
    getAllOrganizationProjects.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'No projects in this organization' })).toBeInTheDocument();
  });

  it('shows a retryable error when the project API fails', async () => {
    getOrganizations.mockResolvedValue([{ id: 'org-1', name: 'Workspace' }]);
    getAllOrganizationProjects.mockRejectedValue(new Error('Server unavailable'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
