import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectBoard from './ProjectBoard.jsx';
import { updateTaskStatus } from './projectService.js';

vi.mock('../tasks/TaskDetailDrawer.jsx', () => ({ default: () => null }));
vi.mock('./projectService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, updateTaskStatus: vi.fn() };
});

const sampleProject = (overrides = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'DevFlow',
  status: 'Active',
  organization: { id: 'org-1', name: 'Workspace' },
  tasks: [{
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Build the board',
    description: 'Add accessible movement',
    status: 'To do',
    apiStatus: 'TODO',
    priority: 'High',
    assignee: 'Alex Parker',
    initials: 'AP',
    dueDate: null,
  }],
  milestones: null,
  ...overrides,
});

describe('ProjectBoard task movement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateTaskStatus.mockResolvedValue({ id: 'task-1' });
  });

  it('renders all canonical task workflow columns', () => {
    render(<MemoryRouter><ProjectBoard project={sampleProject()} /></MemoryRouter>);

    for (const name of ['To do', 'In progress', 'In review', 'Blocked', 'Done']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('applies URL filters to actual board cards without discarding other tasks', () => {
    const project = sampleProject();
    project.tasks.push({ ...project.tasks[0], id: 'other', title: 'Review task', status: 'In review', apiStatus: 'IN_REVIEW', priority: 'Urgent' });
    render(<MemoryRouter initialEntries={['/board?status=IN_REVIEW&priority=URGENT']}><ProjectBoard project={project} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Open task Review task' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open task Build the board' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('button', { name: 'Open task Build the board' })).toBeInTheDocument();
  });

  it('moves a task with the keyboard only along a valid transition', async () => {
    render(<MemoryRouter><ProjectBoard project={sampleProject()} onRefresh={vi.fn()} /></MemoryRouter>);

    const taskButton = screen.getByRole('button', { name: 'Open task Build the board' });
    fireEvent.keyDown(taskButton, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(updateTaskStatus).toHaveBeenCalledWith(
        '22222222-2222-4222-8222-222222222222',
        'IN_PROGRESS',
      );
    });

    expect(
      within(screen.getByRole('region', { name: 'In progress' }))
        .getByRole('button', { name: 'Open task Build the board' }),
    ).toBeInTheDocument();
  });

  it('exposes only server-allowed status transitions as move buttons', () => {
    render(<MemoryRouter><ProjectBoard project={sampleProject()} /></MemoryRouter>);

    expect(screen.getByRole('button', { name: 'Move to In progress' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to Blocked' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to In review' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move to Done' })).not.toBeInTheDocument();
  });

  it('rolls back an optimistic move when the API rejects the transition', async () => {
    updateTaskStatus.mockRejectedValueOnce(new Error('Transition rejected'));
    render(<MemoryRouter><ProjectBoard project={sampleProject()} /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'Move to In progress' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Transition rejected');
    expect(
      within(screen.getByRole('region', { name: 'To do' }))
        .getByRole('button', { name: 'Open task Build the board' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'In progress' }))
        .queryByRole('button', { name: 'Open task Build the board' }),
    ).not.toBeInTheDocument();
  });

  it('moves a task by dragging it to a valid column', async () => {
    render(<MemoryRouter><ProjectBoard project={sampleProject()} /></MemoryRouter>);

    const taskCard = screen.getByRole('button', { name: 'Open task Build the board' }).closest('li');
    const dataTransfer = { effectAllowed: 'none' };
    fireEvent.dragStart(taskCard, { dataTransfer });
    fireEvent.dragOver(screen.getByRole('region', { name: 'In progress' }));
    fireEvent.drop(screen.getByRole('region', { name: 'In progress' }), { dataTransfer });

    await waitFor(() => {
      expect(updateTaskStatus).toHaveBeenCalledWith(
        '22222222-2222-4222-8222-222222222222',
        'IN_PROGRESS',
      );
    });
  });

  it('disables task creation and movement for archived projects', () => {
    render(<MemoryRouter><ProjectBoard project={sampleProject({ status: 'Archived' })} /></MemoryRouter>);

    expect(screen.getByRole('button', { name: '+ New task' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move to In progress' })).toBeDisabled();
  });
});
