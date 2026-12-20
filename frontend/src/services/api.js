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
let sessionVersion = 0
let authRefreshHandler = null
/** Call after Supabase sign-in; pass null on sign-out. */
export function setAuthToken(token, refreshed = false) {
  if (!refreshed) sessionVersion++
  authToken = token
}
/** Register the Supabase refresh flow without coupling the API client to auth storage. */
export function setAuthRefreshHandler(handler) {
  authRefreshHandler = handler
}

/**
 * Every failed request throws ApiError.
 * - status: HTTP status (0 = server unreachable)
 * - message: one sentence staff can read
 * - fieldErrors: { area_acres: "…" } from FastAPI 422 validation errors
 * - detail: the raw body, for anything screen-specific (e.g. 409 conflict info)
 */
export class ApiError extends Error {
  constructor({ status, message, fieldErrors = {}, detail = null, code = null }) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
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
  // FastAPI validation errors and older endpoints may use `detail`; the
  // application error handler uses { error: { code, message, fields } }.
  const detail = body?.error ?? body?.detail ?? body
  const fieldErrors = {}
  let message = DEFAULT_MESSAGES[status] ?? DEFAULT_MESSAGES[500]
  let code = null

  if (Array.isArray(detail)) {
    for (const item of detail) {
      const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null
      if (field && !fieldErrors[field]) fieldErrors[field] = item.msg
    }
  } else if (typeof detail === 'string') {
    message = detail
  } else if (detail && typeof detail === 'object') {
    if (detail.message) message = detail.message
    if (detail.code) code = detail.code
    if (Array.isArray(detail.fields)) {
      for (const field of detail.fields) {
        if (typeof field === 'string' && field) fieldErrors[field] = message
      }
    }
  }
  return new ApiError({ status, message, fieldErrors, detail, code })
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
    const send = async () => fetch(`${API_BASE_URL}${fullPath}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
        ...(authToken && (USE_BACKEND_DEMO ? { 'X-Demo-Role': authToken } : { Authorization: 'Bearer ' + authToken })),
      },
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    })
    try {
      const originalToken = authToken
      const version = sessionVersion
      response = await send()
      if (response.status === 401 && originalToken && version === sessionVersion && authRefreshHandler) {
        const refreshedToken = originalToken === authToken ? await authRefreshHandler() : authToken
        if (refreshedToken && version === sessionVersion) response = await send()
      }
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

const cleanBooking = (body = {}) => USE_MOCKS ? body : Object.fromEntries(
  ['farmer_id', 'field_id', 'village', 'service', 'area_acres', 'requested_start']
    .filter((key) => Object.hasOwn(body, key))
    .map((key) => [key, body[key]]),
)

const asUiFarmer = (farmer) => ({
  ...farmer,
  farmer_id: farmer.farmer_id ?? farmer.id,
  phone_last4: farmer.phone_last4 ?? farmer.phone?.slice(-4),
  fields: (farmer.fields ?? []).map((field) => ({ ...field, field_id: field.field_id ?? field.id })),
})

const asUiInvoice = (invoice, booking, farmer) => {
  const gross = invoice.gross_paise ?? invoice.total_paise
  return {
    ...invoice,
    invoice_id: invoice.invoice_id ?? invoice.id,
    job_id: invoice.job_id ?? invoice.booking_id,
    farmer_id: invoice.farmer_id ?? booking?.farmer_id,
    farmer_name: invoice.farmer_name ?? farmer?.name ?? invoice.farmer_id,
    service: invoice.service ?? booking?.service,
    village: invoice.village ?? booking?.village ?? farmer?.village ?? '—',
    paid_paise: invoice.paid_paise ?? 0,
    status: invoice.status ?? invoice.payment_status,
    lines: invoice.lines ?? [{ description: `${invoice.quantity} ${invoice.unit} × ₹${(invoice.rate_paise / 100).toFixed(2)}`, amount_paise: gross }],
    payments: (invoice.payments ?? []).map((payment) => ({
      ...payment,
      payment_id: payment.payment_id ?? payment.id,
      mode: payment.mode ?? payment.method,
      at: payment.at ?? payment.received_at,
    })),
  }
}

const asUiJob = (job, farmer, operator, machine, attachment) => ({
  ...job,
  job_id: job.job_id ?? job.booking_id,
  farmer_name: job.farmer_name ?? farmer?.name ?? job.farmer_id,
  area_acres: job.worked_acres ?? job.booked_acres ?? job.area_acres,
  scheduled_start: job.scheduled_start ?? job.starts_at,
  scheduled_end: job.scheduled_end ?? job.ends_at,
  operator_name: job.operator_name ?? operator?.name ?? job.operator_id,
  machine_ids: job.machine_ids ?? [job.machine_id, job.attachment_id].filter(Boolean),
  machine_names: job.machine_names ?? [machine?.name ?? job.machine_id, ...(job.attachment_id ? [attachment?.name ?? job.attachment_id] : [])],
  stuck_approved: job.stuck_approved ?? null,
  photos: job.photos ?? 0,
  last_sync_at: job.last_sync_at ?? job.finished_at ?? null,
  pending_events: job.pending_events ?? 0,
  timeline: job.timeline ?? [{ status: job.status, at: job.finished_at ?? job.scheduled_at ?? job.starts_at }],
})

async function realJobs(opts) {
  const [jobs, farmers, operators, machines, attachments] = await Promise.all([
    request('GET', '/jobs', opts), request('GET', '/farmers'), request('GET', '/operators'),
    request('GET', '/machines'), request('GET', '/attachments'),
  ])
  const farmerById = new Map(farmers.map((f) => [f.id, f]))
  const operatorById = new Map(operators.map((o) => [o.id, o]))
  const machineById = new Map(machines.map((m) => [m.id, m]))
  const attachmentById = new Map(attachments.map((a) => [a.id, a]))
  return jobs.map((job) => asUiJob(job, farmerById.get(job.farmer_id), operatorById.get(job.operator_id), machineById.get(job.machine_id), attachmentById.get(job.attachment_id)))
}

async function realInvoices(opts) {
  const [invoices, bookings, farmers] = await Promise.all([
    request('GET', '/invoices', opts), request('GET', '/bookings'), request('GET', '/farmers'),
  ])
  const bookingById = new Map(bookings.map((b) => [b.id, b]))
  const farmerById = new Map(farmers.map((f) => [f.id, f]))
  return invoices.map((invoice) => {
    const booking = bookingById.get(invoice.booking_id)
    return asUiInvoice(invoice, booking, farmerById.get(invoice.farmer_id))
  })
}

function dashboardCounts(report) {
  const statuses = report.bookings_by_status
  return {
    drafts_to_review: statuses.PENDING_VERIFICATION ?? 0,
    queued: statuses.QUEUED ?? 0,
    awaiting_confirmation: statuses.AWAITING_CONFIRMATION ?? 0,
    in_field: statuses.IN_PROGRESS ?? 0,
    scheduled_today: report.scheduled_today ?? 0,
  }
}

async function realDashboard(period, opts) {
  const [report, machines, dues] = await Promise.all([
    request('GET', '/reports/dashboard', { ...opts, query: { period } }),
    request('GET', '/machines', opts), request('GET', '/khata', opts),
  ])
  const villageMap = new Map()
  for (const due of dues) {
    const current = villageMap.get(due.village) ?? { village: due.village, outstanding_paise: 0, farmers: [] }
    current.outstanding_paise += due.outstanding_paise
    current.farmers.push({ name: due.name, outstanding_paise: due.outstanding_paise })
    villageMap.set(due.village, current)
  }
  return {
    totals: {
      billed_paise: report.billed_paise,
      collected_paise: report.collected_paise,
      outstanding_paise: report.outstanding_paise,
      acres_worked: report.acres_completed,
    },
    // The API currently returns period totals, not a historical time series.
    // Show the real aggregate as one period rather than fabricating daily values.
    series: [{ label: `${report.first_day} – ${report.last_day}`, billed_paise: report.billed_paise, collected_paise: report.collected_paise }],
    village_dues: [...villageMap.values()].sort((a, b) => b.outstanding_paise - a.outstanding_paise),
    machines: machines.map((m) => ({ machine_id: m.id, name: m.name, type: m.type, status: m.status, note: m.home_village })),
    counts: dashboardCounts(report),
  }
}

export const api = {
  createAccount: (body) => request('POST', '/accounts', { body }),
  translateTranscript: (text) => request('POST', '/ai/translate-transcript', { body: { text } }),
  extractBooking: (text, audio) => {
    if (!audio) return request('POST', '/ai/text-booking', { body: { text } })
    const body = new FormData()
    body.append('audio', audio)
    return request('POST', '/ai/voice-booking', { body })
  },
  health: () => request('GET', '/health'),

  // Booking inbox is backed by persisted PENDING_VERIFICATION bookings.
  listDrafts: async (opts) => {
    if (USE_MOCKS) return request('GET', '/bookings/drafts', opts)
    const [bookings, farmers] = await Promise.all([request('GET', '/bookings', { ...opts, query: { status: 'PENDING_VERIFICATION' } }), request('GET', '/farmers')])
    const byId = new Map(farmers.map((f) => [f.id, f]))
    return bookings.map((booking) => ({ ...booking, draft_ref: booking.id, source: booking.source ?? 'WALK_IN', received_at: booking.created_at, farmer_name: byId.get(booking.farmer_id)?.name ?? null }))
  },
  listBookings: async (status, opts) => {
    const rows = await request('GET', '/bookings', { ...opts, query: { status } })
    if (USE_MOCKS) return rows
    const farmers = await request('GET', '/farmers')
    const byId = new Map(farmers.map((farmer) => [farmer.id, farmer]))
    return rows.map((booking, index) => ({ ...booking, farmer_name: byId.get(booking.farmer_id)?.name ?? booking.farmer_id, queue_position: booking.queue_position ?? (booking.status === 'QUEUED' ? index + 1 : null) }))
  },
  createBooking: (draft) => request('POST', '/bookings', { body: { ...cleanBooking(draft), source: draft.source, missing_fields: draft.missing_fields } }),
  updateBooking: (id, changes) => request('PATCH', `/bookings/${id}`, { body: cleanBooking(changes) }),
  verifyBooking: (id, corrections) =>
    request('POST', `/bookings/${id}/verify`, { body: cleanBooking(corrections) }),
  discardBookingDraft: (id) => request('POST', `/bookings/${encodeURIComponent(id)}/cancel`, {
    body: { reason: 'Draft deleted from booking requests', draft_only: true },
  }),
  changePriority: (id, change) => request('POST', `/bookings/${id}/priority`, { body: change }),

  createFarmer: (body) => request('POST', '/farmers', { body }).then((farmer) => ({
    ...farmer, farmer_id: farmer.id, phone_last4: farmer.phone.slice(-4), fields: [],
  })),
  createField: (id, body) => request('POST', '/farmers/' + encodeURIComponent(id) + '/fields', { body })
    .then((field) => ({ ...field, field_id: field.id })),
  listQueue: (status, opts) => api.listBookings(status, opts),
  listFarmers: async (opts) => {
    const rows = await request('GET', '/farmers', opts)
    return rows.map(asUiFarmer)
  },

  generateSchedule: (bookingId, day, mode) => request('POST', '/scheduling/generate', { body: USE_MOCKS ? { booking_id: bookingId } : { day, mode } }),
  listOperators: (opts) => request('GET', '/operators', opts),
  listAttachments: (opts) => request('GET', '/attachments', opts),
  listMachines: (opts) => request('GET', '/machines', opts),
  recoverSchedule: (day, mode) => request('POST', '/scheduling/recover', { body: { day, mode } }),
  setBookingFieldLocation: (id, body) => request('PATCH', '/bookings/' + encodeURIComponent(id) + '/field-location', { body }),
  confirmSchedule: (proposal) => USE_MOCKS
    ? request('POST', '/schedules/confirm', { body: { proposal_id: proposal.proposal_id, booking_id: proposal.booking_id, approved_by: proposal.approved_by } })
    : request('POST', '/schedules/confirm', { body: {
    booking_id: proposal.booking_id, machine_id: proposal.machine_id, attachment_id: proposal.attachment_id,
    operator_id: proposal.operator_id, starts_at: proposal.starts_at ?? proposal.start,
    ends_at: proposal.ends_at ?? proposal.end, travel_minutes: proposal.travel_minutes,
    ...(proposal.priority_reason && { priority_reason: proposal.priority_reason }),
  } }),

  listJobs: (opts) => USE_MOCKS ? request('GET', '/jobs', opts) : realJobs(opts),
  myJobs: (opts) => request('GET', '/jobs/mine', opts),
  waitingJobs: (opts) => request('GET', '/jobs/waiting', opts),
  voiceBooking: (file) => { const body = new FormData(); body.append('audio', file); return request('POST', '/ai/voice-booking', { body }) },
  returnToService: id => request('POST', `/machines/${id}/return-to-service`),
  callback: body => request('POST', '/callbacks', { body }),
  listCallbacks: (opts) => request('GET', '/callbacks', opts),
  finishCallback: (id) => request('POST', `/callbacks/${id}/done`),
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
  issueInvoice: (id, body) => request('POST', `/jobs/${id}/invoice`, { body }),
  listInvoices: (opts) => USE_MOCKS ? request('GET', '/invoices', opts) : realInvoices(opts),
  recordPayment: async (payment, previous) => {
    if (USE_MOCKS) return request('POST', '/payments', { body: payment })
    const result = await request('POST', '/payments', { body: { invoice_id: payment.invoice_id, amount_paise: payment.amount_paise, method: payment.method ?? payment.mode, client_event_id: payment.client_event_id } })
    return asUiInvoice(result.invoice, previous, { name: previous?.farmer_name })
  },
  counts: async () => {
    const report = await request('GET', '/reports/dashboard', { query: { period: 'day' } })
    return USE_MOCKS ? report.counts : dashboardCounts(report)
  },
  dashboard: (period = 'day', opts) => USE_MOCKS ? request('GET', '/reports/dashboard', { ...opts, query: { period } }) : realDashboard(period, opts),
  listDues: (opts) => request('GET', '/khata', opts),
  farmerKhata: (id, opts) => request('GET', '/khata/' + encodeURIComponent(id), opts),
  /** Overview figures and chart. The backend reports one total, so history is built from the records. */
  moneyReport: async (period, opts) => {
    if (USE_MOCKS) return api.dashboard(period, opts)
    const [report, invoices, jobs] = await Promise.all([
      api.dashboard('day', opts), request('GET', '/invoices', opts), request('GET', '/jobs', opts),
    ])
    const history = moneyHistory(period, invoices, jobs)
    return { ...report, series: history.series, totals: { ...report.totals, ...history.totals } }
  },
}
