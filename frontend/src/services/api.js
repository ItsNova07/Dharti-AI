// The one place the browser talks to FastAPI.
// Every screen (admin, operator, simulator) should call these functions rather
// than fetch() directly, so the base URL, auth header and error shape stay consistent.
//
// With VITE_USE_MOCKS=true, requests are answered by src/services/mock/handlers.js
// instead of the network. Both paths go through the same response/error handling.

import { mockFetch } from './mock/handlers.js'

const env = import.meta.env ?? {}
export const API_BASE_URL = (env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/$/, '')
export const USE_MOCKS = env.VITE_USE_MOCKS === 'true'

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
  const detail = body?.detail ?? body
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
          ...(body !== undefined && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
          ...(authToken && { Authorization: `Bearer ${authToken}` }),
        },
        body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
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

export const api = {
  health: () => request('GET', '/health'),

  // Bookings — Member 2
  listDrafts: (opts) => request('GET', '/bookings/drafts', opts), // assumed
  listBookings: (status, opts) => request('GET', '/bookings', { ...opts, query: { status } }), // assumed
  createBooking: (draft) => request('POST', '/bookings', { body: draft }),
  updateBooking: (id, changes) => request('PATCH', `/bookings/${id}`, { body: changes }), // assumed
  verifyBooking: (id, corrections) => request('POST', `/bookings/${id}/verify`, { body: corrections }),
  // Admin-only. Returns the whole queue in its new order. Assumed; the backend logs actor, reason and time.
  changePriority: (id, change) => request('POST', `/bookings/${id}/priority`, { body: change }),

  // Reference data — Member 2
  listFarmers: (opts) => request('GET', '/farmers', opts), // assumed

  // Scheduling — Member 3 proposes, Member 2 commits
  generateSchedule: (bookingId) => request('POST', '/scheduling/generate', { body: { booking_id: bookingId } }),
  confirmSchedule: (proposal) => request('POST', '/schedules/confirm', { body: proposal }),

  // Field jobs — Member 4
  listJobs: (opts) => request('GET', '/jobs', opts), // Office view
  myJobs: (opts) => request('GET', '/jobs/today', opts),

  voiceBooking: file => { const body = new FormData(); body.append('audio', file); return request('POST', '/member3/voice', { body }) },
  returnToService: id => request('POST', `/machines/${id}/return-to-service`),
  callback: body => request('POST', '/callbacks', { body }),
  sms: opts => request('GET', '/sms', opts),
  vision: (kind, file) => { const body = new FormData(); body.append('photo', file); return request('POST', `/field-vision/${kind}`, { body }) },
  fuelAnalysis: body => request('POST', '/fuel-analysis', { body }),
  recover: body => request('POST', '/scheduling/recover', { body }),
  confirmSchedule: body => request('POST', '/schedules/confirm', { body }),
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

  // Billing — Member 2
  listInvoices: (opts) => request('GET', '/invoices', opts), // assumed
  recordPayment: (payment) => request('POST', '/payments', { body: payment }),

  // Reports — Member 2
  dashboard: (period = 'day', opts) => request('GET', '/reports/dashboard', { ...opts, query: { period } }),
}
