import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpDown, CalendarClock, MessageSquareText, Sparkles } from 'lucide-react'
import Button from '../../components/Button.jsx'
import SearchField, { matchesSearch, NoMatches } from '../../components/SearchField.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { EmptyState, ErrorState, PageHeader, Panel, Skeleton } from '../../components/ui.jsx'
import { useToast } from '../../components/Toast.jsx'
import { useAuth } from '../../auth/AuthContext.jsx'
import { useReorderAnimation } from '../../hooks/useReorderAnimation.js'
import { useResource } from '../../hooks/useResource.js'
import { api, USE_MOCKS } from '../../services/api.js'
import { serviceLabel } from '../../services/catalog.js'
import { formatAcres, formatDateTime, formatRelative } from '../../services/format.js'
import { useAdmin } from '../AdminContext.jsx'
import PriorityForm from './PriorityForm.jsx'
import ProposalCard from './ProposalCard.jsx'

const EMPTY = []
const without = (obj, key) => Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key))

function PriorityNote({ change, position }) {
  if (!change) return null
  const direction = change.to_position < change.from_position ? 'moved up' : 'moved down'
  // If later moves shifted this booking again, the note is history, not its current reason.
  const current = position === change.to_position
  return (
    <p className={clsx('mt-2 max-w-[60ch] rounded-2xl px-3 py-2 text-[0.8125rem] leading-snug', current ? 'bg-sand-soft text-sand' : 'bg-inset text-ink-soft')}>
      <span className="font-semibold">
        {current ? 'M' + direction.slice(1) : `Earlier ${direction}`} from {change.from_position} to {change.to_position}
      </span>{' '}
      by {change.changed_by}, {formatRelative(change.changed_at)}. {change.reason}
    </p>
  )
}

