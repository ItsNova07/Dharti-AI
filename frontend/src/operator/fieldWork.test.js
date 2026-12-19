import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateWork, workPayload, clockMinutes } from './fieldWork.js';

const sample = {
  start_meter: '812', end_meter: '816', area_acres: '5',
  start_time: '09:00', end_time: '13:00', next_day: false,
  stuck_hours: '0', stuck_minutes: '30'
};
test('accepts demo readings and keeps clock separate from meters', () => {
  assert.deepEqual(validateWork(sample), {});
  assert.equal(workPayload(sample, 'event-1', '').start_time, '09:00');
  assert.equal(workPayload({ ...sample, stuck_hours: '1' }, 'e', '').stuck_minutes, 90);
});
test('validates minutes, readings and elapsed time', () => {
  assert.ok(validateWork({ ...sample, stuck_minutes: '60' }).stuck_minutes);
  assert.ok(validateWork({ ...sample, end_meter: '811' }).end_meter);
  assert.ok(validateWork({ ...sample, area_acres: '0' }).area_acres);
  assert.ok(validateWork({ ...sample, stuck_hours: '5' }).stuck_minutes);
  assert.equal(clockMinutes('24:00'), null);
  assert.equal(clockMinutes('09:60'), null);
});
test('supports explicit overnight work', () => {
  const overnight = { ...sample, start_time: '23:00', end_time: '01:00' };
  assert.ok(validateWork(overnight).end_time);
  assert.deepEqual(validateWork({ ...overnight, next_day: true }), {});
});
