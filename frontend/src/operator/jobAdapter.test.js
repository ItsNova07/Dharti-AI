import { test } from 'vitest';
import assert from 'node:assert/strict';
import { toOperatorCard } from './jobAdapter.js';
import { indiaDay } from './jobs.js';

test('uses the calendar day in India', () => {
  assert.equal(indiaDay('2026-12-20T19:00:00Z'), '2026-12-21');
});

test('maps a scheduled job without inventing field measurements', () => {
  const card = toOperatorCard({
    job_id: 'B1', operator_id: 'OP1', farmer_id: 'F1', machine_id: 'T1',
    village: 'Rampur', service: 'SEED_DRILL', booked_acres: 5,
    worked_acres: null, status: 'SCHEDULED', starts_at: '2027-01-07T09:00:00+05:30'
  });
  assert.equal(card.id, 'B1');
  assert.equal(card.reported_area, 5);
  assert.equal(card.reported_start, '09:00');
  assert.equal(card.reported_end, null);
  assert.equal(card.booking_status, 'SCHEDULED');
});
