// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Home } from '../src/App.jsx';
import '../src/styles.css';

expect.extend(toHaveNoViolations);

function renderHome() {
  return render(
    React.createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      React.createElement(Home)
    )
  );
}

afterEach(cleanup);

describe('landing page accessibility', () => {
  it('exposes a skip link, named navigation, main landmark, and a single page heading', () => {
    renderHome();

    expect(screen.getByRole('link', { name: 'Skip to main content' }).getAttribute('href')).toBe(
      '#main-content'
    );
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).not.toBeNull();
    expect(screen.getByRole('main').getAttribute('id')).toBe('main-content');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'DevFlow home' })).not.toBeNull();
  });

  it('has no axe-core violations', async () => {
    const { container } = renderHome();
    expect(await axe(container)).toHaveNoViolations();
  });
});