function QueueRow({ booking, rowRef, highlighted, proposalState, canApprove, canReorder, queueLength, reordering, onPropose, onApprove, onDiscard, onStartReorder, onReorder, onCancelReorder }) {
  const { proposal, state, message, loading } = proposalState ?? {}
  return (
    <li
      ref={rowRef}
      className={clsx(
        'relative -mx-3 rounded-[var(--radius-card)] px-3 py-5 transition-colors duration-700',
        highlighted ? 'bg-lime/25' : 'bg-transparent',
      )}
    >
      <div className="flex gap-4">
        <span className="tabular w-9 shrink-0 text-[2rem] leading-none font-extralight tracking-[-0.04em] text-ink-faint" aria-label={`Position ${booking.queue_position}`}>
          {booking.queue_position}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[1.0625rem] font-semibold">{booking.farmer_name}</span>
              <span className="text-[0.8125rem] text-ink-faint">{booking.id}</span>
            </p>
            <p className="mt-0.5 text-[0.875rem] text-ink-soft">
              {serviceLabel(booking.service)}, {formatAcres(booking.area_acres)} in {booking.village}
            </p>
            <p className="tabular mt-0.5 text-[0.875rem] text-ink-soft">Wants {formatDateTime(booking.requested_start)}</p>
            <PriorityNote change={booking.priority_change} position={booking.queue_position} />
          </div>
          <div className="flex shrink-0 gap-2 self-start">
            {canReorder && queueLength > 1 && !reordering ? (
              <Button variant="ghost" size="sm" icon={ArrowUpDown} onClick={onStartReorder} aria-label={`Change position of ${booking.farmer_name}`}>
                Move
              </Button>
            ) : null}
            {!proposal ? (
              <Button variant="outline" size="sm" icon={Sparkles} loading={loading} onClick={onPropose}>
                Propose a slot
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {message && !proposal ? <p className="mt-3 text-[0.875rem] text-clay sm:ml-13" role="alert">{message}</p> : null}
      {reordering ? (
        <div className="mt-4 sm:ml-13">
          <PriorityForm booking={booking} queueLength={queueLength} onSubmit={onReorder} onCancel={onCancelReorder} />
        </div>
      ) : null}
      {proposal ? (
        <div className="mt-4 sm:ml-13">
          <ProposalCard
            proposal={proposal}
            requestedStart={booking.requested_start}
            state={state}
            conflictMessage={message}
            onApprove={onApprove}
            onDiscard={onDiscard}
            onRegenerate={onPropose}
            regenerating={loading}
            canApprove={canApprove}
          />
        </div>
      ) : null}
    </li>
  )
}

function ApprovedItem({ item }) {
  return (
    <li className="animate-[rise-in_300ms_var(--ease-out-soft)] rounded-[var(--radius-card)] bg-inset p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {item.farmer_name} <span className="font-normal text-ink-soft">({item.booking_id})</span>
        </p>
        <StatusBadge status="SCHEDULED" />
      </div>
      <p className="mt-0.5 text-[0.8125rem] text-ink-soft">
        Job {item.job_id} is on {item.operator_name}&apos;s list.{' '}
        <Link to={`/admin/jobs/${item.job_id}`} className="font-semibold text-field-600 underline-offset-2 hover:underline">
          Open job
        </Link>
      </p>
      {item.sms_preview && (
        <figure className="mt-3">
        <figcaption className="mb-1.5 flex items-center gap-1.5 text-[0.75rem] text-ink-soft">
          <MessageSquareText className="size-3.5" aria-hidden /> Simulated SMS to {item.farmer_name}
        </figcaption>
        <p lang="hi" className="max-w-[46ch] rounded-2xl rounded-tl-md bg-surface px-3.5 py-2.5 text-[0.9375rem] leading-relaxed ring-1 ring-line">
          {item.sms_preview}
        </p>
        </figure>
      )}
      <p className="mt-2 text-[0.8125rem] text-ink-soft">Reservation {item.schedule_id ?? item.id} confirmed. The booking ID is also the job ID.</p>
    </li>
  )
}

export default function SchedulePage() {
  const toast = useToast()
  const { refreshCounts } = useAdmin()
  const { user, can } = useAuth()
  const queue = useResource((signal) => api.listBookings('QUEUED', { signal }), [])
  const fleet = useResource((signal) => api.dashboard('day', { signal }), [])
  const [proposals, setProposals] = useState({}) // booking_id -> { proposal, state, message, loading }
  const [approved, setApproved] = useState([])
  const [reorderingId, setReorderingId] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const [query, setQuery] = useState('')
  const rowRef = useReorderAnimation()

  const canApprove = can('approve_slot')
  const canReorder = USE_MOCKS && can('change_priority')
  const list = queue.data ?? EMPTY
  const visible = useMemo(
    () => list.filter((b) => matchesSearch(query, [b.farmer_name, b.id, b.village, serviceLabel(b.service)])),
    [list, query],
  )

  const patch = (id, next) => setProposals((p) => ({ ...p, [id]: { ...p[id], ...next } }))

  async function propose(booking) {
    patch(booking.id, { loading: true, message: null })
    try {
      const proposal = await api.generateSchedule(booking)
      patch(booking.id, { proposal, state: 'ready', loading: false })
    } catch (err) {
      patch(booking.id, { proposal: null, loading: false, message: err.message })
    }
  }

  async function approve(booking) {
    const { proposal } = proposals[booking.id]
    patch(booking.id, { state: 'approving' })
    try {
      let result
      try {
        result = await api.confirmSchedule({ ...proposal, approved_by: user.name })
      } catch (error) {
        if (error.code !== 'PRIORITY_REASON_REQUIRED') throw error
        const reason = window.prompt(`${error.message}\n\nExplain why this booking should go ahead first:`)
        if (!reason?.trim()) {
          patch(booking.id, { state: 'ready' })
          return
        }
        result = await api.confirmSchedule({ ...proposal, priority_reason: reason.trim(), approved_by: user.name })
      }
      setApproved((items) => [{ ...result, schedule_id: result.id ?? result.schedule_id, job_id: result.job_id ?? result.booking_id, farmer_name: booking.farmer_name, operator_name: proposal.operator_name }, ...items])
      setProposals((p) => without(p, booking.id))
      queue.setData((items) => items.filter((b) => b.id !== booking.id))
      toast.show({ tone: 'success', title: 'Slot approved', body: `${booking.id} is now scheduled.` })
      queue.reload({ quiet: true })
      fleet.reload({ quiet: true })
      refreshCounts()
    } catch (err) {
      if (err.isConflict) {
        patch(booking.id, { state: 'conflict', message: err.message })
      } else {
        patch(booking.id, { state: 'ready' })
        toast.show({ tone: 'error', title: "Couldn't approve the slot", body: err.message })
      }
    }
  }

  async function reorder(booking, change) {
    try {
      const updated = await api.changePriority(booking.id, { ...change, changed_by: user.name })
      queue.setData(updated)
      setReorderingId(null)
      setHighlightId(booking.id)
      setTimeout(() => setHighlightId((id) => (id === booking.id ? null : id)), 1600)
      toast.show({ tone: 'success', title: `Moved to position ${change.queue_position}`, body: `${booking.farmer_name}'s booking. The reason is saved with it.` })
      return null
    } catch (err) {
      if (err.isValidation && Object.keys(err.fieldErrors).length) return { fieldErrors: err.fieldErrors }
      toast.show({ tone: 'error', title: "Couldn't move the booking", body: err.message })
      if (err.isConflict) queue.reload({ quiet: true })
      return null
    }
  }

  const discard = (id) => setProposals((p) => without(p, id))

  return (
    <>
      <PageHeader
        title="Queue and schedule"
        description={
          canApprove
            ? 'Verified bookings wait here in request order. Ask the scheduler for a slot, check it, then approve it. Approving books the machine, attachment and operator.'
            : 'Verified bookings wait here in request order. You can ask the scheduler for slots; an admin approves them and changes the order.'
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex flex-col gap-5">
          <Panel
            title="Waiting for a slot"
            description={queue.data ? `${list.length} in the queue` : undefined}
            actions={list.length > 2 || query ? <SearchField value={query} onChange={setQuery} placeholder="Farmer, village or ID" className="w-full sm:w-60" /> : null}
          >
            {queue.error ? (
              <ErrorState error={queue.error} onRetry={queue.reload} />
            ) : queue.loading ? (
              <div className="flex flex-col gap-4">
                {[0, 1].map((i) => <Skeleton key={i} className="h-20" />)}
              </div>
            ) : list.length ? (
              visible.length ? (
                <ol className="divide-y divide-line">
                  {visible.map((b) => (
                    <QueueRow
                      key={b.id}
                      rowRef={rowRef(b.id)}
                      booking={b}
                      highlighted={highlightId === b.id}
                      proposalState={proposals[b.id]}
                      canApprove={canApprove}
                      canReorder={canReorder && !query}
                      queueLength={list.length}
                      reordering={reorderingId === b.id}
                      onPropose={() => propose(b)}
                      onApprove={() => approve(b)}
                      onDiscard={() => discard(b.id)}
                      onStartReorder={() => setReorderingId(b.id)}
                      onReorder={(change) => reorder(b, change)}
                      onCancelReorder={() => setReorderingId(null)}
                    />
                  ))}
                </ol>
              ) : (
                <NoMatches query={query} onClear={() => setQuery('')} />
              )
            ) : (
              <EmptyState
                icon={CalendarClock}
                title="Nothing waiting for a slot"
                body="Bookings land here once office staff verify them."
                action={
                  <Link to="/admin/bookings" className="press inline-flex h-10 items-center rounded-full bg-ink px-5 text-[0.875rem] font-semibold text-white">
                    Check booking requests
                  </Link>
                }
              />
            )}
          </Panel>

          {approved.length ? (
            <Panel title="Approved just now">
              <ul className="flex flex-col gap-3">
                {approved.map((item) => <ApprovedItem key={item.schedule_id} item={item} />)}
              </ul>
            </Panel>
          ) : null}
        </div>

        <Panel title="Machines" description="Right now" className="xl:sticky xl:top-4">
          {fleet.loading ? (
            <Skeleton className="h-48" />
          ) : fleet.error ? (
            <ErrorState error={fleet.error} onRetry={fleet.reload} />
          ) : (
            <ul className="flex flex-col">
              {fleet.data.machines.map((m) => (
                <li key={m.machine_id} className="flex items-start justify-between gap-3 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-[0.875rem] font-semibold">
                      {m.name} <span className="font-normal text-ink-faint">{m.machine_id}</span>
                    </p>
                    <p className="text-[0.8125rem] leading-snug text-ink-soft">{m.note}</p>
                  </div>
                  <StatusBadge kind="machine" status={m.status} className="shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
