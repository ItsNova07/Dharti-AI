// Turns invoices, payments and finished jobs into the overview's chart and totals.
// Days are Indian calendar days; weeks start on Monday, as in the backend reports.

const indianDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
const shortDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const shortMonth = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short', year: '2-digit' })

const dayOf = (instant) => indianDay.format(new Date(instant))
const asDate = (day) => new Date(`${day}T00:00:00Z`)
const addDays = (day, count) => {
  const date = asDate(day)
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}
const monthStart = (year, month) => new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10)

/** Kharif June to October, rabi November to March, zaid April and May. */
export function seasonOf(day) {
  const [year, month] = day.split('-').map(Number)
  if (month >= 6 && month <= 10) return { name: 'kharif', first: monthStart(year, 6) }
  if (month === 4 || month === 5) return { name: 'zaid', first: monthStart(year, 4) }
  return { name: 'rabi', first: monthStart(month >= 11 ? year : year - 1, 11) }
}

/** Buckets up to today: { label, from, to }, where `to` is the first day after the bucket. */
export function historyBuckets(period, now = new Date()) {
  const today = dayOf(now)
  if (period === 'day') {
    return Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
      .map((from) => ({ label: shortDay.format(asDate(from)), from, to: addDays(from, 1) }))
  }
  if (period === 'week') {
    const monday = addDays(today, -((asDate(today).getUTCDay() + 6) % 7))
    return Array.from({ length: 4 }, (_, i) => addDays(monday, (i - 3) * 7))
      .map((from) => ({ label: `From ${shortDay.format(asDate(from))}`, from, to: addDays(from, 7) }))
  }
  const buckets = []
  let from = seasonOf(today).first
  while (from <= today) {
    const [year, month] = from.split('-').map(Number)
    const to = monthStart(year, month + 1)
    buckets.push({ label: shortMonth.format(asDate(from)), from, to })
    from = to
  }
  return buckets
}

export function moneyHistory(period, invoices, jobs, now = new Date()) {
  const series = historyBuckets(period, now)
    .map((bucket) => ({ ...bucket, billed_paise: 0, collected_paise: 0, acres: 0 }))
  const add = (instant, key, amount) => {
    const day = dayOf(instant)
    const bucket = series.find((item) => item.from <= day && day < item.to)
    if (bucket) bucket[key] += Number(amount)
  }
  for (const invoice of invoices) {
    add(invoice.issued_at, 'billed_paise', invoice.total_paise)
    for (const payment of invoice.payments) add(payment.received_at, 'collected_paise', payment.amount_paise)
  }
  for (const job of jobs) {
    if (job.status === 'COMPLETED' && job.finished_at) add(job.finished_at, 'acres', job.worked_acres ?? job.booked_acres)
  }
  const total = (key) => series.reduce((sum, bucket) => sum + bucket[key], 0)
  return {
    series,
    totals: {
      billed_paise: total('billed_paise'), collected_paise: total('collected_paise'),
      acres_worked: Math.round(total('acres') * 10) / 10,
    },
  }
}
