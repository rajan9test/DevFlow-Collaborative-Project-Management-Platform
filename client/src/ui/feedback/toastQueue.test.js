import { describe, expect, it } from 'vitest';
import { enqueueToast, removeToast, toastQueueLimits, visibleToasts } from './toastQueue.js';

describe('toast queue', () => {
  it('normalizes messages and suppresses duplicates', () => {
    const first = enqueueToast([], { id: 1, title: ' Saved ', message: ' Changes saved. ' });
    expect(enqueueToast(first, { id: 2, title: 'Saved', message: 'Changes saved.' })).toBe(first);
    expect(enqueueToast(first, { id: 3, message: '  ' })).toBe(first);
  });

  it('keeps at most three visible notifications and bounds the waiting queue', () => {
    let queue = [];
    for (let id = 1; id <= 30; id += 1) {
      queue = enqueueToast(queue, { id, message: `Notification ${id}` });
    }
    expect(queue).toHaveLength(toastQueueLimits.total);
    expect(visibleToasts(queue).map((item) => item.id)).toEqual([1, 2, 3]);
    queue = removeToast(queue, 2);
    expect(visibleToasts(queue).map((item) => item.id)).toEqual([1, 3, 14]);
  });

  it('normalizes unknown variants to success', () => {
    expect(enqueueToast([], { id: 1, variant: 'unexpected', message: 'Saved' })[0].variant).toBe('success');
  });
});
