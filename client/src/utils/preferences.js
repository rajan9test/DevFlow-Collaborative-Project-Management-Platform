export const PREFERENCES_STORAGE_KEY = 'devflow-preferences';

const PREDEFINED_LOCALE_TAGS = [
  'en-US',
  'en-GB',
  'en-IN',
  'en-AU',
  'hi-IN',
  'fr-FR',
  'de-DE',
  'es-ES',
  'pt-BR',
  'it-IT',
  'ja-JP',
  'zh-CN',
  'zh-TW',
  'ko-KR',
  'ar-SA',
  'bn-IN',
  'gu-IN',
  'mr-IN',
  'ta-IN',
  'te-IN',
  'nl-NL',
  'ru-RU',
  'tr-TR',
  'id-ID',
  'th-TH',
];

const FALLBACK_LOCALE_LABELS = {
  'en-US': 'English (United States)',
  'en-GB': 'English (United Kingdom)',
  'en-IN': 'English (India)',
  'en-AU': 'English (Australia)',
  'hi-IN': 'Hindi (India)',
  'fr-FR': 'French (France)',
  'de-DE': 'German (Germany)',
  'es-ES': 'Spanish (Spain)',
  'pt-BR': 'Portuguese (Brazil)',
  'it-IT': 'Italian (Italy)',
  'ja-JP': 'Japanese (Japan)',
  'zh-CN': 'Chinese (Simplified, China)',
  'zh-TW': 'Chinese (Traditional, Taiwan)',
  'ko-KR': 'Korean (South Korea)',
  'ar-SA': 'Arabic (Saudi Arabia)',
  'bn-IN': 'Bengali (India)',
  'gu-IN': 'Gujarati (India)',
  'mr-IN': 'Marathi (India)',
  'ta-IN': 'Tamil (India)',
  'te-IN': 'Telugu (India)',
  'nl-NL': 'Dutch (Netherlands)',
  'ru-RU': 'Russian (Russia)',
  'tr-TR': 'Turkish (Turkey)',
  'id-ID': 'Indonesian (Indonesia)',
  'th-TH': 'Thai (Thailand)',
};

export function formatLocaleLabel(locale) {
  if (typeof locale !== 'string' || locale.trim().length === 0) {
    return '';
  }

  try {
    if (typeof Intl.DisplayNames === 'function') {
      const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
      const display = displayNames.of(locale);
      if (display && display !== locale) {
        return `${display} (${locale})`;
      }
    }
  } catch {
    // Fall back to static map or raw BCP-47 tag
  }

  return FALLBACK_LOCALE_LABELS[locale] || locale;
}

export const SUPPORTED_LOCALES = PREDEFINED_LOCALE_TAGS.map((value) => ({
  value,
  label: formatLocaleLabel(value),
}));

