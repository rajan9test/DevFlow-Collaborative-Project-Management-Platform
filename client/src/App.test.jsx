import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi
} from 'vitest';

import {
  render,
  screen,
  cleanup
} from '@testing-library/react';

import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';

import { MemoryRouter } from 'react-router-dom';
import App from './App';

const STORAGE_KEY = 'devflow.demo.activeOrganization';

function renderApp() {
  return render(
    <MemoryRouter>
      <App />
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Organization persistence', () => {

  // Test 1: Default organization

  it('selects the default organization', () => {

    renderApp();

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('org-1');

  });


  // Test 2: Save selected organization

  it('saves the selected organization', async () => {

    const user = userEvent.setup();

    renderApp();

    await user.selectOptions(
      screen.getByRole('combobox'),
      'org-2'
    );

    expect(
      localStorage.getItem(STORAGE_KEY)
    ).toBe('org-2');

  });


  // Test 3: Restore organization after remount

  it('restores the organization after remount', async () => {

    const user = userEvent.setup();

    const { unmount } = renderApp();

    await user.selectOptions(
      screen.getByRole('combobox'),
      'org-3'
    );

    unmount();

    renderApp();

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('org-3');

  });


  // Test 4: Invalid stored organization

  it('ignores an invalid stored organization', () => {

    localStorage.setItem(
      STORAGE_KEY,
      'invalid-org'
    );

    renderApp();

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('org-1');

  });


  // Test 5: Update active workspace

  it('updates the active workspace', async () => {

    const user = userEvent.setup();

    renderApp();

    await user.selectOptions(
      screen.getByRole('combobox'),
      'org-2'
    );

    expect(
      screen.getByText('Active workspace:', {
        exact: false,
        selector: '.active-workspace'
      })
    ).toHaveTextContent('AI & ML Team');

  });


  // Test 6: Handle unavailable browser storage

  it('works even when browser storage is unavailable', async () => {

    vi.spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('Storage unavailable');
      });

    vi.spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('Storage unavailable');
      });

    const user = userEvent.setup();

    renderApp();

    await user.selectOptions(
      screen.getByRole('combobox'),
      'org-2'
    );

    expect(
      screen.getByRole('combobox')
    ).toHaveValue('org-2');

  });

});