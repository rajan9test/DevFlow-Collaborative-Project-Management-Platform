import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateOnly,
  formatDateTime,
  formatTime,
  getWeekStartIndex,
  getWeekdayLabels,
} from '../src/utils/dateTime.js';

describe('dateTime formatting utilities', () => {
  const sampleTimestamp = '2026-12-10T18:30:00.000Z';

  it('formats dates according to locale changes when dateFormat is locale', () => {
    const usDate = formatDate(sampleTimestamp, {
      locale: 'en-US',
      dateFormat: 'locale',
      timeZone: 'UTC',
    });
    const frDate = formatDate(sampleTimestamp, {
      locale: 'fr-FR',
      dateFormat: 'locale',
      timeZone: 'UTC',
    });

    expect(usDate).not.toBe(frDate);
    expect(usDate).toContain('2026');
    expect(frDate).toContain('2026');
  });

  it('formats both timestamps and date-only values for all supported dateFormat options', () => {
    const base = { locale: 'en-US', timeZone: 'UTC' };
    const expected = [
      ['YYYY-MM-DD', '2026-12-10'],
      ['MM/DD/YYYY', '12/10/2026'],
      ['DD/MM/YYYY', '10/12/2026'],
      ['DD MMM YYYY', '10 Dec 2026'],
      ['MMM DD, YYYY', 'Dec 10, 2026'],
      ['DD.MM.YYYY', '10.12.2026'],
      ['YYYY/MM/DD', '2026/12/10'],
    ];

    for (const [dateFormat, output] of expected) {
      expect(formatDate(sampleTimestamp, { ...base, dateFormat })).toBe(output);
      expect(formatDateOnly('2026-12-10', { ...base, dateFormat })).toBe(output);
    }
  });

  it('converts timestamps across IANA timezones', () => {
    // 2026-12-10T20:00:00.000Z is Dec 10 in New York (-5h = 15:00) and Dec 11 in Tokyo (+9h = 05:00)
    const utcEvening = '2026-12-10T20:00:00.000Z';

    expect(
      formatDate(utcEvening, {
        locale: 'en-US',
        dateFormat: 'YYYY-MM-DD',
        timeZone: 'America/New_York',
      })
    ).toBe('2026-12-10');

    expect(
      formatDate(utcEvening, {
        locale: 'en-US',
        dateFormat: 'YYYY-MM-DD',
        timeZone: 'Asia/Tokyo',
      })
    ).toBe('2026-12-11');

    expect(
      formatTime(utcEvening, {
        locale: 'en-GB',
        timeZone: 'Asia/Kolkata',
      })
    ).toBe('01:30');
  });

  it('handles daylight saving time (DST) transitions accurately', () => {
    // Same UTC time (17:00Z) in winter (EST = UTC-5 -> 12:00) vs summer (EDT = UTC-4 -> 13:00)
    const winterTime = formatTime('2026-01-15T17:00:00.000Z', {
      locale: 'en-GB',
      timeZone: 'America/New_York',
    });
    const summerTime = formatTime('2026-07-15T17:00:00.000Z', {
      locale: 'en-GB',
      timeZone: 'America/New_York',
    });

    expect(winterTime).toBe('12:00');
    expect(summerTime).toBe('13:00');
  });

  it('handles the exact spring-forward DST transition in America/New_York with abbreviations', () => {
    const prefs = {
      locale: 'en-US',
      timeZone: 'America/New_York',
    };

    const beforeTransition = formatTime('2026-03-08T06:59:00Z', prefs, {
      includeTimeZoneName: true,
    });
    const afterTransition = formatTime('2026-03-08T07:00:00Z', prefs, {
      includeTimeZoneName: true,
    });

    expect(beforeTransition).toBe('01:59 AM EST');
    expect(afterTransition).toBe('03:00 AM EDT');
  });

  it('keeps date-only values on the exact calendar day across all timezones', () => {
    const dateOnly = '2026-12-10';
    const zones = ['America/Los_Angeles', 'America/New_York', 'UTC', 'Asia/Kolkata', 'Asia/Tokyo'];

    for (const timeZone of zones) {
      expect(
        formatDateOnly(dateOnly, { locale: 'en-US', dateFormat: 'YYYY-MM-DD', timeZone })
      ).toBe('2026-12-10');
      expect(formatDate(dateOnly, { locale: 'en-US', dateFormat: 'YYYY-MM-DD', timeZone })).toBe(
        '2026-12-10'
      );
      expect(
        formatDateTime(dateOnly, { locale: 'en-US', dateFormat: 'YYYY-MM-DD', timeZone })
      ).toBe('2026-12-10');
    }
  });

  it('rotates weekday labels for all seven weekStart preferences', () => {
    const expected = [
      ['sunday', 0, 'Sun'],
      ['monday', 1, 'Mon'],
      ['tuesday', 2, 'Tue'],
      ['wednesday', 3, 'Wed'],
      ['thursday', 4, 'Thu'],
      ['friday', 5, 'Fri'],
      ['saturday', 6, 'Sat'],
    ];

    for (const [weekStart, index, firstLabel] of expected) {
      expect(getWeekStartIndex(weekStart)).toBe(index);
      const labels = getWeekdayLabels({ locale: 'en-US', weekStart });
      expect(labels).toHaveLength(7);
      expect(labels[0]).toBe(firstLabel);
    }
  });

  it('falls back safely on unsupported locale or invalid timezone without throwing', () => {
    const formatted = formatDateTime(sampleTimestamp, {
      locale: 'invalid_locale_tag',
      dateFormat: 'YYYY-MM-DD',
      timeZone: 'Invalid/Timezone',
    });

    expect(formatted).toContain('2026-12-10');
  });
});
