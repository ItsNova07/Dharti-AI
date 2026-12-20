// The one place the browser talks to FastAPI.
// Every screen (admin, operator, simulator) should call these functions rather
// than fetch() directly, so the base URL, auth header and error shape stay consistent.
//
// With VITE_USE_MOCKS=true, requests are answered by src/services/mock/handlers.js
// instead of the network. Both paths go through the same response/error handling.

import { mockFetch } from './mock/handlers.js'
import { moneyHistory } from './moneyHistory.js'

const env = import.meta.env ?? {}
export const API_BASE_URL = (env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/$/, '')
export const USE_MOCKS = env.VITE_USE_MOCKS === 'true'

export const USE_BACKEND_DEMO = !USE_MOCKS && env.DEV && env.VITE_BACKEND_DEMO_AUTH === 'true'
  && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/api$/.test(API_BASE_URL)

let authToken = null
/** Call after Supabase sign-in; pass null on sign-out. */
export function setAuthToken(token) {
  authToken = token
}

/**
 * Every failed request throws ApiError.
 * - status: HTTP status (0 = server unreachable)
 * - message: one sentence staff can read
 * - fieldErrors: { area_acres: "…" } from FastAPI 422 validation errors
 * - detail: the raw body, for anything screen-specific (e.g. 409 conflict info)
 */
export class ApiError extends Error {
  constructor({ status, message, fieldErrors = {}, detail = null }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.detail = detail
  }
  get isConflict() {
    return this.status === 409
  }
  get isValidation() {
    return this.status === 422 || this.status === 400
  }
}

const DEFAULT_MESSAGES = {
  0: `Can't reach the server. Check that the backend is running at ${API_BASE_URL}.`,
  401: 'Your session has ended. Sign in again to continue.',
  403: "Your account doesn't have permission for this action.",
  404: "That record doesn't exist any more. Refresh to see the latest list.",
  409: 'Someone else changed this first. Refresh and try again.',
  422: 'Some details need fixing before this can be saved.',
  500: 'The server hit an error. Try again, and tell Member 2 if it keeps happening.',
}

/** Turn a FastAPI error body into ApiError. Handles both `detail: "text"` and `detail: [{loc, msg}]`. */
export function toApiError(status, body) {
  const detail = body?.error ?? body?.detail ?? body
  const fieldErrors = {}
  let message = DEFAULT_MESSAGES[status] ?? DEFAULT_MESSAGES[500]

  if (Array.isArray(detail)) {
    for (const item of detail) {
      const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null
      if (field && !fieldErrors[field]) fieldErrors[field] = item.msg
    }
  } else if (typeof detail === 'string') {
    message = detail
  } else if (detail && typeof detail === 'object' && detail.message) {
    message = detail.message
    for (const field of detail.fields ?? []) fieldErrors[field] = message
  }
  return new ApiError({ status, message, fieldErrors, detail })
}

function buildPath(path, query) {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value != null && value !== '') params.set(key, value)
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

async function request(method, path, { body, query, signal } = {}) {
  const multipart = body instanceof FormData
  const fullPath = buildPath(path, query)
  let status
  let data

  if (USE_MOCKS) {
    ;({ status, body: data } = await mockFetch(method, fullPath, body, { signal }))
  } else {
    let response
    try {
      response = await fetch(`${API_BASE_URL}${fullPath}`, {
        method,
        signal,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined && !multipart && { 'Content-Type': 'application/json' }),
          ...(authToken && (USE_BACKEND_DEMO
            ? { 'X-Demo-Role': authToken }
            : { Authorization: 'Bearer ' + authToken })),
        },
        body: multipart ? body : JSON.stringify(body),
      })
    } catch (err) {
      if (err.name === 'AbortError') throw err
      throw new ApiError({ status: 0, message: DEFAULT_MESSAGES[0] })
    }
    status = response.status
    const text = await response.text()
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
  }

  if (status >= 200 && status < 300) return data
  throw toApiError(status, data)
}

