import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('sends the shared payment method and reads the invoice envelope', async () => {
  vi.stubEnv('VITE_USE_MOCKS', 'false')
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    payment: { id: 'P1' },
    invoice: { id: 'I1', booking_id: 'B1', gross_paise: 20000, payment_status: 'PARTIAL',
      payments: [{ id: 'P1', method: 'UPI', received_at: '2027-01-07T09:00:00+05:30' }] },
  })))
  vi.stubGlobal('fetch', fetch)
  const { api } = await import('./api.js')
  const invoice = await api.recordPayment({ invoice_id: 'I1', amount_paise: 10000, mode: 'UPI', client_event_id: 'E1' })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    invoice_id: 'I1', amount_paise: 10000, method: 'UPI', client_event_id: 'E1',
  })
  expect(invoice).toMatchObject({ invoice_id: 'I1', status: 'PARTIAL', payments: [{ payment_id: 'P1', mode: 'UPI' }] })
})

it('uses the shared recovery endpoint with the selected day and mode', async () => {
  vi.stubEnv('VITE_USE_MOCKS', 'false')
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ proposals: [], deferred: [] })))
  vi.stubGlobal('fetch', fetch)
  const { api } = await import('./api.js')
  await api.recoverSchedule('2027-01-07', 'demo')
  expect(fetch.mock.calls[0][0]).toMatch(/\/scheduling\/recover$/)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ day: '2027-01-07', mode: 'demo' })
})
