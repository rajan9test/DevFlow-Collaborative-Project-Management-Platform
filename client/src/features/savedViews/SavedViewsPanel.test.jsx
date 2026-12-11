// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import SavedViewsPanel from './SavedViewsPanel.jsx';
import { useUrlFilters } from './useUrlFilters.js';
import { createSavedViewsApi } from './savedViewsApi.js';

afterEach(cleanup);
const permissions = { canUpdate: true, canDelete: true };
const initial = { id: 'one', name: 'Urgent', type: 'TASK', visibility: 'PRIVATE', filters: { status: 'TODO', priority: 'HIGH' }, permissions };
function fixture(seed = [initial]) {
  let rows = structuredClone(seed);
  const request = vi.fn(async (path, { method, body }) => {
    if (method === 'GET') return { success: true, data: { views: structuredClone(rows) } };
    if (method === 'POST') rows.push({ id: 'new', ...body, permissions });
    if (method === 'PATCH') rows = rows.map(row => path.endsWith('/' + row.id) ? { ...row, ...body } : row);
    if (method === 'DELETE') rows = rows.filter(row => !path.endsWith('/' + row.id));
    return { success: true, data: {} };
  });
  return { request, api: createSavedViewsApi({ organizationId: 'org', scope: 'TASK' }, request) };
}
function Harness({ api }) {
  const { filters, applyFilters } = useUrlFilters('TASK');
  const location = useLocation();
  const navigate = useNavigate();
  return <>
    <output data-testid="url">{location.search}</output>
    <button onClick={() => navigate(-1)}>Back</button>
    <SavedViewsPanel scope="TASK" filters={filters} onApply={applyFilters} api={api} />
  </>;
}
function mount(api, entry = '/tasks?status=DONE&tab=board') {
  return render(<MemoryRouter initialEntries={[entry]}><Harness api={api} /></MemoryRouter>);
}
describe('saved views through the API adapter and URL router', () => {
  it('applies every saved filter, clears old values and supports back navigation', async () => {
    const { api } = fixture();
    mount(api);
    fireEvent.click(await screen.findByRole('button', { name: 'Urgent' }));
    expect(screen.getByTestId('url').textContent).toBe('?tab=board&status=TODO&priority=HIGH');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('url').textContent).toBe('?status=DONE&tab=board');
  });
  it('creates, reloads from the API after remount, renames, updates and deletes a shared view', async () => {
    const { api, request } = fixture([]);
    const first = mount(api);
    await screen.findByText(/No saved views yet/);
    fireEvent.click(screen.getByRole('button', { name: 'Save current filters' }));
    fireEvent.change(screen.getByLabelText('View name'), { target: { value: 'Team' } });
    fireEvent.change(screen.getByLabelText('Visibility'), { target: { value: 'SHARED' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await screen.findByRole('button', { name: 'Team' });
    expect(screen.getByText('Shared').textContent).toContain('Shared');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save', exact: true })).toBeNull());
    first.unmount();
    mount(api, '/tasks?priority=LOW');
    await screen.findByRole('button', { name: 'Team' });
    fireEvent.click(screen.getByRole('button', { name: 'Rename Team' }));
    fireEvent.change(screen.getByLabelText('View name'), { target: { value: 'Team renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await screen.findByRole('button', { name: 'Team renamed' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update filters for Team renamed' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Update filters for Team renamed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm update' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm update' })).toBeNull());
    expect(request).toHaveBeenCalledWith('/organizations/org/saved-views/new', expect.objectContaining({ method: 'PATCH', body: { filters: { priority: 'LOW' } } }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Team renamed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Team renamed' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Team renamed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await screen.findByText(/No saved views yet/);
  });
  it('keeps the view when the server denies a mutation', async () => {
    const { api } = fixture();
    api.remove = vi.fn().mockRejectedValue({ status: 403 });
    mount(api);
    await screen.findByText('Private');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Urgent' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect((await screen.findByRole('alert')).textContent).toContain('permission');
    expect(screen.getByRole('button', { name: 'Urgent' })).toBeTruthy();
  });
  it('does not apply unsupported saved filters', async () => {
    const { api } = fixture([{ ...initial, filters: { status: 'OBSOLETE' } }]);
    mount(api);
    fireEvent.click(await screen.findByRole('button', { name: 'Urgent' }));
    expect((await screen.findByRole('alert')).textContent).toContain('unsupported');
    expect(screen.getByTestId('url').textContent).toBe('?status=DONE&tab=board');
  });
  it('fails closed when backend mutation permissions are missing', async () => {
    const { api } = fixture([{ ...initial, permissions: undefined }]);
    mount(api);
    await screen.findByRole('button', { name: 'Urgent' });
    expect(screen.queryByRole('button', { name: 'Rename Urgent' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Urgent' })).toBeNull();
  });
  it('shows loading and retryable list errors', async () => {
    const { api } = fixture();
    api.list = vi.fn().mockRejectedValueOnce({ status: 500 }).mockResolvedValueOnce([initial]);
    mount(api);
    expect(screen.getByText('Loading saved views…')).toBeTruthy();
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved views' }));
    await screen.findByRole('button', { name: 'Urgent' });
  });
});
