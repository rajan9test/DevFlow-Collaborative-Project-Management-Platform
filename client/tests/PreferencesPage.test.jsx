import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../src/context/PreferencesContext.jsx';
import { usePreferences } from '../src/context/usePreferences.js';
import TaskActivityTimeline from '../src/features/activity/TaskActivityTimeline.jsx';
import MilestoneList from '../src/features/projects/MilestoneList.jsx';
import PreferencesPage from '../src/pages/PreferencesPage.jsx';
import { formatDateTime } from '../src/utils/dateTime.js';
import { PREFERENCES_STORAGE_KEY } from '../src/utils/preferences.js';

const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

function renderWithRouter(ui) {
  return render(<MemoryRouter future={routerFuture}>{ui}</MemoryRouter>);
}

function mockStorageSetItemFailure() {
  const target =
    typeof globalThis.Storage !== 'undefined' &&
    globalThis.localStorage instanceof globalThis.Storage
      ? globalThis.Storage.prototype
      : globalThis.localStorage;

  return vi.spyOn(target, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
}

function ConsumerBadge() {
  const { preferences } = usePreferences();
  return (
    <div data-testid="consumer-output">
      {preferences.weekStart}|
      {formatDateTime('2026-12-10T20:00:00.000Z', preferences)}
    </div>
  );
}

describe('PreferencesPage and PreferencesProvider integration', () => {
  it('renders accessible preference controls and updates consumer components immediately on save', async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <PreferencesProvider>
        <PreferencesPage />
        <ConsumerBadge />
      </PreferencesProvider>
    );

    const localeSelect = screen.getByLabelText(/language \/ locale/i);
    const dateFormatSelect = screen.getByLabelText(/date format/i);
    const weekStartSelect = screen.getByLabelText(/first day of week/i);

    await user.selectOptions(localeSelect, 'en-GB');
    await user.selectOptions(dateFormatSelect, 'DD/MM/YYYY');
    await user.selectOptions(weekStartSelect, 'monday');
    await user.click(screen.getByTestId('timezone-trigger'));
    await user.click(screen.getByRole('option', { name: /Asia\/Tokyo/i }));
    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('Asia/Tokyo');

    await user.click(screen.getByRole('button', { name: /save preferences/i }));

    expect(screen.getByRole('status')).toHaveTextContent(/preferences saved/i);
    expect(screen.getByTestId('consumer-output')).toHaveTextContent('monday|11/12/2026, 05:00');
    expect(screen.getByTestId('preview-week-start')).toHaveTextContent(/^Mon ·/);

    const persisted = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY));
    expect(persisted).toEqual({
      locale: 'en-GB',
      dateFormat: 'DD/MM/YYYY',
      weekStart: 'monday',
      timeZone: 'Asia/Tokyo',
    });
  });

  it('displays an error alert when localStorage persistence fails', async () => {
    const user = userEvent.setup();
    const setItemSpy = mockStorageSetItemFailure();

    try {
      renderWithRouter(
        <PreferencesProvider>
          <PreferencesPage />
        </PreferencesProvider>
      );

      await user.click(screen.getByRole('button', { name: /save preferences/i }));

      expect(screen.getByRole('alert')).toHaveTextContent(/unable to persist preferences/i);
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('resets preferences to defaults when Reset to defaults is clicked', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        locale: 'ja-JP',
        dateFormat: 'YYYY-MM-DD',
        weekStart: 'saturday',
        timeZone: 'Asia/Tokyo',
      })
    );

    renderWithRouter(
      <PreferencesProvider>
        <PreferencesPage />
      </PreferencesProvider>
    );

    expect(screen.getByLabelText(/first day of week/i)).toHaveValue('saturday');

    await user.click(screen.getByRole('button', { name: /reset to defaults/i }));

    expect(screen.getByRole('status')).toHaveTextContent(/reset to defaults/i);
    expect(screen.getByLabelText(/language \/ locale/i)).toHaveValue('en-US');
    expect(screen.getByLabelText(/first day of week/i)).toHaveValue('sunday');
  });

  it('includes a valid persisted BCP-47 locale not in SUPPORTED_LOCALES in the locale dropdown', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        locale: 'es-ES',
        dateFormat: 'locale',
        weekStart: 'monday',
        timeZone: 'Europe/Madrid',
      })
    );

    renderWithRouter(
      <PreferencesProvider>
        <PreferencesPage />
      </PreferencesProvider>
    );

    const localeSelect = screen.getByLabelText(/language \/ locale/i);
    expect(localeSelect).toHaveValue('es-ES');
    expect(
      Array.from(localeSelect.options).some((option) => option.value === 'es-ES')
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: /save preferences/i }));
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)).locale).toBe('es-ES');
  });

  it('integrates preferences into MilestoneList due dates and TaskActivityTimeline timestamps', async () => {
    const fetchActivity = vi.fn().mockResolvedValue({
      items: [
        {
          id: 'evt-1',
          type: 'TASK_CREATED',
          createdAt: '2026-12-10T20:00:00.000Z',
          actor: { name: 'Aditya' },
          metadata: {},
        },
      ],
      pagination: { hasNextPage: false },
    });

    renderWithRouter(
      <PreferencesProvider
        initialPreferences={{
          locale: 'en-GB',
          dateFormat: 'DD/MM/YYYY',
          weekStart: 'monday',
          timeZone: 'Asia/Tokyo',
        }}
      >
        <MilestoneList
          milestones={[{ id: 'm1', name: 'Release 1', dueDate: '2026-12-10' }]}
          tasks={[]}
        />
        <TaskActivityTimeline projectId="p1" taskId="t1" fetchActivity={fetchActivity} />
      </PreferencesProvider>
    );

    expect(screen.getByText(/10\/12\/2026/)).toBeInTheDocument();
    expect(await screen.findByText('11/12/2026, 05:00')).toBeInTheDocument();
  });

  it('collapses the timezone selector by default, opens on Change, filters, collapses on select, and persists only on Save', async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <PreferencesProvider
        initialPreferences={{
          locale: 'en-US',
          dateFormat: 'locale',
          weekStart: 'sunday',
          timeZone: 'UTC',
        }}
      >
        <PreferencesPage />
      </PreferencesProvider>
    );

    // Collapsed initially: shows selected timezone trigger, hides search & listbox
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('UTC');
    expect(screen.queryByLabelText(/filter timezones/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();

    // Open via clicking the timezone selector trigger
    await user.click(screen.getByTestId('timezone-trigger'));
    const searchInput = screen.getByLabelText(/filter timezones/i);
    expect(searchInput).toBeVisible();
    expect(screen.getByRole('listbox', { name: /timezone/i })).toBeVisible();

    // Empty search results and clear-search control
    await user.type(searchInput, 'Atlantis');
    expect(screen.getByText(/no matching timezones found/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear/i }));
    expect(searchInput).toHaveValue('');

    // Live filter and keyboard selection collapses picker and clears query
    await user.type(searchInput, 'kolkata');
    const kolkataOption = screen.getByRole('option', { name: /Asia\/Kolkata/i });
    expect(kolkataOption).toBeVisible();
    expect(screen.queryByRole('option', { name: /Europe\/London/i })).not.toBeInTheDocument();

    kolkataOption.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('Asia/Kolkata');
    expect(screen.queryByLabelText(/filter timezones/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();

    // Reopening starts with a fresh empty search query
    await user.click(screen.getByTestId('timezone-trigger'));
    expect(screen.getByLabelText(/filter timezones/i)).toHaveValue('');
    expect(screen.getByRole('option', { name: /Asia\/Kolkata/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // Save persists the selection
    await user.click(screen.getByRole('button', { name: /save preferences/i }));
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)).timeZone).toBe(
      'Asia/Kolkata'
    );

    // Cancel closes the picker without changing the draft selection
    await user.click(screen.getByTestId('timezone-trigger'));
    const listbox = screen.getByRole('listbox', { name: /timezone/i });
    expect(listbox).toBeVisible();
    await user.type(screen.getByLabelText(/filter timezones/i), 'London');
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));

    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('Asia/Kolkata');

    // Reopen via trigger and verify previous cancelled search query was cleared
    await user.click(screen.getByTestId('timezone-trigger'));
    expect(screen.getByLabelText(/filter timezones/i)).toHaveValue('');

    // Picker renders as an anchored overlay container so opening it does not expand document height
    const picker = document.getElementById('pref-timezone-picker');
    expect(picker).toHaveClass('timezone-picker');
    expect(screen.getByRole('listbox', { name: /timezone/i })).toHaveClass('timezone-listbox');

    // Clicking outside closes the overlay without altering the selected timezone
    await user.click(document.body);
    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('Asia/Kolkata');

    // Pressing Escape closes the overlay without altering the selected timezone
    await user.click(screen.getByTestId('timezone-trigger'));
    expect(screen.getByRole('listbox', { name: /timezone/i })).toBeVisible();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox', { name: /timezone/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('Asia/Kolkata');
  });

  it('uses the current timestamp in preview, refreshes every 60s, updates immediately on timezone change, and cleans up interval on unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-11T04:00:00.000Z'));
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    const { unmount } = renderWithRouter(
      <PreferencesProvider
        initialPreferences={{
          locale: 'en-GB',
          dateFormat: 'DD/MM/YYYY',
          weekStart: 'monday',
          timeZone: 'UTC',
        }}
      >
        <PreferencesPage />
      </PreferencesProvider>
    );

    // Date, time, and date-time all reflect the exact same instant (04:00 UTC)
    expect(screen.getByTestId('preview-date')).toHaveTextContent('11/12/2026');
    expect(screen.getByTestId('preview-time')).toHaveTextContent('04:00');
    expect(screen.getByTestId('preview-datetime')).toHaveTextContent('11/12/2026, 04:00');
    expect(screen.queryByTestId('preview-date-only')).not.toBeInTheDocument();

    // Advance 60 seconds -> preview refreshes to 04:01 UTC
    await vi.advanceTimersByTimeAsync(60_000);
    expect(screen.getByTestId('preview-time')).toHaveTextContent('04:01');
    expect(screen.getByTestId('preview-datetime')).toHaveTextContent('11/12/2026, 04:01');

    // Changing timezone updates preview immediately without waiting for next interval
    await user.click(screen.getByTestId('timezone-trigger'));
    await user.click(screen.getByRole('option', { name: /America\/New_York/i }));
    await user.click(screen.getByRole('button', { name: /save preferences/i }));

    expect(screen.getByTestId('preview-date')).toHaveTextContent('10/12/2026');
    expect(screen.getByTestId('preview-time')).toHaveTextContent('23:01');
    expect(screen.getByTestId('preview-datetime')).toHaveTextContent('10/12/2026, 23:01');

    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();

    clearIntervalSpy.mockRestore();
    vi.useRealTimers();
  });

  it('positions the timezone picker upward when space below is tight and downward when space below is sufficient', async () => {
    const user = userEvent.setup();
    const { container } = renderWithRouter(
      <PreferencesProvider>
        <PreferencesPage />
      </PreferencesProvider>
    );

    const card = container.querySelector('form.prefs-card');
    const heading = container.querySelector('form.prefs-card > h2');
    const summaryRow = container.querySelector('.timezone-trigger');

    // Case 1: tight space below (80px), space above below heading (460 - (146 + 12) - 6 = 296px) -> opens upward, clamped safely below heading
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 600,
      left: 0,
      right: 500,
      width: 500,
      height: 500,
    });
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
      top: 124,
      bottom: 146,
      left: 24,
      right: 476,
      width: 452,
      height: 22,
    });
    vi.spyOn(summaryRow, 'getBoundingClientRect').mockReturnValue({
      top: 460,
      bottom: 504,
      left: 24,
      right: 476,
      width: 452,
      height: 44,
    });

    await user.click(screen.getByTestId('timezone-trigger'));
    const upwardPicker = document.getElementById('pref-timezone-picker');
    expect(upwardPicker).toHaveAttribute('data-placement', 'up');
    expect(upwardPicker).toHaveClass('timezone-picker--up');
    expect(screen.getByRole('listbox', { name: /timezone/i }).style.maxHeight).toBe('200px');

    await user.click(screen.getByRole('button', { name: /^cancel$/i }));

    // Case 2: tighter space between heading (bottom=240) and trigger (top=400) -> maxHeight shrinks to 400 - 252 - 6 - 76 = 80px (clamped min 80)
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
      top: 218,
      bottom: 240,
      left: 24,
      right: 476,
      width: 452,
      height: 22,
    });
    vi.spyOn(summaryRow, 'getBoundingClientRect').mockReturnValue({
      top: 400,
      bottom: 444,
      left: 24,
      right: 476,
      width: 452,
      height: 44,
    });

    await user.click(screen.getByTestId('timezone-trigger'));
    expect(screen.getByRole('listbox', { name: /timezone/i }).style.maxHeight).toBe('80px');
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));

    // Case 3: ample space below (300px) -> opens downward
    vi.spyOn(heading, 'getBoundingClientRect').mockReturnValue({
      top: 110,
      bottom: 132,
      left: 24,
      right: 476,
      width: 452,
      height: 22,
    });
    vi.spyOn(summaryRow, 'getBoundingClientRect').mockReturnValue({
      top: 150,
      bottom: 194,
      left: 24,
      right: 476,
      width: 452,
      height: 44,
    });

    await user.click(screen.getByTestId('timezone-trigger'));
    const downwardPicker = document.getElementById('pref-timezone-picker');
    expect(downwardPicker).toHaveAttribute('data-placement', 'down');
    expect(downwardPicker).toHaveClass('timezone-picker--down');
    expect(screen.getByRole('listbox', { name: /timezone/i }).style.maxHeight).toBe('200px');
  });

  it('prevents Enter in the timezone search input from submitting the form and matches space-separated queries like New York', async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <PreferencesProvider
        initialPreferences={{
          locale: 'en-US',
          dateFormat: 'locale',
          weekStart: 'sunday',
          timeZone: 'UTC',
        }}
      >
        <PreferencesPage />
      </PreferencesProvider>
    );

    await user.click(screen.getByTestId('timezone-trigger'));
    const searchInput = screen.getByLabelText(/filter timezones/i);

    await user.type(searchInput, 'New York{Enter}');

    // Form must NOT submit, picker remains open, query unchanged, results visible
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: /timezone/i })).toBeVisible();
    expect(searchInput).toHaveValue('New York');
    const nyOption = screen.getByRole('option', { name: /America\/New_York/i });
    expect(nyOption).toBeVisible();
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();

    // Selecting updates draft only; Save persists
    await user.click(nyOption);
    expect(screen.getByTestId('selected-timezone')).toHaveTextContent('America/New_York');
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();

    await user.click(screen.getByRole('button', { name: /save preferences/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/preferences saved/i);
    expect(JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)).timeZone).toBe(
      'America/New_York'
    );
  });

  it('auto-dismisses success feedback after ~1.75s with fade-out, restarts timer on repeated save, keeps errors visible, and cleans up on unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    let setItemSpy = null;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    try {
      const { unmount } = renderWithRouter(
        <PreferencesProvider>
          <PreferencesPage />
        </PreferencesProvider>
      );

      const saveButton = screen.getByRole('button', { name: /save preferences/i });

      // First save -> visible immediately and still visible at 1200ms
      await user.click(saveButton);
      expect(screen.getByRole('status')).toHaveTextContent(/preferences saved/i);

      await vi.advanceTimersByTimeAsync(1200);
      expect(screen.getByRole('status')).toBeInTheDocument();

      // Second save at 1200ms -> restarts the 1750ms timer
      await user.click(saveButton);
      await vi.advanceTimersByTimeAsync(1200);
      expect(screen.getByRole('status')).toBeInTheDocument();

      // Advance remaining 550ms -> enters leaving animation state
      await vi.advanceTimersByTimeAsync(550);
      expect(screen.getByRole('status')).toHaveClass('feedback-leaving');

      // Advance 250ms animation -> removed from DOM
      await vi.advanceTimersByTimeAsync(250);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      // Error messages do NOT auto-dismiss
      setItemSpy = mockStorageSetItemFailure();
      await user.click(saveButton);
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to persist preferences/i);

      await vi.advanceTimersByTimeAsync(5000);
      expect(screen.getByRole('alert')).toBeInTheDocument();
      setItemSpy.mockRestore();
      setItemSpy = null;

      // Unmount cleans up pending success timers
      await user.click(saveButton);
      expect(screen.getByRole('status')).toBeInTheDocument();
      unmount();
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      setItemSpy?.mockRestore();
      clearTimeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
