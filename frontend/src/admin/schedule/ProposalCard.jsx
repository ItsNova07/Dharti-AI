import clsx from 'clsx'
import { AlertTriangle, Check, RefreshCw, Route, Tractor, UserRound } from 'lucide-react'
import Button from '../../components/Button.jsx'
import { formatDate, formatMinutes, formatTime } from '../../services/format.js'

/**
 * A proposed allocation from POST /scheduling/generate, with Approve / Discard.
 * state: 'ready' | 'approving' | 'conflict'
 */
export default function ProposalCard({ proposal, requestedStart, state, conflictMessage, onApprove, onDiscard, onRegenerate, regenerating, canApprove = true }) {
  const conflict = state === 'conflict'
  return (
    <div
      className={clsx(
        'animate-[rise-in_260ms_var(--ease-out-soft)] rounded-[var(--radius-card)] p-4 sm:p-5',
        conflict ? 'bg-clay-soft/70' : 'bg-inset ring-1 ring-inset ring-line',
      )}
    >
      {conflict ? (
        <div className="mb-4 flex items-start gap-3" role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-clay" strokeWidth={2} aria-hidden />
          <div>
            <p className="font-semibold text-clay">This slot is no longer free</p>
            <p className="mt-0.5 text-[0.875rem] leading-snug text-ink-soft">{conflictMessage}</p>
          </div>
        </div>
      ) : null}

      <div className={clsx('grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]', conflict && 'opacity-55')}>
        <div className="sm:min-w-[9.5rem] sm:border-r sm:border-line sm:pr-5">
          <p className="text-[0.75rem] text-ink-soft">Proposed slot</p>
          <p className="tabular text-[1.75rem] leading-tight font-light tracking-[-0.03em]">{formatTime(proposal.start)}</p>
          <p className="tabular text-[0.875rem] text-ink-soft">
            to {formatTime(proposal.end)}, {formatDate(proposal.start)}
          </p>
          {proposal.moved_from_request ? (
            <p className="mt-2 w-fit rounded-full bg-sand-soft px-2 py-0.5 text-[0.75rem] font-semibold text-sand">
              Requested {formatTime(requestedStart)}
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <ul className="flex flex-col gap-1.5 text-[0.875rem]">
            <li className="flex items-center gap-2">
              <Tractor className="size-4 shrink-0 text-field-600" strokeWidth={1.7} aria-hidden />
              <span className="truncate">
                <span className="font-semibold">{proposal.machine_name}</span> ({proposal.machine_id})
                {proposal.attachment_name ? ` with ${proposal.attachment_name.toLowerCase()}` : ''}
              </span>
            </li>
            <li className="flex items-center gap-2">
              <UserRound className="size-4 shrink-0 text-field-600" strokeWidth={1.7} aria-hidden />
              <span>
                <span className="font-semibold">{proposal.operator_name}</span> operating
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Route className="size-4 shrink-0 text-field-600" strokeWidth={1.7} aria-hidden />
              <span className="tabular">
                {formatMinutes(proposal.travel_minutes)} travel, {formatMinutes(proposal.work_minutes)} of work
              </span>
            </li>
          </ul>
          <p className="mt-3 max-w-[62ch] text-[0.8125rem] leading-relaxed text-ink-soft">{proposal.reason}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {conflict ? (
          <>
            <Button variant="ghost" size="sm" onClick={onDiscard}>
              Close
            </Button>
            <Button size="sm" icon={RefreshCw} onClick={onRegenerate} loading={regenerating}>
              Get a new proposal
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={onDiscard} disabled={state === 'approving'}>
              Discard
            </Button>
            {canApprove ? (
              <Button variant="affirm" size="sm" icon={Check} onClick={onApprove} loading={state === 'approving'}>
                Approve slot
              </Button>
            ) : (
              <p className="flex h-8 items-center rounded-full bg-surface px-3.5 text-[0.8125rem] font-medium text-ink-soft ring-1 ring-line">
                An admin approves this slot
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
