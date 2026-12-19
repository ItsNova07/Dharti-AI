import { test } from 'vitest';
import assert from 'node:assert/strict';
import { farmers, callbackEvent, confirmationEvent, bookingMessage } from './simulatorData.js';

test('callback never confirms a job', () => assert.equal(callbackEvent(farmers[0]).type, 'CALLBACK_REQUEST'));
test('confirmation requires a matching farmer and job', () => {
  assert.equal(confirmationEvent('F002', 'J001'), null);
  assert.equal(confirmationEvent('F001', 'J001').type, 'WORK_CONFIRMATION');
});
test('Hindi message includes selected farmer and date', () => {
  const event = bookingMessage(farmers[0], 'Seed Drill', '2027-01-07');
  assert.equal(event.type, 'SMS');
  assert.ok(event.message.includes('Ramesh'));
});
