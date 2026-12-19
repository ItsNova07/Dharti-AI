import clsx from 'clsx'
import { CheckCircle2, Mic, PenLine, PhoneMissed } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { DRAFT_SOURCES, serviceLabel } from '../../services/catalog.js'
import { formatRelative } from '../../services/format.js'
import { Skeleton } from '../../components/ui.jsx'

const SOURCE_ICONS = { VOICE_NOTE: Mic, MISSED_CALL: PhoneMissed, WALK_IN: PenLine }

function DraftRow({ draft, verified }) {
  const Icon = SOURCE_ICONS[draft.source] ?? PenLine
  const missing = draft.missing_fields?.length ?? 0
  const who = draft.farmer_name ?? (draft.caller_phone_last4 ? `Unknown caller, ends ${draft.caller_phone_last4}` : 'New booking')

  return (
    <NavLink
      to={`/admin/bookings/${draft.draft_ref}`}
      className={({ isActive }) =>
        clsx(
          'press group relative flex gap-3 rounded-[var(--radius-card)] p-3.5 pr-4',
          isActive ? 'bg-surface ring-1 ring-field-300/70' : 'hover:bg-surface/70',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={clsx(
              'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full',
              isActive ? 'bg-field-900 text-lime' : 'bg-surface text-ink-soft',
            )}
            title={DRAFT_SOURCES[draft.source]}
          >
            <Icon className="size-4" strokeWidth={1.7} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className={clsx('truncate text-[0.9375rem] font-semibold', !draft.farmer_name && 'text-ink-soft')}>{who}</span>
              <span className="shrink-0 text-[0.75rem] text-ink-faint">{formatRelative(draft.received_at)}</span>
            </span>
            <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-soft">
              {serviceLabel(draft.service)}
              {draft.village ? ` in ${draft.village}` : ''}
            </span>
            <span className="mt-2 flex">
              {verified ? (
                <span className="inline-flex items-center gap-1 text-[0.75rem] font-semibold text-field-600">
                  <CheckCircle2 className="size-3.5" aria-hidden /> Verified as {verified}
                </span>
              ) : missing ? (
                <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.75rem] font-semibold text-amber">
                  {missing === 1 ? '1 detail to fill' : `${missing} details to fill`}
                </span>
              ) : (
                <span className="rounded-full bg-field-100 px-2 py-0.5 text-[0.75rem] font-semibold text-field-800">Ready to check</span>
              )}
            </span>
          </span>
        </>
      )}
    </NavLink>
  )
}

export default function DraftInbox({ drafts, loading, verifiedRefs, className }) {
  if (loading) {
    return (
      <div className={clsx('flex flex-col gap-2', className)}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[5.5rem] rounded-[var(--radius-card)]" />
        ))}
      </div>
    )
  }
  return (
    <ul className={clsx('flex flex-col gap-1.5', className)}>
      {drafts.map((d) => (
        <li key={d.draft_ref}>
          <DraftRow draft={d} verified={verifiedRefs[d.draft_ref]} />
        </li>
      ))}
    </ul>
  )
}
