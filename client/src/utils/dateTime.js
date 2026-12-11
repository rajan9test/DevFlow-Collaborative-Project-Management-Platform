import { isValidLocale, isValidTimeZone } from './preferences.js';

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const WEEK_START_INDEX = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function pad2(value) {
  return String(value).padStart(2, '0');
}

function resolveLocale(locale) {
  return isValidLocale(locale) ? locale : 'en-US';
}

function resolveTimeZone(timeZone) {
  return isValidTimeZone(timeZone) ? timeZone : 'UTC';
}

export function parseDateOnly(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const match = DATE_ONLY_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function toValidDate(input) {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }

  if (typeof input === 'string' || typeof input === 'number') {
    const parsed = new Date(input);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

function formatDateParts(year, month, day, { locale, dateFormat }) {
  if (dateFormat === 'YYYY-MM-DD') {
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }
  if (dateFormat === 'MM/DD/YYYY') {
    return `${pad2(month)}/${pad2(day)}/${year}`;
  }
  if (dateFormat === 'DD/MM/YYYY') {
    return `${pad2(day)}/${pad2(month)}/${year}`;
  }
  if (dateFormat === 'DD.MM.YYYY') {
    return `${pad2(day)}.${pad2(month)}.${year}`;
  }
  if (dateFormat === 'YYYY/MM/DD') {
    return `${year}/${pad2(month)}/${pad2(day)}`;
  }

  const resolvedLocale = resolveLocale(locale);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (dateFormat === 'DD MMM YYYY' || dateFormat === 'MMM DD, YYYY') {
    const monthShort = new Intl.DateTimeFormat(resolvedLocale, {
      month: 'short',
      timeZone: 'UTC',
    }).format(utcDate);

    return dateFormat === 'DD MMM YYYY'
      ? `${pad2(day)} ${monthShort} ${year}`
      : `${monthShort} ${pad2(day)}, ${year}`;
  }

  return new Intl.DateTimeFormat(resolvedLocale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(utcDate);
}

export function formatDateOnly(dateString, preferences = {}) {
  const parsed = parseDateOnly(dateString);
  if (!parsed) {
    return '';
  }

  return formatDateParts(parsed.year, parsed.month, parsed.day, preferences);
}

export function formatWeekdayOnly(dateString, preferences = {}) {
  const parsed = parseDateOnly(dateString);
  if (!parsed) {
    return '';
  }

  return new Intl.DateTimeFormat(resolveLocale(preferences.locale), {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function formatDate(input, preferences = {}) {
  if (typeof input === 'string' && parseDateOnly(input)) {
    return formatDateOnly(input, preferences);
  }

  const date = toValidDate(input);
  if (!date) {
    return '';
  }

  const locale = resolveLocale(preferences.locale);
  const timeZone = resolveTimeZone(preferences.timeZone);

  if (!preferences.dateFormat || preferences.dateFormat === 'locale') {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeZone,
    }).format(date);
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return formatDateParts(Number(byType.year), Number(byType.month), Number(byType.day), {
    locale,
    dateFormat: preferences.dateFormat,
  });
}

export function formatTime(input, preferences = {}, options = {}) {
  const date = toValidDate(input);
  if (!date) {
    return '';
  }

  const locale = resolveLocale(preferences.locale);
  const timeZone = resolveTimeZone(preferences.timeZone);

  if (options.includeTimeZoneName) {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
      timeZone,
    }).format(date);
  }

  return new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    timeZone,
  }).format(date);
}

export function formatDateTime(input, preferences = {}, options = {}) {
  if (typeof input === 'string' && parseDateOnly(input)) {
    return formatDateOnly(input, preferences);
  }

  const date = toValidDate(input);
  if (!date) {
    return '';
  }

  return `${formatDate(date, preferences)}, ${formatTime(date, preferences, options)}`;
}

export function getWeekStartIndex(weekStart) {
  return WEEK_START_INDEX[weekStart] ?? 0;
}

export function getWeekdayLabels(preferences = {}) {
  const locale = resolveLocale(preferences.locale);
  const formatter = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  });

  // 2026-01-04 is a Sunday in UTC
  const sundayLabels = Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(Date.UTC(2026, 0, 4 + index)))
  );

  const startIndex = getWeekStartIndex(preferences.weekStart);
  return [...sundayLabels.slice(startIndex), ...sundayLabels.slice(0, startIndex)];
}
