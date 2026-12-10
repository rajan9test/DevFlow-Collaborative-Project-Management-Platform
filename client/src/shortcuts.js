export const shortcutRegistry = [
  {
    id: 'open-help',
    name: 'Open keyboard shortcuts',
    description: 'Show this searchable shortcut guide.',
    keys: ['?'],
    key: '?',
    action: 'help',
  },
  {
    id: 'go-home',
    name: 'Go to home',
    description: 'Return to the DevFlow home page.',
    keys: ['G', 'H'],
    sequence: ['g', 'h'],
    action: 'home',
  },
];

export function isEditableTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest(
    'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]',
  ));
}

export function matchesShortcut(event, shortcut) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return false;
  if (shortcut.sequence) return false;
  return event.key === shortcut.key;
}

export function matchesSequence(event, sequence, pendingKey) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.shiftKey) return false;
  return pendingKey === sequence[0] && event.key === sequence[1];
}

export function findShortcut(query, shortcuts = shortcutRegistry) {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return shortcuts;
  return shortcuts.filter((shortcut) =>
    [shortcut.name, shortcut.description, ...(shortcut.sequence || []), ...shortcut.keys]
      .join(' ').toLocaleLowerCase().includes(normalized),
  );
}
