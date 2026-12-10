import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addWidget,
  DEFAULT_WIDGET_IDS,
  getDefaultWidgetIds,
  moveWidget,
  removeWidget,
  validateWidgetIds
} from './dashboardLayout.js';
import { loadLayout, resetLayout, saveLayout } from './dashboardLayoutStore.js';

test('defaults contain the supported widgets in the intended order', () => {
  assert.deepEqual(getDefaultWidgetIds(), ['projectProgress', 'assignedTasks']);
  assert.deepEqual(validateWidgetIds(DEFAULT_WIDGET_IDS), {
    valid: true,
    widgetIds: ['projectProgress', 'assignedTasks'],
    errors: []
  });
});

test('an empty layout is valid', () => {
  assert.deepEqual(validateWidgetIds([]), { valid: true, widgetIds: [], errors: [] });
});

test('validation rejects malformed, unsupported, and duplicate widget identifiers', () => {
  assert.equal(validateWidgetIds({ widgetIds: [] }).valid, false);
  assert.equal(validateWidgetIds(new Array(1)).valid, false);
  assert.equal(validateWidgetIds(['projectProgress', 42]).valid, false);
  assert.equal(validateWidgetIds(['unknownWidget']).valid, false);
  assert.equal(validateWidgetIds(['assignedTasks', 'assignedTasks']).valid, false);
});

test('add and remove return new layouts without mutating their input', () => {
  const original = ['projectProgress'];
  assert.deepEqual(addWidget(original, 'assignedTasks'), ['projectProgress', 'assignedTasks']);
  assert.deepEqual(original, ['projectProgress']);
  assert.deepEqual(removeWidget(['projectProgress', 'assignedTasks'], 'projectProgress'), ['assignedTasks']);
  assert.deepEqual(removeWidget(['projectProgress'], 'assignedTasks'), ['projectProgress']);
});

test('add rejects duplicate and unknown widgets', () => {
  assert.throws(() => addWidget(['assignedTasks'], 'assignedTasks'), /already on the dashboard/);
  assert.throws(() => addWidget([], 'unknownWidget'), /Unsupported widget/);
});

test('move changes order and leaves boundary positions unchanged', () => {
  assert.deepEqual(moveWidget(['projectProgress', 'assignedTasks'], 'assignedTasks', 'up'), [
    'assignedTasks', 'projectProgress'
  ]);
  assert.deepEqual(moveWidget(['projectProgress', 'assignedTasks'], 'projectProgress', 'up'), [
    'projectProgress', 'assignedTasks'
  ]);
  assert.deepEqual(moveWidget(['projectProgress', 'assignedTasks'], 'assignedTasks', 'down'), [
    'projectProgress', 'assignedTasks'
  ]);
  assert.throws(() => moveWidget([], 'projectProgress', 'left'), /direction/);
});

test('in-memory store loads defaults, saves validated copies, and resets', async () => {
  await resetLayout();
  assert.deepEqual(await loadLayout(), ['projectProgress', 'assignedTasks']);

  const saved = await saveLayout(['assignedTasks']);
  saved.push('projectProgress');
  assert.deepEqual(await loadLayout(), ['assignedTasks']);

  await assert.rejects(saveLayout(['notSupported']), /not supported/);
  assert.deepEqual(await loadLayout(), ['assignedTasks']);
  assert.deepEqual(await resetLayout(), ['projectProgress', 'assignedTasks']);
  assert.deepEqual(await loadLayout(), ['projectProgress', 'assignedTasks']);
});
