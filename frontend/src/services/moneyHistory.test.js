import { describe, expect, it } from 'vitest'
import { historyBuckets, moneyHistory, seasonOf } from './moneyHistory.js'

// Sunday 20 December 2026, 00:30 in India (still the 19th in UTC).
const NOW = new Date('2026-12-19T19:00:00Z')

describe('money history', () => {
  it('uses Indian days, Monday weeks and season months', () => {
    expect(historyBuckets('day', NOW).map((b) => b.from)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'])
    expect(historyBuckets('week', NOW).map((b) => b.from)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'])
    expect(historyBuckets('season', NOW).map((b) => b.from)).toEqual(['2026-11-01', '2026-12-01'])
  })

  it('carries the rabi season over the new year', () => {
    expect(seasonOf('2027-02-10')).toEqual({ name: 'rabi', first: '2026-11-01' })
    expect(seasonOf('2027-04-01').name).toBe('zaid')
    expect(seasonOf('2026-10-31').name).toBe('kharif')
    expect(historyBuckets('season', new Date('2027-01-15T06:00:00Z'))).toHaveLength(3)
  })

  it('puts bills, payments and finished work in their own days', () => {
    const invoices = [{ issued_at: '2026-12-18T10:00:00+05:30', total_paise: 10000,
      payments: [{ received_at: '2026-12-19T18:45:00Z', amount_paise: 4000 }] },
    { issued_at: '2026-11-02T10:00:00+05:30', total_paise: 7000, payments: [] }]
    const jobs = [{ status: 'COMPLETED', finished_at: '2026-12-18T09:00:00+05:30', worked_acres: 2.5, booked_acres: 3 },
      { status: 'AWAITING_CONFIRMATION', finished_at: '2026-12-18T09:00:00+05:30', booked_acres: 9 }]
    const days = moneyHistory('day', invoices, jobs, NOW)
    expect(days.totals).toEqual({ billed_paise: 10000, collected_paise: 4000, acres_worked: 2.5 })
    expect(days.series.at(-1).collected_paise).toBe(4000)
    expect(days.series.find((b) => b.from === '2026-12-18').billed_paise).toBe(10000)
    expect(moneyHistory('season', invoices, jobs, NOW).totals.billed_paise).toBe(17000)
  })
})
