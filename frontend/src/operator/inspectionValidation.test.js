import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateFinding } from './inspectionValidation.js';

const valid = { start: '09:00', end: '13:00', nextDay: false,
  stuckMinutes: '90', outcome: 'VERIFIED', notes: '' };
test('accepts findings with direct stuck duration', () => assert.deepEqual(validateFinding(valid), []));
test('validates time, duration and discrepancy notes', () => {
  assert.ok(validateFinding({ ...valid, end: '08:00' }).length);
  assert.ok(validateFinding({ ...valid, stuckMinutes: '-1' }).length);
  assert.ok(validateFinding({ ...valid, stuckMinutes: '241' }).length);
  assert.ok(validateFinding({ ...valid, outcome: 'NEEDS_REVIEW' }).length);
});
