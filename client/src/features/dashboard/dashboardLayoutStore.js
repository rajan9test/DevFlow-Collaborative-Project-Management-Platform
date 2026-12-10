import { DEFAULT_WIDGET_IDS, validateWidgetIds } from './dashboardLayout.js';

// Temporary development adapter. This state is lost on a full page refresh.
let currentLayout = [...DEFAULT_WIDGET_IDS];

function copyValidatedLayout(widgetIds) {
  const result = validateWidgetIds(widgetIds);
  if (!result.valid) throw new TypeError(result.errors.join(' '));
  return result.widgetIds;
}

export async function loadLayout() {
  return copyValidatedLayout(currentLayout);
}

export async function saveLayout(widgetIds) {
  currentLayout = copyValidatedLayout(widgetIds);
  return [...currentLayout];
}

export async function resetLayout() {
  currentLayout = [...DEFAULT_WIDGET_IDS];
  return [...currentLayout];
}
