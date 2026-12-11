import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../context/usePreferences.js';
import {
  formatDate,
  formatDateTime,
  formatTime,
  getWeekdayLabels,
} from '../utils/dateTime.js';
import {
  DATE_FORMAT_OPTIONS,
  getLocaleOptions,
  getTimeZoneOptions,
  groupTimeZones,
  WEEK_START_OPTIONS,
} from '../utils/preferences.js';

const PREVIEW_REFRESH_MS = 60_000;
const SUCCESS_VISIBLE_MS = 1750;
const SUCCESS_FADE_MS = 250;

export default function PreferencesPage() {
  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const [now, setNow] = useState(() => new Date());
  const [draft, setDraft] = useState(preferences);
  const [isEditingTimeZone, setIsEditingTimeZone] = useState(false);
  const [timeZoneQuery, setTimeZoneQuery] = useState('');
  const [pickerLayout, setPickerLayout] = useState({ placement: 'down', maxListHeight: 210 });
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [isDismissingFeedback, setIsDismissingFeedback] = useState(false);
  const cardRef = useRef(null);
  const headingRef = useRef(null);
  const triggerRef = useRef(null);
  const timeZoneFieldRef = useRef(null);
  const feedbackIdRef = useRef(0);

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setNow(new Date());
    }, PREVIEW_REFRESH_MS);

    return () => clearInterval(intervalId);
  }, []);

  const localeOptions = getLocaleOptions(draft.locale);
  const timeZoneOptions = useMemo(() => getTimeZoneOptions(draft.timeZone), [draft.timeZone]);
  const groupedTimeZones = useMemo(
    () => groupTimeZones(timeZoneOptions, timeZoneQuery),
    [timeZoneOptions, timeZoneQuery]
  );
  const weekdayLabels = getWeekdayLabels(preferences);

  const updatePickerPlacement = useCallback(() => {
    const cardEl = cardRef.current;
    const triggerEl = triggerRef.current;
    if (!cardEl || !triggerEl) return;

    const cardRect = cardEl.getBoundingClientRect();
    const headingRect = headingRef.current?.getBoundingClientRect();
    const triggerRect = triggerEl.getBoundingClientRect();
    const cardPadding = 16;
    const gap = 6;
    const chromeHeight = 76; // search input + picker padding + borders + gap

    const safeTop = headingRect ? headingRect.bottom + 12 : cardRect.top + cardPadding;
    const spaceBelow = Math.max(0, cardRect.bottom - triggerRect.bottom - cardPadding - gap);
    const spaceAbove = Math.max(0, triggerRect.top - safeTop - gap);

    const placement = spaceBelow >= 220 || spaceBelow >= spaceAbove ? 'down' : 'up';
    const availableSpace = placement === 'down' ? spaceBelow : spaceAbove;
    const maxListHeight = Math.max(80, Math.min(200, Math.floor(availableSpace - chromeHeight)));

    setPickerLayout({ placement, maxListHeight });
  }, []);

  useLayoutEffect(() => {
    if (!isEditingTimeZone) return undefined;
    updatePickerPlacement();
    window.addEventListener('resize', updatePickerPlacement);
    return () => window.removeEventListener('resize', updatePickerPlacement);
  }, [isEditingTimeZone, updatePickerPlacement]);

  useEffect(() => {
    if (!isEditingTimeZone) return undefined;

    function handlePointerDown(event) {
      if (timeZoneFieldRef.current && !timeZoneFieldRef.current.contains(event.target)) {
        setIsEditingTimeZone(false);
        setTimeZoneQuery('');
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isEditingTimeZone]);

  useEffect(() => {
    if (!feedback || feedback.type !== 'success') {
      setIsDismissingFeedback(false);
      return undefined;
    }

    setIsDismissingFeedback(false);
    const fadeTimer = setTimeout(() => {
      setIsDismissingFeedback(true);
    }, SUCCESS_VISIBLE_MS);

    const removeTimer = setTimeout(() => {
      setFeedback(null);
      setIsDismissingFeedback(false);
    }, SUCCESS_VISIBLE_MS + SUCCESS_FADE_MS);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, [feedback]);

  function handleChange(field) {
    return (event) => {
      const value = event.target.value;
      setDraft((prev) => ({ ...prev, [field]: value }));
      setFeedback(null);
    };
  }

  function handleTimeZoneSelect(timeZone) {
    setDraft((prev) => ({ ...prev, timeZone }));
    setTimeZoneQuery('');
    setIsEditingTimeZone(false);
    setFeedback(null);
  }

  function handleTimeZoneKeyDown(event) {
    const options = Array.from(event.currentTarget.querySelectorAll('[role="option"]'));
    if (options.length === 0) return;

    const currentIndex = options.indexOf(document.activeElement);
    let nextIndex = -1;

    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < options.length - 1 ? currentIndex + 1 : 0;
    } else if (event.key === 'ArrowUp') {
      nextIndex = currentIndex > 0 ? currentIndex - 1 : options.length - 1;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      options[nextIndex].focus();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    const result = updatePreferences(draft);
    setIsSaving(false);

    if (result.ok) {
      feedbackIdRef.current += 1;
      setFeedback({
        id: feedbackIdRef.current,
        type: 'success',
        message: 'Preferences saved for this browser.',
      });
    } else {
      feedbackIdRef.current += 1;
      setFeedback({
        id: feedbackIdRef.current,
        type: 'error',
        message: result.error || 'Could not save preferences.',
      });
    }
  }

  function handleReset() {
    setIsSaving(true);
    setFeedback(null);
    setTimeZoneQuery('');
    setIsEditingTimeZone(false);

    const result = resetPreferences();
    setIsSaving(false);

    if (result.ok) {
      feedbackIdRef.current += 1;
      setFeedback({
        id: feedbackIdRef.current,
        type: 'success',
        message: 'Preferences reset to defaults.',
      });
    } else {
      feedbackIdRef.current += 1;
      setFeedback({
        id: feedbackIdRef.current,
        type: 'error',
        message: result.error || 'Could not reset preferences.',
      });
    }
  }

  return (
    <main className="prefs-layout" aria-labelledby="preferences-heading">
      <Link className="prefs-back-link" to="/">
        ← Back to DevFlow
      </Link>
      <header className="prefs-header">
        <p className="eyebrow">WORKSPACE SETTINGS</p>
        <h1 id="preferences-heading">Locale &amp; Timezone Preferences</h1>
        <p className="prefs-subtitle">
          Customize how dates, times, and calendars are formatted in this browser. Preferences are
          stored locally on this device.
        </p>
      </header>

      <div className="prefs-grid">
        <form ref={cardRef} className="prefs-card" onSubmit={handleSubmit} noValidate>
          <h2 ref={headingRef}>Regional Settings</h2>

          <div className="form-field">
            <label htmlFor="pref-locale">Language / Locale</label>
            <div className="select-wrap">
              <select
                id="pref-locale"
                name="locale"
                value={draft.locale}
                onChange={handleChange('locale')}
              >
                {localeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <svg
                className="timezone-chevron select-chevron"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 6L8 10L12 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="pref-date-format">Date Format</label>
            <div className="select-wrap">
              <select
                id="pref-date-format"
                name="dateFormat"
                value={draft.dateFormat}
                onChange={handleChange('dateFormat')}
              >
                {DATE_FORMAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <svg
                className="timezone-chevron select-chevron"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 6L8 10L12 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="pref-week-start">First Day of Week</label>
            <div className="select-wrap">
              <select
                id="pref-week-start"
                name="weekStart"
                value={draft.weekStart}
                onChange={handleChange('weekStart')}
              >
                {WEEK_START_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <svg
                className="timezone-chevron select-chevron"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 6L8 10L12 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>

          <div
            ref={timeZoneFieldRef}
            className="form-field timezone-field"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && isEditingTimeZone) {
                event.preventDefault();
                setIsEditingTimeZone(false);
                setTimeZoneQuery('');
                triggerRef.current?.focus();
              }
            }}
          >
            <span id="pref-timezone-label" className="form-field-label">
              Timezone
            </span>

            <button
              ref={triggerRef}
              type="button"
              className="timezone-trigger"
              data-testid="timezone-trigger"
              aria-haspopup="listbox"
              aria-expanded={isEditingTimeZone}
              aria-controls="pref-timezone-picker"
              aria-labelledby="pref-timezone-label pref-timezone-value"
              onClick={() =>
                setIsEditingTimeZone((open) => {
                  if (open) setTimeZoneQuery('');
                  return !open;
                })
              }
            >
              <span
                id="pref-timezone-value"
                className="timezone-current-value"
                data-testid="selected-timezone"
              >
                {draft.timeZone}
              </span>
              <svg
                className="timezone-chevron"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 6L8 10L12 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {isEditingTimeZone && (
              <div
                id="pref-timezone-picker"
                data-placement={pickerLayout.placement}
                className={`timezone-picker timezone-picker--${pickerLayout.placement}`}
              >
                <div className="timezone-search-row">
                  <input
                    id="pref-timezone-search"
                    type="search"
                    className="timezone-search"
                    placeholder="Search IANA timezone (e.g. kolkata, New York, Europe)..."
                    aria-label="Filter timezones"
                    value={timeZoneQuery}
                    onChange={(event) => setTimeZoneQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                      } else if (event.key === 'ArrowDown') {
                        const firstOption = timeZoneFieldRef.current?.querySelector(
                          '.timezone-listbox [role="option"]'
                        );
                        if (firstOption) {
                          event.preventDefault();
                          firstOption.focus();
                        }
                      }
                    }}
                  />
                  {timeZoneQuery && (
                    <button
                      type="button"
                      className="secondary timezone-clear-btn"
                      onClick={() => setTimeZoneQuery('')}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary timezone-clear-btn"
                    onClick={() => {
                      setIsEditingTimeZone(false);
                      setTimeZoneQuery('');
                    }}
                  >
                    Cancel
                  </button>
                </div>

                <div
                  className="timezone-listbox"
                  role="listbox"
                  aria-labelledby="pref-timezone-label"
                  style={{ maxHeight: `${pickerLayout.maxListHeight}px` }}
                  onKeyDown={handleTimeZoneKeyDown}
                >
                  {groupedTimeZones.length === 0 ? (
                    <p className="timezone-empty" role="status">
                      No matching timezones found for &ldquo;{timeZoneQuery.trim()}&rdquo;.
                    </p>
                  ) : (
                    groupedTimeZones.map((group) => (
                      <div
                        key={group.region}
                        className="timezone-group"
                        role="group"
                        aria-label={group.region}
                      >
                        <div className="timezone-group-label" aria-hidden="true">
                          {group.region}
                        </div>
                        {group.timeZones.map((tz) => {
                          const isSelected = tz === draft.timeZone;
                          return (
                            <button
                              key={tz}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              className={`timezone-option${isSelected ? ' is-selected' : ''}`}
                              onClick={() => handleTimeZoneSelect(tz)}
                            >
                              <span>{tz}</span>
                              {isSelected && (
                                <span className="timezone-check" aria-hidden="true">
                                  ✓
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {feedback && (
            <div
              className={`feedback ${feedback.type === 'error' ? 'feedback-error' : 'feedback-success'}${isDismissingFeedback ? ' feedback-leaving' : ''}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
              aria-live="polite"
            >
              {feedback.message}
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="primary" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save preferences'}
            </button>
            <button type="button" className="secondary" onClick={handleReset} disabled={isSaving}>
              Reset to defaults
            </button>
          </div>
        </form>

        <aside className="prefs-card" aria-labelledby="preview-heading">
          <h2 id="preview-heading">Active Formatting Preview</h2>
          <p className="preview-note">
            Reflects your currently saved preferences across all date/time utilities.
          </p>

          <dl className="preview-list">
            <div className="preview-item">
              <dt>Current Date</dt>
              <dd data-testid="preview-date">{formatDate(now, preferences)}</dd>
            </div>
            <div className="preview-item">
              <dt>Current Time</dt>
              <dd data-testid="preview-time">{formatTime(now, preferences)}</dd>
            </div>
            <div className="preview-item">
              <dt>Current Date &amp; Time</dt>
              <dd data-testid="preview-datetime">
                {formatDateTime(now, preferences)}
              </dd>
            </div>
            <div className="preview-item">
              <dt>Week Start Order</dt>
              <dd data-testid="preview-week-start">{weekdayLabels.join(' · ')}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </main>
  );
}
