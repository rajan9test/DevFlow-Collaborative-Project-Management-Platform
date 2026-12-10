import { useEffect, useMemo, useRef, useState } from 'react';
import { findShortcut } from './shortcuts.js';

export function ShortcutHelp({ isOpen, onClose, shortcutsEnabled, onShortcutsEnabledChange }) {
  const [query, setQuery] = useState('');
  const dialogRef = useRef(null);
  const searchRef = useRef(null);
  const previousFocus = useRef(null);
  const results = useMemo(() => findShortcut(query), [query]);

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocus.current = document.activeElement;
    searchRef.current?.focus();
    const handleTab = (event) => {
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])')]
        .filter((element) => !element.disabled);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab);
    return () => {
      document.removeEventListener('keydown', handleTab);
      previousFocus.current?.focus?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="shortcut-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className="shortcut-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
        ref={dialogRef}
      >
        <header className="shortcut-dialog-header">
          <div>
            <p className="eyebrow">DEVFLOW HELP</p>
            <h2 id="shortcut-title">Keyboard shortcuts</h2>
          </div>
          <button className="shortcut-close" type="button" aria-label="Close keyboard shortcuts" onClick={onClose}>×</button>
        </header>
        <label className="shortcut-search-label" htmlFor="shortcut-search">Search shortcuts</label>
        <input
          ref={searchRef}
          id="shortcut-search"
          className="shortcut-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Try “home” or a key"
        />
        <div className="shortcut-results" aria-live="polite">
          {results.length ? results.map((shortcut) => (
            <article className="shortcut-row" key={shortcut.id}>
              <div>
                <h3>{shortcut.name}</h3>
                <p>{shortcut.description}</p>
              </div>
              <span className="shortcut-keys" aria-label={`Shortcut: ${shortcut.keys.join(' then ')}`}>
                {shortcut.keys.map((key, index) => (
                  <span className="shortcut-key-part" key={shortcut.id + '-' + index}>
                    {index > 0 && <span aria-hidden="true">then</span>}
                    <kbd>{key}</kbd>
                  </span>
                ))}
              </span>
            </article>
          )) : <p className="shortcut-empty">No shortcuts match “{query}”. Try another search.</p>}
        </div>
        <label className="shortcut-toggle">
          <input
            type="checkbox"
            checked={shortcutsEnabled}
            onChange={(event) => onShortcutsEnabledChange(event.target.checked)}
          />
          <span>Enable keyboard shortcuts</span>
        </label>
        <p className="shortcut-hint">Press <kbd>Esc</kbd> to close. Shortcuts pause while you type in a field.</p>
      </section>
    </div>
  );
}
