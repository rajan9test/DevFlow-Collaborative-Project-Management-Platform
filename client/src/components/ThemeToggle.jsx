import { useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'devflow_theme';
const DEFAULT_THEME = 'dark';

function getInitialTheme() {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
  return storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : DEFAULT_THEME;
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  return (
    <div className="theme-control">
      <label htmlFor="devflow-theme">Appearance</label>
      <select
        id="devflow-theme"
        aria-label="Color theme"
        value={theme}
        onChange={(event) => setTheme(event.target.value)}
      >
        <option value="dark">Dark</option>
        <option value="light">Light</option>
      </select>
    </div>
  );
}