export const DATE_FORMAT_OPTIONS = [
  { value: 'locale', label: 'Locale default' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (2026-12-10)' },
  { value: 'MM/DD/YYYY', label: 'MM/DD/YYYY (12/10/2026)' },
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (10/12/2026)' },
  { value: 'DD MMM YYYY', label: 'DD MMM YYYY (10 Dec 2026)' },
  { value: 'MMM DD, YYYY', label: 'MMM DD, YYYY (Dec 10, 2026)' },
  { value: 'DD.MM.YYYY', label: 'DD.MM.YYYY (10.12.2026)' },
  { value: 'YYYY/MM/DD', label: 'YYYY/MM/DD (2026/12/10)' },
];

export const WEEK_START_OPTIONS = [
  { value: 'sunday', label: 'Sunday' },
  { value: 'monday', label: 'Monday' },
  { value: 'tuesday', label: 'Tuesday' },
  { value: 'wednesday', label: 'Wednesday' },
  { value: 'thursday', label: 'Thursday' },
  { value: 'friday', label: 'Friday' },
  { value: 'saturday', label: 'Saturday' },
];

export const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const VALID_DATE_FORMATS = new Set(DATE_FORMAT_OPTIONS.map((option) => option.value));
const VALID_WEEK_STARTS = new Set(WEEK_START_OPTIONS.map((option) => option.value));

export function isValidLocale(locale) {
  if (typeof locale !== 'string' || locale.trim().length === 0) {
    return false;
  }

  try {
    return Intl.DateTimeFormat.supportedLocalesOf([locale]).length > 0;
  } catch {
    return false;
  }
}

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.trim().length === 0) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function detectBrowserTimeZone() {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(resolved) ? resolved : 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getDefaultPreferences() {
  return {
    locale: 'en-US',
    dateFormat: 'locale',
    weekStart: 'sunday',
    timeZone: detectBrowserTimeZone(),
  };
}

export function getLocaleOptions(currentLocale) {
  if (!isValidLocale(currentLocale)) {
    return SUPPORTED_LOCALES;
  }

  if (SUPPORTED_LOCALES.some((option) => option.value === currentLocale)) {
    return SUPPORTED_LOCALES;
  }

  return [...SUPPORTED_LOCALES, { value: currentLocale, label: formatLocaleLabel(currentLocale) }];
}

export function getTimeZoneOptions(currentTimeZone) {
  const options = new Set(['UTC']);
  const detected = detectBrowserTimeZone();

  if (isValidTimeZone(detected)) {
    options.add(detected);
  }
  if (isValidTimeZone(currentTimeZone)) {
    options.add(currentTimeZone);
  }

  let discovered = [];
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const supported = Intl.supportedValuesOf('timeZone');
      if (Array.isArray(supported) && supported.length > 0) {
        discovered = supported;
      }
    }
  } catch {
    discovered = [];
  }

  const sourceList = discovered.length > 0 ? [...COMMON_TIMEZONES, ...discovered] : COMMON_TIMEZONES;
  for (const tz of sourceList) {
    if (isValidTimeZone(tz)) {
      options.add(tz);
    }
  }

  return Array.from(options);
}

export function groupTimeZones(timeZones, searchQuery = '', selectedTimeZone = '') {
  const query = typeof searchQuery === 'string' ? searchQuery.trim().toLowerCase() : '';
  const groups = new Map();

  for (const tz of timeZones) {
    const normalizedTz = tz.toLowerCase();
    const matchesQuery =
      !query ||
      normalizedTz.includes(query) ||
      normalizedTz.replace(/_/g, ' ').includes(query);
    const isSelected = Boolean(selectedTimeZone && tz === selectedTimeZone);
    if (!matchesQuery && !isSelected) {
      continue;
    }

    const slashIndex = tz.indexOf('/');
    const rawRegion = slashIndex > 0 ? tz.slice(0, slashIndex) : 'General';
    const region = rawRegion === 'Etc' ? 'General' : rawRegion;

    if (!groups.has(region)) {
      groups.set(region, []);
    }
    groups.get(region).push(tz);
  }

  const regions = Array.from(groups.keys()).sort((a, b) => {
    if (a === 'General') return -1;
    if (b === 'General') return 1;
    return a.localeCompare(b);
  });

  return regions.map((region) => ({
    region,
    timeZones: groups.get(region),
  }));
}

export function validatePreferences(raw) {
  const defaults = getDefaultPreferences();

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  return {
    locale: isValidLocale(raw.locale) ? raw.locale : defaults.locale,
    dateFormat: VALID_DATE_FORMATS.has(raw.dateFormat) ? raw.dateFormat : defaults.dateFormat,
    weekStart: VALID_WEEK_STARTS.has(raw.weekStart) ? raw.weekStart : defaults.weekStart,
    timeZone: isValidTimeZone(raw.timeZone) ? raw.timeZone : defaults.timeZone,
  };
}

export function loadPreferences(storage = globalThis?.localStorage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') {
      return getDefaultPreferences();
    }

    const stored = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (!stored) {
      return getDefaultPreferences();
    }

    return validatePreferences(JSON.parse(stored));
  } catch {
    return getDefaultPreferences();
  }
}

export function savePreferences(preferences, storage = globalThis?.localStorage) {
  const validated = validatePreferences(preferences);

  try {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, preferences: validated, error: 'Browser storage is unavailable.' };
    }

    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(validated));
    return { ok: true, preferences: validated, error: null };
  } catch {
    return {
      ok: false,
      preferences: validated,
      error: 'Unable to persist preferences to browser storage.',
    };
  }
}
