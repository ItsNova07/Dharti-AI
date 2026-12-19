import { clockMinutes } from './fieldWork.js';

export function validateFinding(finding) {
  const errors = [];
  const start = clockMinutes(finding.start), end = clockMinutes(finding.end);
  if (start === null || end === null) errors.push('Enter machine times in HH:MM (24-hour time).');
  const stuck = Number(finding.stuckMinutes);
  const validStuck = finding.stuckMinutes !== '' && Number.isInteger(stuck) && stuck >= 0;
  if (!validStuck) errors.push('Enter stuck time as a non-negative whole number of minutes.');
  if (start !== null && end !== null) {
    const elapsed = end - start + (finding.nextDay ? 1440 : 0);
    if (elapsed <= 0 || elapsed > 1440) errors.push('Check the end time and next-day option.');
    else if (validStuck && stuck > elapsed) errors.push('Stuck duration exceeds the work period.');
  }
  if (!['VERIFIED', 'NEEDS_REVIEW'].includes(finding.outcome)) errors.push('Choose an outcome.');
  if (finding.outcome === 'NEEDS_REVIEW' && !finding.notes.trim()) errors.push('Describe the discrepancy for staff.');
  return errors;
}
