import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AppLayout from './AppLayout.jsx';

afterEach(() => cleanup());

function renderLayout(path = '/projects/p1/board') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects/:projectId/*" element={<AppLayout projectId="p1"><h1>Project content</h1></AppLayout>} />
        <Route path="/organizations/new" element={<h1>Workspace settings</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AppLayout responsive navigation', () => {
  it('marks the current project route as active', () => {
    renderLayout();
    expect(screen.getAllByRole('link', { name: 'Board' })[0]).toHaveAttribute('aria-current', 'page');
  });

  it('opens the mobile menu and closes it with Escape while restoring focus', () => {
    renderLayout();
    const toggle = screen.getByRole('button', { name: 'Open project navigation' });
    fireEvent.click(toggle);
    expect(screen.getByRole('navigation', { name: 'Mobile project navigation' })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('navigation', { name: 'Mobile project navigation', hidden: true })).not.toBeVisible();
    expect(toggle).toHaveFocus();
  });

  it('closes the mobile menu after navigation', () => {
    renderLayout();
    fireEvent.click(screen.getByRole('button', { name: 'Open project navigation' }));
    fireEvent.click(screen.getAllByRole('link', { name: 'Workspaces' }).at(-1));
    expect(screen.getByRole('heading', { name: 'Workspace settings' })).toBeInTheDocument();
  });
});
