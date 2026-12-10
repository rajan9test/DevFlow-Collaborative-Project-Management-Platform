import { useTheme } from '../CONTEXT/ThemeContext';

export default function ThemeToggle() {
  const { preference, setTheme } = useTheme();

  return (
    <div className="theme-control">
      <label htmlFor="theme-select">Appearance</label>

      <select
        id="theme-select"
        value={preference}
        onChange={(event) => setTheme(event.target.value)}
        aria-label="Choose appearance"
      >
        <option value="light">☀️ Light</option>
        <option value="dark">🌙 Dark</option>
        <option value="system">💻 System</option>
      </select>
    </div>
  );
}
