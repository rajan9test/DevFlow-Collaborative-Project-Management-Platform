import { useCallback, useEffect, useState } from 'react';
import { isEditableTarget, matchesSequence, matchesShortcut, shortcutRegistry } from './shortcuts.js';

const STORAGE_KEY = 'devflow.keyboard-shortcuts.enabled';

function readEnabledPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function useKeyboardShortcuts(navigate) {
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabledState] = useState(readEnabledPreference);

  const setShortcutsEnabled = useCallback((enabled) => {
    setShortcutsEnabledState(enabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // Keep the preference for this session when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    let pendingG = false;
    let resetTimer;
    const resetPending = () => {
      pendingG = false;
      window.clearTimeout(resetTimer);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && isHelpOpen) {
        event.preventDefault();
        setIsHelpOpen(false);
        return;
      }
      if (!shortcutsEnabled || isEditableTarget(event.target)) {
        resetPending();
        return;
      }

      const helpShortcut = shortcutRegistry.find(({ id }) => id === 'open-help');
      if (matchesShortcut(event, helpShortcut)) {
        event.preventDefault();
        setIsHelpOpen(true);
        resetPending();
        return;
      }

      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) {
        resetPending();
        return;
      }
      const homeShortcut = shortcutRegistry.find(({ id }) => id === 'go-home');
      if (pendingG && matchesSequence(event, homeShortcut.sequence, 'g')) {
        event.preventDefault();
        resetPending();
        navigate('/');
      } else {
        resetPending();
        if (event.key.toLowerCase() === 'g' && !event.shiftKey) {
          pendingG = true;
          resetTimer = window.setTimeout(resetPending, 900);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      resetPending();
    };
  }, [isHelpOpen, navigate, shortcutsEnabled]);

  return { isHelpOpen, setIsHelpOpen, shortcutsEnabled, setShortcutsEnabled };
}
