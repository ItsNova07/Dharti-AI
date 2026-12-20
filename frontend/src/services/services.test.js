import { beforeEach, describe, expect, it } from 'vitest'
import { formatRupees, rupeesToPaise, formatMinutes, toLocalInputValue, fromLocalInputValue } from './format.js'
import { toApiError } from './api.js'
import { mockFetch, resetMockStore, setMockLatency } from './mock/handlers.js'

describe('format', () => {
  it('shows paise as rupees with Indian grouping', () => {
    expect(formatRupees(310000)).toBe('₹3,100')
    expect(formatRupees(12345678)).toBe('₹1,23,456.78')
    expect(formatRupees(null)).toBe('—')
  })

  it('parses typed rupee amounts into integer paise', () => {
    expect(rupeesToPaise('1,000')).toBe(100000)
    expect(rupeesToPaise('₹ 2100.5')).toBe(210050)
    expect(rupeesToPaise('12.345')).toBeNull()
    expect(rupeesToPaise('abc')).toBeNull()
  })

  it('formats durations in minutes', () => {
    expect(formatMinutes(210)).toBe('3 h 30 min')
    expect(formatMinutes(30)).toBe('30 min')
    expect(formatMinutes(240)).toBe('4 h')
  })

  it('round-trips IST wall-clock time for datetime inputs', () => {
    const iso = '2027-01-07T09:00:00+05:30'
    expect(toLocalInputValue(iso)).toBe('2027-01-07T09:00')
    expect(fromLocalInputValue('2027-01-07T09:00')).toBe(iso)
  })
})

describe('toApiError', () => {
  it('maps FastAPI 422 details to fields', () => {
    const err = toApiError(422, { detail: [{ loc: ['body', 'area_acres'], msg: 'Too big' }] })
    expect(err.isValidation).toBe(true)
    expect(err.fieldErrors).toEqual({ area_acres: 'Too big' })
  })

  it('keeps 409 conflict details', () => {
    const err = toApiError(409, { detail: { message: 'Slot taken', conflict: { resource_id: 'T-01' } } })
    expect(err.isConflict).toBe(true)
    expect(err.message).toBe('Slot taken')
    expect(err.detail.conflict.resource_id).toBe('T-01')
  })

  it('reads the backend application error envelope', () => {
    const err = toApiError(422, {
      error: {
        code: 'INVALID_REQUEST',
        message: 'area_acres: Input should be greater than 0',
        fields: ['area_acres'],
      },
    })
    expect(err.code).toBe('INVALID_REQUEST')
    expect(err.message).toBe('area_acres: Input should be greater than 0')
    expect(err.fieldErrors).toEqual({
      area_acres: 'area_acres: Input should be greater than 0',
    })
  })
})

describe('mock backend follows the demo rules', () => {
  const call = (method, path, body) => mockFetch(method, path, body)

  beforeEach(() => {
    setMockLatency(0)
    resetMockStore(new Date('2026-12-19T07:30:00Z'))
  })

  it('saves Ramesh’s draft, verifies it and queues it', async () => {
    const { body: drafts } = await call('GET', '/bookings/drafts')
    const ramesh = drafts.find((d) => d.draft_ref === 'DR-501')
    const saved = await call('POST', '/bookings', ramesh)
    expect(saved.status).toBe(201)
    expect(saved.body.status).toBe('PENDING_VERIFICATION')

    const verified = await call('POST', `/bookings/${saved.body.id}/verify`, { verified_by: 'test' })
    expect(verified.status).toBe(200)
    expect(verified.body.status).toBe('QUEUED')
    expect(verified.body.id).toBe(saved.body.id)
  })

  it('refuses to verify a draft with missing details', async () => {
    const { body: drafts } = await call('GET', '/bookings/drafts')
    const sunita = drafts.find((d) => d.draft_ref === 'DR-502')
    const saved = await call('POST', '/bookings', sunita)
    const res = await call('POST', `/bookings/${saved.body.id}/verify`, {})
    expect(res.status).toBe(422)
    expect(res.body.detail[0].loc).toContain('area_acres')
  })

  it('returns 409 when a second proposal for the same tractor is approved', async () => {
    const { body: drafts } = await call('GET', '/bookings/drafts')
    const saved = await call('POST', '/bookings', drafts.find((d) => d.draft_ref === 'DR-501'))
    await call('POST', `/bookings/${saved.body.id}/verify`, {})

    const kamla = await call('POST', '/scheduling/generate', { booking_id: 'B-1038' })
    const ramesh = await call('POST', '/scheduling/generate', { booking_id: saved.body.id })
    expect(kamla.body.machine_id).toBe(ramesh.body.machine_id)

    expect((await call('POST', '/schedules/confirm', kamla.body)).status).toBe(200)
    const clash = await call('POST', '/schedules/confirm', ramesh.body)
    expect(clash.status).toBe(409)

    const retry = await call('POST', '/scheduling/generate', { booking_id: saved.body.id })
    expect(new Date(retry.body.start) > new Date(ramesh.body.start)).toBe(true)
    expect((await call('POST', '/schedules/confirm', retry.body)).status).toBe(200)
  })

  it('records a payment only once when retried with the same client_event_id', async () => {
    const payment = { invoice_id: 'INV-3301', amount_paise: 100000, mode: 'CASH', client_event_id: 'evt-1' }
    const first = await call('POST', '/payments', payment)
    const second = await call('POST', '/payments', payment)
    expect(first.body.paid_paise).toBe(600000)
    expect(second.body.paid_paise).toBe(600000)
    expect(second.body.payments).toHaveLength(2)
  })

  it('rejects a payment larger than the balance', async () => {
    const res = await call('POST', '/payments', { invoice_id: 'INV-3301', amount_paise: 999999999 })
    expect(res.status).toBe(422)
  })
})

