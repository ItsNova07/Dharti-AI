import { test } from 'vitest';
import assert from 'node:assert/strict';
import { demoOperators, demoAssignments } from './demoData.js';

test('sample assignments reference existing operator profiles', () => {
  const ids = new Set(demoOperators.map(operator => operator.id));
  assert.equal(ids.size, demoOperators.length);
  for (const job of demoAssignments) assert.ok(ids.has(job.operator_id));
  assert.equal(new Set(demoAssignments.map(job => job.id)).size, demoAssignments.length);
});
