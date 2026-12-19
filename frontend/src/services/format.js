// Display helpers. The API always speaks integer paise, minutes and ISO 8601
// timestamps with offsets; these turn them into what office staff read.

export const TIME_ZONE = 'Asia/Kolkata'
const IST_OFFSET = '+05:30'

const rupeeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
})

/** 310000 -> "₹3,100" ; 12345 -> "₹123.45" */
export function formatRupees(paise) {
  if (paise == null || Number.isNaN(paise)) return '—'
  return rupeeFormatter.format(paise / 100)
}

/** "3,100.50" typed by staff -> 310050. Returns null if not a valid amount. */
export function rupeesToPaise(input) {
  const cleaned = String(input ?? '').replace(/[₹,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  return Math.round(Number(cleaned) * 100)
}

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})
const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const longDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})
const timeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

export const formatDateTime = (iso) => (iso ? dateTimeFormatter.format(new Date(iso)) : '—')
export const formatDate = (iso) => (iso ? dateFormatter.format(new Date(iso)) : '—')
export const formatLongDate = (iso) => longDateFormatter.format(iso ? new Date(iso) : new Date())
export const formatTime = (iso) => (iso ? timeFormatter.format(new Date(iso)) : '—')

/** ISO instant -> "2027-01-07T09:00" (IST wall clock) for <input type="datetime-local"> */
export function toLocalInputValue(iso) {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((p) => p.type === type).value
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

/** "2027-01-07T09:00" (IST wall clock) -> "2027-01-07T09:00:00+05:30" */
export function fromLocalInputValue(value) {
  if (!value) return null
  return `${value}:00${IST_OFFSET}`
}

/** 210 -> "3 h 30 min" ; 30 -> "30 min" */
export function formatMinutes(minutes) {
  if (minutes == null) return '—'
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

export function formatAcres(acres) {
  if (acres == null || acres === '') return '—'
  const n = Number(acres)
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${n === 1 ? 'acre' : 'acres'}`
}

/** "2 hours ago" style, for inbox timestamps. */
export function formatRelative(iso, now = Date.now()) {
  const diff = Math.round((now - new Date(iso).getTime()) / 60000)
  if (diff < 1) return 'just now'
  if (diff < 60) return `${diff} min ago`
  const h = Math.round(diff / 60)
  if (h < 24) return `${h} h ago`
  return formatDate(iso)
}

export function greetingFor(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }).format(date),
  )
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}
