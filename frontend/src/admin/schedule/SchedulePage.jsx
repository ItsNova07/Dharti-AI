import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpDown, CalendarClock, MapPin, MessageSquareText, Sparkles } from 'lucide-react'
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
import { deferredMessage, farFieldKm, farFieldWarning } from '../../services/fieldDistance.js'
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

function FieldLocationForm({ booking, onSaved }) {
  const farmers = useResource((signal) => api.listFarmers({ signal }))
  const own = (farmers.data ?? []).flatMap((farmer) => farmer.fields).find((field) => field.field_id === booking.field_id)
  const hasSavedLocation = Number.isFinite(own?.lat) && Number.isFinite(own?.lon)
  const locations = (farmers.data ?? []).flatMap((farmer) => farmer.fields.filter(
    (field) => field.field_id !== booking.field_id && Number.isFinite(field.lat) && Number.isFinite(field.lon),
  ).map((field) => ({ ...field, farmerName: farmer.name })))
  const [locationId, setLocationId] = useState('')
  const [coordinates, setCoordinates] = useState({ latitude: '', longitude: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [keptLocation, setKeptLocation] = useState('')
  function pickLocation(event) {
    const id = event.target.value
    const location = locations.find((item) => item.field_id === id)
    setLocationId(id)
    setCoordinates(location ? { latitude: location.lat, longitude: location.lon } : { latitude: '', longitude: '' })
  }

  function editCoordinate(event) {
    const { name, value } = event.target
    setLocationId('')
    setCoordinates((current) => ({ ...current, [name]: value }))
  }
  async function save(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const location = { lat: Number(data.get('latitude')), lon: Number(data.get('longitude')) }
    const key = `${location.lat},${location.lon}`
    const km = farFieldKm(location, farmers.data ?? [], booking.field_id)
    if (km && keptLocation !== key) {
      setKeptLocation(key)
      setError(farFieldWarning(km))
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = await api.setBookingFieldLocation(booking.id, { ...location, ...(hasSavedLocation && { replace: true }) })
      await onSaved(saved.approved_bookings ?? [])
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save} className="mt-3 flex flex-col gap-2 rounded-2xl bg-inset p-3 text-sm">
      {hasSavedLocation && <p className="font-semibold">{own.name} is saved at Latitude {own.lat}, Longitude {own.lon}. Saving replaces it.</p>}
      <p>Choose a saved map pin only if it matches this field, or enter the field’s coordinates.</p>
      {farmers.loading ? <p className="text-ink-soft">Loading saved field locations…</p> : farmers.error ? (
        <ErrorState error={farmers.error} onRetry={farmers.reload} />
      ) : locations.length ? (
        <label className="block">Saved field location
          <select className="mt-1 block w-full rounded-lg border border-line bg-surface p-2" value={locationId} onChange={pickLocation} disabled={busy}>
            <option value="">Enter coordinates manually</option>
            {locations.map((location) => (
              <option key={location.field_id} value={location.field_id}>
                {location.name} · {location.village} · {location.farmerName}
              </option>
            ))}
          </select>
        </label>
      ) : <p className="text-ink-soft">No saved field locations are available.</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2">Latitude <input className="min-w-0 rounded-lg border border-line p-2" name="latitude" type="number" step="any" min="-90" max="90" required value={coordinates.latitude} onChange={editCoordinate} disabled={busy} /></label>
        <label className="flex items-center gap-2">Longitude <input className="min-w-0 rounded-lg border border-line p-2" name="longitude" type="number" step="any" min="-180" max="180" required value={coordinates.longitude} onChange={editCoordinate} disabled={busy} /></label>
        <Button type="submit" size="sm" loading={busy} disabled={!farmers.data}>Save location and retry</Button>
      </div>
      {error && <p role="alert" className="text-clay">{error}</p>}
    </form>
  )
}

function QueueRow({ booking, rowRef, highlighted, proposalState, canApprove, canReorder, queueLength, reordering, onPropose, onApprove, onDiscard, onStartReorder, onReorder, onCancelReorder, onLocationSaved }) {
  const { proposal, state, message, loading } = proposalState ?? {}
  const [editingLocation, setEditingLocation] = useState(false)
  const needsLocation = message?.toLowerCase().includes('map location')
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
              {booking.status === 'RESCHEDULE_REQUIRED' && <StatusBadge status={booking.status} />}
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
            {!USE_MOCKS && !proposal && !needsLocation ? (
              <Button variant="ghost" size="sm" icon={MapPin} aria-expanded={editingLocation} onClick={() => setEditingLocation((open) => !open)}>
                Field location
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
      {!USE_MOCKS && !proposal && (editingLocation || needsLocation) && <FieldLocationForm booking={booking} onSaved={(approvedIds) => { setEditingLocation(false); return onLocationSaved(approvedIds) }} />}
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
        {item.job_id ? 'Job ' + item.job_id : 'Reservation ' + item.schedule_id} · {item.operator_name}{' '}
        {item.job_id && <Link to={`/admin/jobs/${item.job_id}`} className="font-semibold text-field-600 underline-offset-2 hover:underline">
          Open job
        </Link>}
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
  const queue = useResource((signal) => api.listQueue('QUEUED', { signal }), [])
  const recovery = useResource((signal) => USE_MOCKS ? Promise.resolve([]) : api.listQueue('RESCHEDULE_REQUIRED', { signal }), [])
  const fleet = useResource((signal) => api.dashboard('day', { signal }), [])
  const [proposals, setProposals] = useState({}) // booking_id -> { proposal, state, message, loading }
  const [day, setDay] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const [mode, setMode] = useState('demo')
  const [generating, setGenerating] = useState(false)
  const [movedJobs, setMovedJobs] = useState(EMPTY) // approved before their field's location changed
  const [priorityReason, setPriorityReason] = useState({})
  const [approved, setApproved] = useState([])
  const [reorderingId, setReorderingId] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const [query, setQuery] = useState('')
  const rowRef = useReorderAnimation()

  const canApprove = can('approve_slot')
  const canReorder = USE_MOCKS && can('change_priority')
  const list = useMemo(() => [...(queue.data ?? EMPTY), ...(recovery.data ?? EMPTY)], [queue.data, recovery.data])
  const visible = useMemo(
    () => list.filter((b) => matchesSearch(query, [b.farmer_name, b.id, b.village, serviceLabel(b.service)])),
    [list, query],
  )

  const patch = (id, next) => setProposals((p) => ({ ...p, [id]: { ...p[id], ...next } }))

  async function propose(booking) {
    const dateInIndia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
    const today = dateInIndia.format(new Date())
    const requestedDay = booking.requested_start
      ? dateInIndia.format(new Date(booking.requested_start))
      : today
    const proposalDay = USE_MOCKS ? day : [day, today, requestedDay].sort().at(-1)
    if (proposalDay !== day) {
      setDay(proposalDay)
      setProposals({})
      setPriorityReason({})
    }
    setGenerating(true)
    patch(booking.id, { loading: true, message: null })
    try {
      const result = booking.status === 'RESCHEDULE_REQUIRED' && !USE_MOCKS
        ? await api.recoverSchedule(proposalDay, mode)
        : await api.generateSchedule(booking.id, proposalDay, mode)
      if (USE_MOCKS) {
        patch(booking.id, { proposal: result, state: 'ready', loading: false })
        return
      }
      const [operators, attachments, farmers] = await Promise.all([
        api.listOperators(), api.listAttachments(), result.deferred.length ? api.listFarmers().catch(() => []) : [],
      ])
      const states = Object.fromEntries(result.deferred.map((item) => [
        item.booking_id, { message: deferredMessage(item.reason, list.find((b) => b.id === item.booking_id), farmers) },
      ]))
      for (const allocation of result.proposals) {
        states[allocation.booking_id] = { state: 'ready', proposal: {
          ...allocation, allocation, start: allocation.starts_at, end: allocation.ends_at,
          machine_name: fleet.data?.machines.find((m) => m.machine_id === allocation.machine_id)?.name ?? allocation.machine_id,
          operator_name: operators.find((o) => o.id === allocation.operator_id)?.name ?? allocation.operator_id,
          attachment_name: attachments.find((a) => a.id === allocation.attachment_id)?.name ?? allocation.attachment_id,
          work_minutes: (Date.parse(allocation.ends_at) - Date.parse(allocation.starts_at)) / 60000,
        } }
      }
      if (!states[booking.id]) states[booking.id] = { message: `No allocation returned for ${proposalDay}. Choose a later day and try again.` }
      setProposals(states)
    } catch (err) {
      patch(booking.id, { proposal: null, loading: false, message: err.message })
    } finally {
      setGenerating(false)
    }
  }

  async function approve(booking) {
    const { proposal } = proposals[booking.id]
    patch(booking.id, { state: 'approving' })
    try {
      let result
      try {
        result = await api.confirmSchedule({ ...(proposal.allocation ?? proposal), priority_reason: priorityReason[booking.id]?.trim(), approved_by: user.name })
      } catch (error) {
        if (error.code !== 'PRIORITY_REASON_REQUIRED') throw error
        const reason = window.prompt(`${error.message}\n\nExplain why this booking should go ahead first:`)
        if (!reason?.trim()) {
          patch(booking.id, { state: 'ready' })
          return
        }
        result = await api.confirmSchedule({ ...(proposal.allocation ?? proposal), priority_reason: reason.trim(), approved_by: user.name })
      }
      setApproved((items) => [{ ...result, schedule_id: result.id ?? result.schedule_id, job_id: result.job_id ?? result.booking_id, farmer_name: booking.farmer_name, operator_name: proposal.operator_name }, ...items])
      setProposals((p) => without(p, booking.id))
      queue.setData((items) => items.filter((b) => b.id !== booking.id))
      toast.show({ tone: 'success', title: 'Slot approved', body: `${booking.id} is now scheduled.` })
      queue.reload({ quiet: true })
      if (!USE_MOCKS) recovery.reload({ quiet: true })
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

      {!USE_MOCKS && <Panel title="Scheduling options" className="mb-4">
        <div className="flex flex-wrap gap-4">
          <label>Day <input type="date" required disabled={generating} value={day} onChange={(e) => { if (e.target.value) { setDay(e.target.value); setProposals({}) } }} /></label>
          <label>Mode <select disabled={generating} value={mode} onChange={(e) => { setMode(e.target.value); setProposals({}) }}>
            <option value="demo">Backend demo</option><option value="live">Live</option>
          </select></label>
        </div>
        {Object.entries(proposals).filter(([, state]) => state.proposal && canApprove).map(([id]) => (
          <label key={id} className="mt-2 block text-sm">Priority exception for {id} (if needed)
            <input className="ml-2 rounded-xl border border-line p-1" value={priorityReason[id] ?? ''} onChange={(e) => setPriorityReason((all) => ({ ...all, [id]: e.target.value }))} />
          </label>
        ))}
      </Panel>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex flex-col gap-5">
          <Panel
            title="Waiting for a slot"
            description={queue.data ? `${list.length} in the queue` : undefined}
            actions={list.length > 2 || query ? <SearchField value={query} onChange={setQuery} placeholder="Farmer, village or ID" className="w-full sm:w-60" /> : null}
          >
            {movedJobs.length ? (
              <p role="alert" className="mb-3 rounded-2xl bg-sand-soft px-3.5 py-2.5 text-[0.875rem] text-sand">
                Location saved. {movedJobs.join(', ')} {movedJobs.length === 1 ? 'is' : 'are'} already approved for this field, with travel time based on the old location. Check that the operator can still arrive on time.
              </p>
            ) : null}
            {recovery.error && <ErrorState error={recovery.error} onRetry={recovery.reload} />}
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
                      canApprove={canApprove && (b.status !== 'RESCHEDULE_REQUIRED' || user.role === 'admin')}
                      canReorder={canReorder && !query}
                      queueLength={list.length}
                      reordering={reorderingId === b.id}
                      onPropose={() => !generating && propose(b)}
                      onLocationSaved={(approvedIds) => {
                        setMovedJobs(approvedIds)
                        setProposals({}) // Other proposals may use the old location.
                        return propose(b)
                      }}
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
