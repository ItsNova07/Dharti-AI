// In-browser stand-in for the FastAPI backend, used when VITE_USE_MOCKS=true.
// It follows the README rules so the admin flow can be demoed before the backend
// exists: 422 validation errors in FastAPI's shape, HTTP 409 on stale schedule
// proposals, and payments that are safe to retry via client_event_id.

import { createFixtures, DASHBOARD_SERIES, VILLAGE_TRAVEL_MINUTES } from './fixtures.js'
import { toLocalInputValue } from '../format.js'
import { SERVICES } from '../catalog.js'

const demoPhone = (farmer) => farmer.phone ?? '900000' + farmer.phone_last4
let store = createFixtures()
let latency = [280, 620]

export function resetMockStore(now) {
  store = createFixtures(now)
}
export function setMockLatency(min, max = min) {
  latency = [min, max]
}
export const getMockStore = () => store

const ok = (body, status = 200) => ({ status, body })
const fail = (status, detail) => ({ status, body: { detail } })
const fieldError = (field, msg) => ({ loc: ['body', field], msg, type: 'value_error' })
const clone = (value) => structuredClone(value)

const farmerById = (id) => store.farmers.find((f) => f.farmer_id === id)
const fieldById = (id) => store.farmers.flatMap((f) => f.fields.map((fl) => ({ ...fl, farmer_id: f.farmer_id }))).find((fl) => fl.field_id === id)
const operatorName = (id) => store.operators.find((o) => o.operator_id === id)?.name ?? id
const machineName = (id) => store.machines.find((m) => m.machine_id === id)?.name ?? id

const withFarmer = (record) => {
  const farmer = farmerById(record.farmer_id)
  return { ...record, farmer_name: farmer?.name ?? null }
}

// ---------------------------------------------------------------------------
// Validation — mirrors what Member 2's Pydantic schemas are expected to enforce.
// ---------------------------------------------------------------------------
function validateBooking(input, { requireComplete }) {
  const errors = []
  const farmer = farmerById(input.farmer_id)
  const field = fieldById(input.field_id)

  if (requireComplete && !input.farmer_id) errors.push(fieldError('farmer_id', 'Choose the farmer this booking is for.'))
  else if (input.farmer_id && !farmer) errors.push(fieldError('farmer_id', `No farmer with ID ${input.farmer_id}.`))

  if (requireComplete && !input.field_id) errors.push(fieldError('field_id', 'Choose which field the work is on.'))
  else if (field && farmer && field.farmer_id !== farmer.farmer_id)
    errors.push(fieldError('field_id', `${field.field_id} belongs to a different farmer.`))

  if (input.service && !SERVICES[input.service]) errors.push(fieldError('service', 'Unknown service.'))
  if (requireComplete && !input.service) errors.push(fieldError('service', 'Choose a service.'))

  const area = input.area_acres
  if (requireComplete && (area == null || area === '')) errors.push(fieldError('area_acres', 'Enter the area in acres.'))
  else if (area != null && area !== '') {
    if (!(Number(area) > 0)) errors.push(fieldError('area_acres', 'Area must be more than 0 acres.'))
    else if (field && Number(area) > field.area_acres)
      errors.push(fieldError('area_acres', `${field.name} is only ${field.area_acres} acres on record.`))
  }

  if (requireComplete && !input.requested_start) errors.push(fieldError('requested_start', 'Set the day and time the farmer wants.'))
  else if (input.requested_start && new Date(input.requested_start) < new Date())
    errors.push(fieldError('requested_start', 'This time has already passed.'))

  return errors
}

const BOOKING_FIELDS = ['farmer_id', 'field_id', 'village', 'service', 'area_acres', 'requested_start', 'notes']
const pick = (obj) => Object.fromEntries(BOOKING_FIELDS.filter((k) => k in obj).map((k) => [k, obj[k]]))

