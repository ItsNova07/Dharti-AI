import { test } from 'vitest';
import assert from 'node:assert/strict';
import { demoJobs, formatJobTime, serviceLabel } from './jobs.js';

test('demo assignment has the shared identifiers and scheduled time', () => {
  assert.equal(demoJobs[0].farmer_name, 'Ramesh');
  assert.equal(demoJobs[0].area_acres, 5);
  assert.ok(demoJobs[0].scheduled_start.endsWith('+05:30'));
});
test('service names and invalid timestamps are handled', () => {
  assert.equal(serviceLabel('TRACTOR_ROTAVATOR'), 'Tractor + Rotavator');
  assert.equal(serviceLabel('UNKNOWN'), 'UNKNOWN');
  assert.equal(formatJobTime('invalid'), 'Time unavailable');
  assert.match(formatJobTime('2027-01-07T09:00:00+05:30'), /9:00/);
});
