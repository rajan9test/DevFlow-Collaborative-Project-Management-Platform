export const WIDGETS = Object.freeze([
  Object.freeze({
    id: 'projectProgress',
    title: 'Project Progress',
    description: 'A future summary of projects and task status counts.'
  }),
  Object.freeze({
    id: 'assignedTasks',
    title: 'My Assigned Tasks',
    description: 'A future list of tasks assigned to you.'
  })
]);

export const DEFAULT_WIDGET_IDS = Object.freeze([
  'projectProgress',
  'assignedTasks'
]);

const knownWidgetIds = new Set(WIDGETS.map(({ id }) => id));

export function validateWidgetIds(value) {
  if (!Array.isArray(value)) {
    return { valid: false, widgetIds: [], errors: ['The dashboard layout must be a list.'] };
  }

  const errors = [];
  const seen = new Set();

  for (let index = 0; index < value.length; index += 1) {
    const id = value[index];
    if (!Object.hasOwn(value, index) || typeof id !== 'string' || !knownWidgetIds.has(id)) {
      errors.push(`Widget at position ${index + 1} is not supported.`);
      continue;
    }
    if (seen.has(id)) errors.push(`${id} appears more than once.`);
    seen.add(id);
  }

  return {
    valid: errors.length === 0,
    widgetIds: errors.length === 0 ? [...value] : [],
    errors
  };
}

function requireValidLayout(widgetIds) {
  const result = validateWidgetIds(widgetIds);
  if (!result.valid) throw new TypeError(result.errors.join(' '));
  return result.widgetIds;
}

function requireKnownWidgetId(widgetId) {
  if (!knownWidgetIds.has(widgetId)) {
    throw new TypeError(`Unsupported widget: ${String(widgetId)}.`);
  }
}

export function addWidget(widgetIds, widgetId) {
  const current = requireValidLayout(widgetIds);
  requireKnownWidgetId(widgetId);
  if (current.includes(widgetId)) throw new TypeError(`${widgetId} is already on the dashboard.`);
  return [...current, widgetId];
}

export function removeWidget(widgetIds, widgetId) {
  const current = requireValidLayout(widgetIds);
  requireKnownWidgetId(widgetId);
  return current.filter((id) => id !== widgetId);
}

export function moveWidget(widgetIds, widgetId, direction) {
  const current = requireValidLayout(widgetIds);
  requireKnownWidgetId(widgetId);
  if (direction !== 'up' && direction !== 'down') {
    throw new TypeError('Widget direction must be "up" or "down".');
  }

  const index = current.indexOf(widgetId);
  if (index === -1) return current;
  const nextIndex = index + (direction === 'up' ? -1 : 1);
  if (nextIndex < 0 || nextIndex >= current.length) return current;

  const reordered = [...current];
  [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
  return reordered;
}

export function getDefaultWidgetIds() {
  return [...DEFAULT_WIDGET_IDS];
}