describe('voice and missed-call intake in mock mode', () => {
  const call = (method, path, body) => mockFetch(method, path, body)
  beforeEach(() => {
    setMockLatency(0)
    resetMockStore(new Date('2026-12-19T07:30:00Z'))
  })

  it('normalizes a voice booking and makes it available in the office inbox after save', async () => {
    const voice = await call('POST', '/ai/voice-booking', {})
    expect(voice.status).toBe(200)
    expect(voice.body.draft.farmer_id).toBeTruthy()
    const saved = await call('POST', '/bookings', { ...voice.body.draft, draft_ref: 'VOICE-TEST', source: 'VOICE_NOTE' })
    expect(saved.status).toBe(201)
    const inbox = await call('GET', '/bookings/drafts')
    expect(inbox.body.some((draft) => draft.id === saved.body.id)).toBe(true)
  })

  it('keeps missed-call callbacks in the open office queue until handled', async () => {
    const created = await call('POST', '/callbacks', { phone: '+919876543210', client_event_id: 'callback-test-1' })
    expect(created.status).toBe(201)
    expect((await call('GET', '/callbacks')).body).toHaveLength(1)
    await call('POST', `/callbacks/${created.body.id}/done`)
    expect((await call('GET', '/callbacks')).body).toHaveLength(0)
  })
})

describe('queue priority changes', () => {
  const call = (method, path, body) => mockFetch(method, path, body)
  beforeEach(() => {
    setMockLatency(0)
    resetMockStore(new Date('2026-12-19T07:30:00Z'))
  })

  it('needs a reason', async () => {
    const res = await call('POST', '/bookings/B-1038/priority', { queue_position: 1, reason: '' })
    expect(res.status).toBe(422)
    expect(res.body.detail.map((d) => d.loc.at(-1))).toContain('reason')
  })

  it('moves the booking, renumbers the queue and records who did it', async () => {
    const res = await call('POST', '/bookings/B-1038/priority', { queue_position: 1, reason: 'Rain expected on the 8th', changed_by: 'Prakash Verma' })
    expect(res.status).toBe(200)
    expect(res.body.map((b) => [b.id, b.queue_position])).toEqual([['B-1038', 1], ['B-1041', 2]])
    expect(res.body[0].priority_change).toMatchObject({ from_position: 2, to_position: 1, changed_by: 'Prakash Verma' })
  })
})

describe('roles', async () => {
  const { can, normalizeRole } = await import('./auth.js')
  it('normalizes legacy and current backend roles', () => {
    expect(['manager', 'owner', 'admin', 'staff', 'operator', 'unknown'].map(normalizeRole)).toEqual(['admin', 'admin', 'admin', 'staff', 'operator', null])
  })
  it('lets only admins approve slots and reorder the queue', () => {
    expect(can({ role: 'staff' }, 'approve_slot')).toBe(false)
    expect(can({ role: 'admin' }, 'approve_slot')).toBe(true)
    expect(can({ role: 'admin' }, 'change_priority')).toBe(true)
    expect(can({ role: 'staff' }, 'verify_booking')).toBe(true)
    expect(can({ role: 'operator' }, 'use_office')).toBe(false)
    expect(can(null, 'verify_booking')).toBe(false)
  })
})
