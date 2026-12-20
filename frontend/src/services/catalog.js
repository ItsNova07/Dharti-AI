// Labels for codes the API sends. Codes stay exactly as the backend defines them
// (docs/api-contract.md); only the human-readable text lives here.

export const SERVICES = {
  TRACTOR_ONLY: { label: 'Tractor only', rate_paise: 80000, unit: 'hour' },
  TRACTOR_ROTAVATOR: { label: 'Tractor + rotavator', rate_paise: 100000, unit: 'hour' },
  SEED_DRILL: { label: 'Seed drill', rate_paise: 90000, unit: 'acre' },
  HARVESTER: { label: 'Harvester', rate_paise: 200000, unit: 'acre' },
  SMALL_TOOL: { label: 'Small tool rental', rate_paise: 30000, unit: 'day', deposit_paise: 100000 },
}

export const serviceLabel = (code) => SERVICES[code]?.label ?? code

// tone -> StatusBadge colour family
export const BOOKING_STATUS = {
  PENDING_VERIFICATION: { label: 'Needs review', tone: 'amber' },
  QUEUED: { label: 'Queued', tone: 'field' },
  SCHEDULED: { label: 'Scheduled', tone: 'sky' },
  IN_PROGRESS: { label: 'In the field', tone: 'lime' },
  AWAITING_CONFIRMATION: { label: 'Awaiting farmer call', tone: 'sand' },
  COMPLETED: { label: 'Completed', tone: 'done' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
  RESCHEDULE_REQUIRED: { label: 'Needs a new slot', tone: 'clay' },
}

// The order a booking moves through; used for progress tracks.
export const BOOKING_FLOW = [
  'PENDING_VERIFICATION',
  'QUEUED',
  'SCHEDULED',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'COMPLETED',
]

export const PAYMENT_STATUS = {
  UNPAID: { label: 'Unpaid', tone: 'clay' },
  PARTIAL: { label: 'Part paid', tone: 'amber' },
  PAID: { label: 'Paid', tone: 'done' },
}

export const MACHINE_STATUS = {
  AVAILABLE: { label: 'Available', tone: 'done' },
  IN_USE: { label: 'In use', tone: 'lime' },
  MAINTENANCE: { label: 'Maintenance', tone: 'sand' },
  BREAKDOWN: { label: 'Breakdown', tone: 'clay' },
}

export const DRAFT_SOURCES = {
  VOICE_NOTE: 'WhatsApp voice note',
  MISSED_CALL: 'Missed-call callback',
  WALK_IN: 'Office entry',
}

export const PAYMENT_MODES = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK', label: 'Bank transfer' },
]

export const FIELD_LABELS = {
  farmer_id: 'Farmer',
  field_id: 'Field',
  village: 'Village',
  service: 'Service',
  area_acres: 'Area',
  requested_start: 'Requested start',
}
