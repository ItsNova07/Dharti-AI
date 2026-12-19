import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createQueue } from './offlineQueue.js';

function memoryStorage() {
  const events = new Map();
  return {
    put: async event => events.set(event.client_event_id, event),
    list: async () => [...events.values()],
    remove: async id => events.delete(id)
  };
}
test('keeps failed submissions for retry with the same event ID', async () => {
  const storage = memoryStorage();
  const queue = createQueue(storage);
  await queue.enqueue({ client_event_id: 'event-001', booking_id: 'B1' });
  await assert.rejects(queue.flush(async () => { throw new Error('offline'); }));
  assert.equal((await storage.list())[0].client_event_id, 'event-001');
  const sent = [];
  assert.equal((await queue.flush(async event => sent.push(event))).sent, 1);
  assert.equal(sent[0].client_event_id, 'event-001');
  assert.deepEqual(await storage.list(), []);
});
test('requires an event ID', async () => {
  await assert.rejects(createQueue(memoryStorage()).enqueue({ booking_id: 'B1' }));
});