// ---------------------------------------------------------------------------
// Scheduling — a small greedy stand-in for Member 3's CP-SAT model.
// ---------------------------------------------------------------------------
const ACRES_PER_HOUR = { TRACTOR_ONLY: 4 / 3, TRACTOR_ROTAVATOR: 1.25, SEED_DRILL: 1.5, HARVESTER: 1 }
const ATTACHMENT_FOR = { TRACTOR_ROTAVATOR: 'RV-01', SEED_DRILL: 'SD-01' }
const MIN = 60000

const overlaps = (a, b) => new Date(a.start) < new Date(b.end) && new Date(b.start) < new Date(a.end)
const busy = (resourceId, window) =>
  store.reservations.find((r) => r.resource_id === resourceId && overlaps(r, window))

function toIst(date) {
  const ist = new Date(date.getTime() + 330 * MIN)
  const p = (n) => String(n).padStart(2, '0')
  return `${ist.getUTCFullYear()}-${p(ist.getUTCMonth() + 1)}-${p(ist.getUTCDate())}T${p(ist.getUTCHours())}:${p(ist.getUTCMinutes())}:00+05:30`
}

function propose(booking) {
  if (booking.service === 'HARVESTER') {
    const hv = store.machines.find((m) => m.machine_id === 'HV-01')
    if (hv.status !== 'AVAILABLE') return { error: `The harvester is in maintenance (${hv.note}). No slot can be proposed yet.` }
  }
  const travel = VILLAGE_TRAVEL_MINUTES[booking.village] ?? 30
  const workMinutes = Math.ceil(((booking.area_acres / (ACRES_PER_HOUR[booking.service] ?? 1)) * 60) / 10) * 10
  const tractors = booking.service === 'HARVESTER' ? ['HV-01'] : ['T-01', 'T-02']
  const attachment = ATTACHMENT_FOR[booking.service] ?? null
  const operators = store.operators.map((o) => o.operator_id)

  let start = new Date(booking.requested_start)
  for (let step = 0; step < 120; step++, start = new Date(start.getTime() + 20 * MIN)) {
    const window = { start: new Date(start.getTime() - travel * MIN).toISOString(), end: new Date(start.getTime() + workMinutes * MIN).toISOString() }
    const istHour = new Date(start.getTime() + 330 * MIN).getUTCHours()
    if (istHour < 7 || istHour + workMinutes / 60 > 18) continue // within the day shift
    if (attachment && busy(attachment, window)) continue
    const machine = tractors.find((t) => !busy(t, window))
    const operator = operators.find((o) => !busy(o, window))
    if (!machine || !operator) continue

    const shifted = step > 0
    const reason = [
      shifted
        ? `The requested time clashes with earlier commitments, so this is the first free slot after it.`
        : `The requested time is free.`,
      `${machineName(machine)}${attachment ? ` with the ${machineName(attachment).toLowerCase()}` : ''} and ${operatorName(operator)} are available.`,
      `Travel from the yard to ${booking.village} is about ${travel} min, included before the start.`,
    ].join(' ')

    return {
      proposal: {
        proposal_id: `PR-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        booking_id: booking.id,
        machine_id: machine,
        machine_name: machineName(machine),
        attachment_id: attachment,
        attachment_name: attachment ? machineName(attachment) : null,
        operator_id: operator,
        operator_name: operatorName(operator),
        start: toIst(start),
        end: toIst(new Date(start.getTime() + workMinutes * MIN)),
        travel_minutes: travel,
        work_minutes: workMinutes,
        queue_position: booking.queue_position,
        moved_from_request: shifted,
        reason,
      },
    }
  }
  return { error: 'No machine, attachment and operator are free together in the next few days.' }
}

function smsFor(booking, proposal) {
  const farmer = farmerById(booking.farmer_id)
  const firstName = { F001: 'रमेश', F005: 'कमला', F009: 'श्याम लाल', F002: 'सुनीता', F003: 'मोहन लाल' }[farmer?.farmer_id] ?? ''
  const d = new Date(proposal.start)
  const date = new Intl.DateTimeFormat('hi-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' }).format(d)
  const ist = new Date(d.getTime() + 330 * MIN)
  const h = ist.getUTCHours()
  const part = h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम'
  const time = `${part} ${h % 12 || 12}:${String(ist.getUTCMinutes()).padStart(2, '0')}`
  return `${firstName} जी, आपकी बुकिंग ${booking.id} पक्की है। ${date}, ${time} बजे। ऑपरेटर: ${proposal.operator_name}। काम पूरा होने पर इसी नंबर पर मिस्ड कॉल दें।`
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
const routes = [
  ['GET', /^\/health$/, () => ok({ status: 'ok', mode: 'mock' })],

  ['GET', /^\/farmers$/, () => ok(store.farmers.map((farmer) => ({
    ...clone(farmer), id: farmer.farmer_id, phone: demoPhone(farmer),
  })))],
  ['GET', /^\/sms$/, () => ok(clone(store.messages ?? []))],
  ['POST', /^\/farmer-confirmations$/, (_, body) => {
    const job = store.jobs.find((row) => row.job_id === body.job_id && row.farmer_id === body.farmer_id)
    if (!job || job.status !== 'AWAITING_CONFIRMATION') return fail(409, 'No pending job matches.')
    job.status = 'COMPLETED'
    job.timeline.push({ status: job.status, at: new Date().toISOString() })
    return ok(clone(job))
  }],

  ['POST', /^\/ai\/voice-booking$/, () => {
    const farmer = store.farmers[0]
    const field = farmer?.fields?.[0]
    const draft = {
      farmer_id: farmer?.farmer_id ?? null, field_id: field?.field_id ?? null,
      village: farmer?.village ?? null, service: 'TRACTOR_ROTAVATOR',
      area_acres: field?.area_acres ?? null,
      requested_start: new Date(Date.now() + 86400000).toISOString(),
      missing_fields: [],
    }
    return ok({ draft, transcript: 'Mock Hindi voice booking for demonstration.', heard: { farmer: farmer?.name ?? null, service: 'TRACTOR_ROTAVATOR' } })
  }],

  ['POST', /^\/callbacks$/, (_, body = {}) => {
    store.callbacks ??= []
    const existing = store.callbacks.find((item) => item.client_event_id === body.client_event_id)
    if (existing) return ok(clone(existing), 200)
    const task = { id: `CB-${store.callbacks.length + 1}`, phone: body.phone, client_event_id: body.client_event_id, status: 'OPEN', farmer_ids: store.farmers.filter((farmer) => demoPhone(farmer) === body.phone).map((farmer) => farmer.farmer_id), created_at: new Date().toISOString() }
    store.callbacks.push(task)
    return ok(clone(task), 201)
  }],
  ['GET', /^\/callbacks$/, () => ok(clone((store.callbacks ?? []).filter((item) => item.status === 'OPEN')))],
  ['POST', /^\/callbacks\/([\w-]+)\/done$/, ([id]) => {
    const task = (store.callbacks ?? []).find((item) => item.id === id)
    if (!task) return fail(404, 'Callback not found.')
    task.status = 'DONE'
    return ok(clone(task))
  }],
  ['POST', /^\/farmers$/, (_, body) => {
    const id = 'F-DEMO-' + (store.farmers.length + 1)
    const farmer = { ...body, id, farmer_id: id, phone_last4: body.phone.slice(-4), fields: [] }
    store.farmers.push(farmer)
    return ok(clone(farmer), 201)
  }],
  ['POST', /^\/farmers\/([^/]+)\/fields$/, ([id], body) => {
    const farmer = farmerById(id)
    if (!farmer) return fail(404, 'Farmer not found.')
    const fieldId = id + '-FIELD-' + (farmer.fields.length + 1)
    const field = { ...body, id: fieldId, field_id: fieldId, farmer_id: id }
    farmer.fields.push(field)
    return ok(clone(field), 201)
  }],

  ['GET', /^\/bookings\/drafts$/, () =>
    ok(store.drafts.filter((d) => d.status === 'PENDING_VERIFICATION').map((d) => clone(withFarmer(d))))],

  ['GET', /^\/bookings$/, (_, __, query) => {
    const status = query.get('status')
    const list = store.bookings.filter((b) => !status || b.status === status)
    return ok(list.sort((a, b) => a.queue_position - b.queue_position).map((b) => clone(withFarmer(b))))
  }],

  ['POST', /^\/bookings$/, (_, body) => {
    const errors = validateBooking(body, { requireComplete: false })
    if (errors.length) return fail(422, errors)
    const id = `B-${store.nextBookingNo++}`
    const draft = store.drafts.find((d) => d.draft_ref === body.draft_ref)
    const booking = { ...pick(body), id, status: 'PENDING_VERIFICATION', created_at: new Date().toISOString() }
    if (draft) Object.assign(draft, pick(body), { id })
    else if (body.draft_ref) {
      store.drafts.push({ ...booking, draft_ref: body.draft_ref, source: body.source ?? 'WALK_IN', received_at: booking.created_at, missing_fields: body.missing_fields ?? [] })
    }
    store.bookings.push(booking)
    return ok(clone(withFarmer(booking)), 201)
  }],

  ['PATCH', /^\/bookings\/([\w-]+)$/, ([id], body) => {
    const booking = store.bookings.find((b) => b.id === id)
    if (!booking) return fail(404, `Booking ${id} not found.`)
    if (booking.status !== 'PENDING_VERIFICATION') return fail(409, `Booking ${id} is already ${booking.status} and can't be edited here.`)
    const errors = validateBooking({ ...booking, ...body }, { requireComplete: false })
    if (errors.length) return fail(422, errors)
    Object.assign(booking, pick(body))
    const draft = store.drafts.find((d) => d.id === id)
    if (draft) Object.assign(draft, pick(body))
    return ok(clone(withFarmer(booking)))
  }],

  ['POST', /^\/bookings\/([\w-]+)\/cancel$/, ([id]) => {
    const booking = store.bookings.find((item) => item.id === id)
    if (!booking) return fail(404, `Booking ${id} not found.`)
    if (booking.status !== 'PENDING_VERIFICATION') return fail(409, 'Only bookings awaiting verification can be deleted here.')
    booking.status = 'CANCELLED'
    store.drafts = store.drafts.filter((draft) => draft.id !== id)
    return ok(clone(withFarmer(booking)))
  }],

  ['POST', /^\/bookings\/([\w-]+)\/verify$/, ([id], body = {}) => {
    const booking = store.bookings.find((b) => b.id === id)
    if (!booking) return fail(404, `Booking ${id} not found.`)
    if (booking.status !== 'PENDING_VERIFICATION') return fail(409, `Booking ${id} was already verified.`)
    const merged = { ...booking, ...pick(body) }
    const errors = validateBooking(merged, { requireComplete: true })
    if (errors.length) return fail(422, errors)
    const position = store.bookings.filter((b) => b.status === 'QUEUED').length + 1
    Object.assign(booking, pick(body), {
      status: 'QUEUED',
      verified_at: new Date().toISOString(),
      verified_by: body.verified_by ?? 'Office',
      queue_position: position,
      priority_change: null,
    })
    const draft = store.drafts.find((d) => d.id === id)
    if (draft) draft.status = 'QUEUED'
    return ok(clone(withFarmer(booking)))
  }],

  ['POST', /^\/bookings\/([\w-]+)\/priority$/, ([id], body = {}) => {
    const queue = store.bookings.filter((b) => b.status === 'QUEUED').sort((a, b) => a.queue_position - b.queue_position)
    const booking = queue.find((b) => b.id === id)
    if (!booking) return fail(409, `Booking ${id} is no longer waiting in the queue.`)
    const errors = []
    const to = Number(body.queue_position)
    if (!Number.isInteger(to) || to < 1 || to > queue.length) errors.push(fieldError('queue_position', `Choose a position from 1 to ${queue.length}.`))
    else if (to === booking.queue_position) errors.push(fieldError('queue_position', 'The booking is already in that position.'))
    if (!body.reason || body.reason.trim().length < 5) errors.push(fieldError('reason', 'Write why this booking is moving, so others can see it later.'))
    if (errors.length) return fail(422, errors)

    const from = booking.queue_position
    const reordered = queue.filter((b) => b.id !== id)
    reordered.splice(to - 1, 0, booking)
    reordered.forEach((b, i) => (b.queue_position = i + 1))
    booking.priority_change = {
      from_position: from, to_position: to, reason: body.reason.trim(),
      changed_by: body.changed_by ?? 'Admin', changed_at: new Date().toISOString(),
    }
    return ok(reordered.map((b) => clone(withFarmer(b))))
  }],

  ['POST', /^\/scheduling\/generate$/, (_, body) => {
    const booking = store.bookings.find((b) => b.id === body?.booking_id)
    if (!booking) return fail(404, 'Booking not found.')
    if (booking.status !== 'QUEUED') return fail(409, `Booking ${booking.id} is ${booking.status}, not waiting in the queue.`)
    const result = propose(booking)
    if (result.error) return fail(422, result.error)
    store.proposals.push(result.proposal)
    return ok(clone(result.proposal))
  }],

  ['POST', /^\/schedules\/confirm$/, (_, body) => {
    const proposal = store.proposals.find((p) => p.proposal_id === body?.proposal_id)
    if (!proposal) return fail(404, 'This proposal has expired. Generate a new one.')
    const booking = store.bookings.find((b) => b.id === proposal.booking_id)
    if (booking.status !== 'QUEUED') return fail(409, `Booking ${booking.id} has already been scheduled.`)

    const travel = proposal.travel_minutes * MIN
    const window = { start: new Date(new Date(proposal.start).getTime() - travel).toISOString(), end: proposal.end }
    const resources = [proposal.machine_id, proposal.attachment_id, proposal.operator_id].filter(Boolean)
    for (const resource of resources) {
      const clash = busy(resource, window)
      if (clash) {
        const other = store.bookings.find((b) => b.id === clash.booking_id)
        const who = other ? ` for ${farmerById(other.farmer_id)?.name}` : ''
        const name = resource.startsWith('OP') ? operatorName(resource) : `${machineName(resource)} (${resource})`
        return fail(409, {
          message: `${name} was given to ${clash.booking_id}${who} after this proposal was made. Generate a new proposal to see what's free now.`,
          conflict: { resource_id: resource, booking_id: clash.booking_id, start: clash.start, end: clash.end },
        })
      }
    }

    for (const resource of resources) store.reservations.push({ resource_id: resource, booking_id: booking.id, start: window.start, end: window.end })
    booking.status = 'SCHEDULED'
    booking.queue_position = null
    store.bookings.filter((b) => b.status === 'QUEUED').sort((a, b) => a.queue_position - b.queue_position).forEach((b, i) => (b.queue_position = i + 1))

    const job = {
      job_id: `J-${store.nextJobNo++}`, booking_id: booking.id, farmer_id: booking.farmer_id, village: booking.village,
      service: booking.service, area_acres: booking.area_acres, operator_id: proposal.operator_id,
      machine_ids: [proposal.machine_id, proposal.attachment_id].filter(Boolean), status: 'SCHEDULED',
      scheduled_start: proposal.start, scheduled_end: proposal.end, started_at: null, meter_start: null, meter_end: null,
      stuck_minutes: 0, stuck_approved: null, photos: 0, last_sync_at: null, pending_events: 0,
      timeline: [{ status: 'SCHEDULED', at: new Date().toISOString() }],
    }
    store.jobs.unshift(job)
    const farmer = store.farmers.find((row) => row.farmer_id === booking.farmer_id)
    store.messages ??= []
    store.messages.push({ id: job.job_id, phone: demoPhone(farmer), body: smsFor(booking, proposal), created_at: new Date().toISOString() })
    return ok({
      schedule_id: `S-${proposal.proposal_id.slice(3)}`, booking_id: booking.id, job_id: job.job_id, status: 'SCHEDULED',
      approved_by: body.approved_by ?? 'Admin', sms_preview: smsFor(booking, proposal), sms_simulated: true,
    })
  }],

  ['GET', /^\/jobs$/, () =>
    ok(store.jobs.map((j) => clone({ ...withFarmer(j), operator_name: operatorName(j.operator_id), machine_names: j.machine_ids.map(machineName) })))],

  ['GET', /^\/invoices$/, () => ok(store.invoices.map((i) => clone(withFarmer(i))))],

  ['POST', /^\/payments$/, (_, body) => {
    if (body?.client_event_id && store.seenEvents[body.client_event_id]) {
      return ok(clone(withFarmer(store.seenEvents[body.client_event_id]))) // retry: same result, no second payment
    }
    const invoice = store.invoices.find((i) => i.invoice_id === body?.invoice_id)
    if (!invoice) return fail(404, 'Invoice not found.')
    const balance = invoice.total_paise - invoice.paid_paise
    const amount = body.amount_paise
    if (!Number.isInteger(amount) || amount <= 0) return fail(422, [fieldError('amount_paise', 'Enter an amount above ₹0.')])
    if (amount > balance) return fail(422, [fieldError('amount_paise', `That's more than the ₹${(balance / 100).toLocaleString('en-IN')} still due.`)])
    invoice.paid_paise += amount
    invoice.status = invoice.paid_paise >= invoice.total_paise ? 'PAID' : 'PARTIAL'
    invoice.payments.push({ payment_id: `P-${store.nextPaymentNo++}`, amount_paise: amount, mode: body.mode ?? 'CASH', at: new Date().toISOString() })
    if (body.client_event_id) store.seenEvents[body.client_event_id] = clone(invoice)
    return ok(clone(withFarmer(invoice)))
  }],

  ['GET', /^\/reports\/dashboard$/, (_, __, query) => {
    const period = query.get('period') ?? 'day'
    const series = DASHBOARD_SERIES[period] ?? DASHBOARD_SERIES.day
    const outstanding = store.invoices.reduce((sum, i) => sum + (i.total_paise - i.paid_paise), 0)
    const villages = {}
    for (const inv of store.invoices) {
      const due = inv.total_paise - inv.paid_paise
      if (!due) continue
      villages[inv.village] ??= { village: inv.village, outstanding_paise: 0, farmers: [] }
      villages[inv.village].outstanding_paise += due
      villages[inv.village].farmers.push({ farmer_id: inv.farmer_id, name: farmerById(inv.farmer_id)?.name, outstanding_paise: due })
    }
    return ok({
      period,
      totals: {
        billed_paise: series.reduce((s, p) => s + p.billed_paise, 0),
        collected_paise: series.reduce((s, p) => s + p.collected_paise, 0),
        acres_worked: Math.round(series.reduce((s, p) => s + p.acres, 0) * 10) / 10,
        outstanding_paise: outstanding,
      },
      counts: {
        drafts_to_review: store.drafts.filter((d) => d.status === 'PENDING_VERIFICATION').length,
        queued: store.bookings.filter((b) => b.status === 'QUEUED').length,
        in_field: store.jobs.filter((j) => j.status === 'IN_PROGRESS').length,
        awaiting_confirmation: store.jobs.filter((j) => j.status === 'AWAITING_CONFIRMATION').length,
        scheduled_today: store.jobs.filter((j) => j.status === 'SCHEDULED' && toLocalInputValue(j.scheduled_start).slice(0, 10) === toLocalInputValue(new Date()).slice(0, 10)).length,
      },
      series: clone(series),
      village_dues: Object.values(villages).sort((a, b) => b.outstanding_paise - a.outstanding_paise),
      machines: clone(store.machines),
    })
  }],
]

export async function mockFetch(method, path, body, { signal } = {}) {
  const [pathname, search = ''] = path.split('?')
  const wait = latency[0] + Math.random() * (latency[1] - latency[0])
  if (wait > 0) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, wait)
      signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      })
    })
  }
  for (const [m, pattern, handler] of routes) {
    const match = m === method && pathname.match(pattern)
    if (match) return handler(match.slice(1), body ? clone(body) : body, new URLSearchParams(search))
  }
  return fail(404, `Mock API has no route for ${method} ${pathname}.`)
}
