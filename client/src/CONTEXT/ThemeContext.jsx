
import React, {
  createContext,
  useContext,
  useEffect,
  useState
} from 'react';

const ThemeContext = createContext(null);

const getSystemTheme = () => {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

const getPreference = () => {
  if (typeof window === 'undefined') return 'system';
  const saved = window.localStorage.getItem('devflow-theme');

  return ['light', 'dark', 'system'].includes(saved)
    ? saved
    : 'system';
};

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(getPreference);

  const [theme, setTheme] = useState(() => {
    const saved = getPreference();

    return saved === 'system' ? getSystemTheme() : saved;
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      '(prefers-color-scheme: dark)'
    );

    const updateTheme = () => {
      if (preference === 'system') {
        setTheme(mediaQuery.matches ? 'dark' : 'light');
      }
    };

    updateTheme();

    mediaQuery.addEventListener?.('change', updateTheme);

    return () => {
      mediaQuery.removeEventListener?.('change', updateTheme);
    };
  }, [preference]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const changeTheme = (newTheme) => {
    if (!['light', 'dark', 'system'].includes(newTheme)) {
      return;
    }

    setPreference(newTheme);
    window.localStorage.setItem('devflow-theme', newTheme);

    setTheme(
      newTheme === 'system' ? getSystemTheme() : newTheme
    );
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        preference,
        setTheme: changeTheme
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error(
      'useTheme must be used inside ThemeProvider'
    );
  }

  return context;
}
