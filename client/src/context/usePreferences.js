import { createContext, useContext } from 'react';
import { getDefaultPreferences } from '../utils/preferences.js';

export const PreferencesContext = createContext(null);

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return context;
}

export function useOptionalPreferences() {
  const context = useContext(PreferencesContext);
  return context?.preferences ?? getDefaultPreferences();
}
