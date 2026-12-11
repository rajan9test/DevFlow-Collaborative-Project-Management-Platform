import { useCallback, useMemo, useState } from 'react';
import {
  getDefaultPreferences,
  loadPreferences,
  savePreferences,
} from '../utils/preferences.js';
import { PreferencesContext } from './usePreferences.js';

export function PreferencesProvider({ children, initialPreferences }) {
  const [preferences, setPreferences] = useState(
    () => initialPreferences ?? loadPreferences()
  );

  const updatePreferences = useCallback((nextPreferences) => {
    const result = savePreferences(nextPreferences);
    setPreferences(result.preferences);
    return result;
  }, []);

  const resetPreferences = useCallback(() => {
    const defaults = getDefaultPreferences();
    const result = savePreferences(defaults);
    setPreferences(result.preferences);
    return result;
  }, []);

  const value = useMemo(
    () => ({
      preferences,
      updatePreferences,
      resetPreferences,
    }),
    [preferences, updatePreferences, resetPreferences]
  );

  return (
    <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
  );
}
