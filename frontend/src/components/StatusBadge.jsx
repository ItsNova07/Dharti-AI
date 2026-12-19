import clsx from 'clsx'
import { BOOKING_STATUS, MACHINE_STATUS, PAYMENT_STATUS } from '../services/catalog.js'

const TONES = {
  amber: 'bg-amber-soft text-amber',
  field: 'bg-field-100 text-field-800',
  sky: 'bg-sky-soft text-sky',
  lime: 'bg-lime text-lime-ink',
  sand: 'bg-sand-soft text-sand',
  done: 'bg-field-100 text-field-600',
  muted: 'bg-paper-deep text-ink-soft',
  clay: 'bg-clay-soft text-clay',
}

const DOTS = {
  amber: 'bg-amber',
  field: 'bg-field-800',
  sky: 'bg-sky',
  lime: 'bg-lime-ink',
  sand: 'bg-sand',
  done: 'bg-field-600',
  muted: 'bg-ink-faint',
  clay: 'bg-clay',
}

const KINDS = { booking: BOOKING_STATUS, payment: PAYMENT_STATUS, machine: MACHINE_STATUS }

/** <StatusBadge kind="booking" status="QUEUED" /> — label and colour come from the catalog. */
export default function StatusBadge({ kind = 'booking', status, className }) {
  const meta = KINDS[kind]?.[status] ?? { label: status, tone: 'muted' }
  return (
    <span
      className={clsx(
        'inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pr-2.5 pl-2 text-[0.75rem] font-semibold transition-colors duration-300',
        TONES[meta.tone],
        className,
      )}
    >
      <span className={clsx('size-1.5 rounded-full', DOTS[meta.tone])} aria-hidden />
      {meta.label}
    </span>
  )
}
