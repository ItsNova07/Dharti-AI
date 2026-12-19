import { describe, expect, it } from 'vitest'
import { reportPayload } from './reportPayload.js'

describe('report payload', () => {
  it('uses the scheduled IST day and handles overnight work', () => {
    const payload = reportPayload({ scheduled_start: '2027-01-07T04:00:00Z' }, {
      start: '23:00', end: '01:00', nextDay: true, stuckMinutes: '15',
      outcome: 'VERIFIED', notes: '', photo: ''
    }, 'event-0001')
    expect(payload.starts_at).toBe('2027-01-07T23:00:00+05:30')
    expect(payload.ends_at).toBe('2027-01-08T01:00:00+05:30')
    expect(payload.stuck_minutes).toBe(15)
    expect(payload).not.toHaveProperty('meter_start')
  })
})
