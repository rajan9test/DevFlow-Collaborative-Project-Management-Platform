import test from 'node:test';
import assert from 'node:assert/strict';
import { findShortcut, isEditableTarget, matchesSequence, matchesShortcut, shortcutRegistry } from './shortcuts.js';

const event = (key, overrides = {}) => ({
  key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  repeat: false,
  shiftKey: false,
  ...overrides,
});

test('global shortcuts ignore editable fields and content editors', () => {
  const target = (matched) => ({ closest: () => matched });
  assert.equal(isEditableTarget(target({ tagName: 'INPUT' })), true);
  assert.equal(isEditableTarget(target({ tagName: 'DIV', isContentEditable: true })), true);
  assert.equal(isEditableTarget(target(null)), false);
  assert.equal(isEditableTarget(null), false);
});

test('the help binding accepts ? while rejecting browser and OS modifier combinations', () => {
  const help = shortcutRegistry.find(({ id }) => id === 'open-help');
  assert.equal(matchesShortcut(event('?'), help), true);
  assert.equal(matchesShortcut(event('?', { shiftKey: true }), help), true);
  assert.equal(matchesShortcut(event('?', { ctrlKey: true }), help), false);
  assert.equal(matchesShortcut(event('?', { metaKey: true }), help), false);
  assert.equal(matchesShortcut(event('?', { altKey: true }), help), false);
  assert.equal(matchesShortcut(event('?', { repeat: true }), help), false);
});

test('the home chord matches g then h without modifiers', () => {
  const home = shortcutRegistry.find(({ id }) => id === 'go-home');
  assert.equal(matchesSequence(event('h'), home.sequence, 'g'), true);
  assert.equal(matchesSequence(event('H'), home.sequence, 'g'), false);
  assert.equal(matchesSequence(event('h', { ctrlKey: true }), home.sequence, 'g'), false);
  assert.equal(matchesSequence(event('h', { shiftKey: true }), home.sequence, 'g'), false);
  assert.equal(matchesSequence(event('h'), home.sequence, 'x'), false);
});

test('shortcut help search matches names, descriptions, and key names', () => {
  assert.deepEqual(findShortcut('home').map(({ id }) => id), ['go-home']);
  assert.deepEqual(findShortcut('G H').map(({ id }) => id), ['go-home']);
  assert.deepEqual(findShortcut('no match'), []);
  assert.equal(findShortcut(' ').length, shortcutRegistry.length);
});