/** Unique id for retry-safe writes (payments, syncs). Same id twice = same event. */
export function newClientEventId() {
  return globalThis.crypto?.randomUUID?.() ?? `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

// ---------------------------------------------------------------------------
// Endpoints. Paths are relative to API_BASE_URL (which already ends in /api).
// Ones marked "assumed" are not in the README table yet — confirm in docs/api-contract.md.
// ---------------------------------------------------------------------------

const bookingDetails = (body) => Object.fromEntries(
  ['farmer_id', 'field_id', 'village', 'service', 'area_acres', 'requested_start'].map((key) => [key, body[key]]),
)
const draftView = (draft) => ({ ...draft, draft_ref: draft.id, received_at: draft.created_at })

function invoiceView(invoice, farmer, job) {
  return {
    ...invoice,
    invoice_id: invoice.id,
    job_id: invoice.booking_id,
    farmer_name: farmer?.name ?? invoice.farmer_id,
    village: farmer?.village ?? job?.village,
    service: job?.service,
    status: invoice.payment_status,
    lines: [{ description: 'Service charge', amount_paise: invoice.gross_paise }],
    payments: invoice.payments.map((payment) => ({
      ...payment, payment_id: payment.id, mode: payment.method, at: payment.received_at,
    })),
  }
}

export const api = {
  createAccount: (body) => request('POST', '/accounts', { body }),
  callbacks: (opts) => request('GET', '/callbacks', opts),
  finishCallback: (id) => request('POST', '/callbacks/' + id + '/done'),
  translateTranscript: (text) => request('POST', '/ai/translate-transcript', { body: { text } }),
  extractBooking: (text, audio) => {
    if (!audio) return request('POST', '/ai/text-booking', { body: { text } })
    const body = new FormData()
    body.append('audio', audio)
    return request('POST', '/ai/voice-booking', { body })
  },
  health: () => request('GET', '/health'),

  // Bookings — Member 2
  listDrafts: (opts) => USE_MOCKS ? request('GET', '/bookings/drafts', opts) : api.listBookings('PENDING_VERIFICATION', opts).then((rows) => rows.map(draftView)), // assumed
  listBookings: (status, opts) => request('GET', '/bookings', { ...opts, query: { status } }).then((rows) => USE_MOCKS ? rows : rows.map((row, i) => ({ ...row, queue_position: i + 1 }))), // assumed
  /** Bookings waiting in the schedule, with the farmer's name added. */
  listQueue: async (status, opts) => {
    const rows = await api.listBookings(status, opts)
    if (USE_MOCKS || !rows.length) return rows
    const farmers = await api.listFarmers(opts)
    return rows.map((row) => ({ ...row, farmer_name: farmers.find((farmer) => farmer.farmer_id === row.farmer_id)?.name }))
  },
  createBooking: (draft) => request('POST', '/bookings', { body: USE_MOCKS ? draft : { ...bookingDetails(draft), missing_fields: draft.missing_fields ?? [] } }),
  updateBooking: (id, changes) => request('PATCH', `/bookings/${id}`, { body: USE_MOCKS ? changes : bookingDetails(changes) }), // assumed
  verifyBooking: (id, corrections) => request('POST', `/bookings/${id}/verify`, { body: USE_MOCKS ? corrections : bookingDetails(corrections) }),
  // Admin-only. Returns the whole queue in its new order. Assumed; the backend logs actor, reason and time.
  changePriority: (id, change) => request('POST', `/bookings/${id}/priority`, { body: change }),

  // Reference data — Member 2
  createFarmer: (body) => request('POST', '/farmers', { body }).then((farmer) => ({
    ...farmer, farmer_id: farmer.id, phone_last4: farmer.phone.slice(-4), fields: [],
  })),
  createField: (id, body) => request('POST', '/farmers/' + encodeURIComponent(id) + '/fields', { body })
    .then((field) => ({ ...field, field_id: field.id })),
  listFarmers: (opts) => request('GET', '/farmers', opts).then((rows) => USE_MOCKS ? rows : rows.map((f) => ({ ...f, farmer_id: f.id, phone_last4: f.phone?.slice(-4), fields: f.fields.map((field) => ({ ...field, field_id: field.id })) }))), // assumed

  // Scheduling — Member 3 proposes, Member 2 commits
  generateSchedule: (bookingId, day, mode) => request('POST', '/scheduling/generate', { body: USE_MOCKS ? { booking_id: bookingId } : { day, mode } }),
  listOperators: (opts) => request('GET', '/operators', opts),
  listAttachments: (opts) => request('GET', '/attachments', opts),
  listMachines: (opts) => request('GET', '/machines', opts),
  recoverSchedule: (day, mode) => request('POST', '/scheduling/recover', { body: { day, mode } }),
  setBookingFieldLocation: (id, body) => request('PATCH', '/bookings/' + encodeURIComponent(id) + '/field-location', { body }),
  confirmSchedule: (proposal) => request('POST', '/schedules/confirm', { body: proposal }),

  // Field jobs — Member 4
  listJobs: async (opts) => {
    const jobs = await request('GET', '/jobs', opts)
    if (USE_MOCKS || !jobs.length) return jobs
    const [farmers, machines, attachments, operators] = await Promise.all([
      api.listFarmers(opts), api.listMachines(opts), api.listAttachments(opts), api.listOperators(opts),
    ])
    const resources = new Map([...machines, ...attachments].map((item) => [item.id, item.name]))
    return jobs.map((job) => {
      const machineIds = [job.machine_id, job.attachment_id].filter(Boolean)
      return {
        ...job, booking_id: job.job_id, area_acres: job.worked_acres ?? job.booked_acres,
        farmer_name: farmers.find((farmer) => farmer.farmer_id === job.farmer_id)?.name ?? job.farmer_id,
        operator_name: operators.find((operator) => operator.id === job.operator_id)?.name ?? job.operator_id,
        scheduled_start: job.starts_at, scheduled_end: job.ends_at,
        machine_ids: machineIds, machine_names: machineIds.map((id) => resources.get(id) ?? id),
        stuck_approved: job.excluded_minutes == null ? null : job.excluded_minutes > 0,
        timeline: [
          { status: 'SCHEDULED', at: job.scheduled_at },
          ...(job.finished_at ? [{ status: job.status, at: job.finished_at }] : []),
        ],
      }
    })
  },
  myJobs: (opts) => request('GET', '/jobs/today', opts),

  voiceBooking: file => { const body = new FormData(); body.append('audio', file); return request('POST', '/member3/voice', { body }) },
  returnToService: id => request('POST', `/machines/${id}/return-to-service`),
  callback: body => request('POST', '/callbacks', { body }),
  sms: opts => request('GET', '/sms', opts),
  vision: (kind, file) => { const body = new FormData(); body.append('photo', file); return request('POST', `/field-vision/${kind}`, { body }) },
  fuelAnalysis: body => request('POST', '/fuel-analysis', { body }),
  recover: body => request('POST', '/scheduling/recover', { body }),
  farmerConfirm: body => request('POST', '/farmer-confirmations', { body }),
  startJob: id => request('POST', `/jobs/${id}/start`),
  submitReport: (id, body) => request('POST', `/jobs/${id}/report`, { body }),
  fieldReports: (opts) => request('GET', '/field-reports', opts),
  reviewReport: (id, body) => request('POST', `/jobs/${id}/review-report`, { body }),
  addTool: body => request('POST', '/tools', { body }),
  enterMeasurements: (id, body) => request('POST', `/jobs/${id}/measurements`, { body }),
  confirmWork: (id) => request('POST', `/jobs/${id}/confirm-work`),
  addFuel: body => request('POST', '/diesel', { body }),
  reportBreakdown: body => request('POST', '/breakdowns', { body }),
  scheduleService: body => request('POST', '/maintenance', { body }),
  maintenance: opts => request('GET', '/maintenance', opts),
  fuelHistory: opts => request('GET', '/diesel', opts),
  tools: opts => request('GET', '/tools', opts),
  rentals: opts => request('GET', '/tool-rentals', opts),
  checkoutTool: body => request('POST', '/tool-rentals', { body }),
  returnTool: (id, body) => request('POST', `/tool-rentals/${id}/return`, { body }),

  // Billing — Member 2
  listDues: (opts) => request('GET', '/khata', opts),
  farmerKhata: (id, opts) => request('GET', '/khata/' + encodeURIComponent(id), opts),
  issueInvoice: (id, body) => request('POST', '/jobs/' + encodeURIComponent(id) + '/invoice', { body }),
  listInvoices: async (opts) => {
    const invoices = await request('GET', '/invoices', opts)
    if (USE_MOCKS || !invoices.length) return invoices
    const [farmers, jobs] = await Promise.all([api.listFarmers(opts), request('GET', '/jobs', opts)])
    return invoices.map((invoice) => invoiceView(invoice,
      farmers.find((farmer) => farmer.farmer_id === invoice.farmer_id),
      jobs.find((job) => job.job_id === invoice.booking_id)))
  },
  recordPayment: async ({ mode, ...payment }) => {
    const result = await request('POST', '/payments', { body: {
      ...payment, ...(USE_MOCKS ? { mode } : { method: mode }),
    } })
    return USE_MOCKS ? result : invoiceView(result.invoice)
  },

  // Reports — Member 2
  /** Overview figures and chart. The backend reports one total, so history is built from the records. */
  moneyReport: async (period, opts) => {
    if (USE_MOCKS) return api.dashboard(period, opts)
    const [report, invoices, jobs] = await Promise.all([
      api.dashboard('day', opts), request('GET', '/invoices', opts), request('GET', '/jobs', opts),
    ])
    const history = moneyHistory(period, invoices, jobs)
    return { ...report, series: history.series, totals: { ...report.totals, ...history.totals } }
  },
  dashboard: (period = 'day', opts) => (async () => {
    const report = await request('GET', '/reports/dashboard', { ...opts, query: { period } })
    if (USE_MOCKS) return report
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
    const [machines, reservations] = await Promise.all([
      api.listMachines(opts),
      request('GET', '/schedules', { ...opts, query: { day } }),
    ])
    const counts = report.bookings_by_status
    return {
      counts: { drafts_to_review: counts.PENDING_VERIFICATION ?? 0, queued: counts.QUEUED ?? 0, scheduled_today: reservations.filter((slot) => Date.parse(slot.starts_at) > Date.now()).length, in_field: counts.IN_PROGRESS ?? 0, awaiting_confirmation: counts.AWAITING_CONFIRMATION ?? 0 },
      totals: { ...report, acres_worked: report.acres_completed },
      village_dues: report.village_dues,
      machines: machines.map((m) => ({ ...m, machine_id: m.id, note: m.home_village })),
      series: [],
    }
  })(),
}
