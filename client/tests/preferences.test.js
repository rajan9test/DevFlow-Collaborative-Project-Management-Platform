import { describe, expect, it, vi } from 'vitest';
import {
  COMMON_TIMEZONES,
  PREFERENCES_STORAGE_KEY,
  SUPPORTED_LOCALES,
  WEEK_START_OPTIONS,
  detectBrowserTimeZone,
  getDefaultPreferences,
  getLocaleOptions,
  getTimeZoneOptions,
  groupTimeZones,
  loadPreferences,
  savePreferences,
  validatePreferences,
} from '../src/utils/preferences.js';

describe('preferences utilities', () => {
  it('returns safe default preferences with a valid IANA timezone', () => {
    const defaults = getDefaultPreferences();

    expect(defaults.locale).toBe('en-US');
    expect(defaults.dateFormat).toBe('locale');
    expect(defaults.weekStart).toBe('sunday');
    expect(typeof defaults.timeZone).toBe('string');
    expect(defaults.timeZone.length).toBeGreaterThan(0);
  });

  it('falls back to UTC when browser timezone detection fails', () => {
    const originalDateTimeFormat = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function MockDateTimeFormat(...args) {
      if (args.length === 0) {
        return {
          resolvedOptions: () => ({ timeZone: 'Invalid/Zone' }),
        };
      }
      return new originalDateTimeFormat(...args);
    });

    expect(detectBrowserTimeZone()).toBe('UTC');
    vi.restoreAllMocks();
  });

  it('saves and loads preferences using the devflow-preferences key', () => {
    const input = {
      locale: 'en-GB',
      dateFormat: 'DD/MM/YYYY',
      weekStart: 'monday',
      timeZone: 'Europe/London',
    };

    const result = savePreferences(input);
    expect(result.ok).toBe(true);
    expect(result.preferences).toEqual(input);

    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    expect(JSON.parse(raw)).toEqual(input);
    expect(loadPreferences()).toEqual(input);
  });

  it('handles malformed localStorage JSON and non-object values safely', () => {
    const defaults = getDefaultPreferences();

    localStorage.setItem(PREFERENCES_STORAGE_KEY, '{not-valid-json');
    expect(loadPreferences()).toEqual(defaults);

    localStorage.setItem(PREFERENCES_STORAGE_KEY, 'null');
    expect(loadPreferences()).toEqual(defaults);

    localStorage.setItem(PREFERENCES_STORAGE_KEY, '["unexpected-array"]');
    expect(loadPreferences()).toEqual(defaults);
  });

  it('falls back safely for invalid locale, invalid timezone, and unexpected field values', () => {
    const defaults = getDefaultPreferences();

    const validated = validatePreferences({
      locale: 'xx_INVALID_LOCALE',
      dateFormat: 'YY-MM-DD',
      weekStart: 'funday',
      timeZone: 'Mars/Olympus_Mons',
    });

    expect(validated).toEqual(defaults);
  });

  it('handles localStorage read and write errors without throwing', () => {
    const failingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    expect(loadPreferences(failingStorage)).toEqual(getDefaultPreferences());

    const saveResult = savePreferences(
      {
        locale: 'en-US',
        dateFormat: 'YYYY-MM-DD',
        weekStart: 'monday',
        timeZone: 'Asia/Kolkata',
      },
      failingStorage
    );

    expect(saveResult.ok).toBe(false);
    expect(saveResult.error).toBeTruthy();
  });

  it('provides 25 predefined locales with readable labels and preserves arbitrary valid BCP-47 locales', () => {
    expect(SUPPORTED_LOCALES.length).toBeGreaterThanOrEqual(25);
    expect(SUPPORTED_LOCALES.some((item) => item.value === 'hi-IN')).toBe(true);
    expect(SUPPORTED_LOCALES.some((item) => item.value === 'zh-CN')).toBe(true);
    expect(SUPPORTED_LOCALES.some((item) => item.value === 'zh-TW')).toBe(true);
    expect(SUPPORTED_LOCALES.some((item) => item.value === 'gu-IN')).toBe(true);

    const withCustom = getLocaleOptions('es-AR');
    expect(withCustom.some((item) => item.value === 'es-AR')).toBe(true);
  });

  it('accepts all seven week-start values in validation', () => {
    expect(WEEK_START_OPTIONS).toHaveLength(7);
    for (const option of WEEK_START_OPTIONS) {
      expect(validatePreferences({ weekStart: option.value }).weekStart).toBe(option.value);
    }
  });

  it('populates timezones with UTC, browser timezone, and preserved alias, and falls back when supportedValuesOf fails', () => {
    const zones = getTimeZoneOptions('Asia/Calcutta');
    expect(zones).toContain('UTC');
    expect(zones).toContain(detectBrowserTimeZone());
    expect(zones).toContain('Asia/Calcutta');

    const originalSupportedValuesOf = Intl.supportedValuesOf;
    vi.spyOn(Intl, 'supportedValuesOf').mockImplementation(() => {
      throw new Error('Unsupported');
    });

    const fallbackZones = getTimeZoneOptions('Asia/Calcutta');
    for (const commonZone of COMMON_TIMEZONES) {
      expect(fallbackZones).toContain(commonZone);
    }
    expect(fallbackZones).toContain('Asia/Calcutta');

    Intl.supportedValuesOf = originalSupportedValuesOf;
    vi.restoreAllMocks();
  });

  it('groups and filters timezones while keeping the selected timezone available', () => {
    const grouped = groupTimeZones(
      ['UTC', 'America/New_York', 'Asia/Kolkata', 'Asia/Tokyo'],
      'tokyo',
      'America/New_York'
    );

    expect(grouped.map((g) => g.region)).toEqual(['America', 'Asia']);
    expect(grouped[0].timeZones).toEqual(['America/New_York']);
    expect(grouped[1].timeZones).toEqual(['Asia/Tokyo']);
  });
});
