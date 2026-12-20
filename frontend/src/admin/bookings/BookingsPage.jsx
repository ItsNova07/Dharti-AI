import clsx from 'clsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Inbox, Plus } from 'lucide-react'
import Button from '../../components/Button.jsx'
import SearchField, { matchesSearch, NoMatches } from '../../components/SearchField.jsx'
import { serviceLabel } from '../../services/catalog.js'
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui.jsx'
import { useResource } from '../../hooks/useResource.js'
import { api, USE_MOCKS } from '../../services/api.js'
import BookingIntake from './BookingIntake.jsx'
import DraftInbox from './DraftInbox.jsx'
import DraftReview from './DraftReview.jsx'

const EMPTY = []

const blankDraft = () => ({
  draft_ref: `NEW-${Date.now().toString(36).toUpperCase()}`,
  id: null,
  source: 'WALK_IN',
  received_at: new Date().toISOString(),
  farmer_id: null,
  field_id: null,
  village: '',
  service: null,
  area_acres: null,
  requested_start: null,
  status: 'PENDING_VERIFICATION',
  missing_fields: [],
})

export default function BookingsPage() {
  const { draftRef } = useParams()
  const navigate = useNavigate()
  const drafts = useResource((signal) => api.listDrafts({ signal }), [])
  const farmers = useResource((signal) => api.listFarmers({ signal }), [])
  const callbacks = useResource((signal) => api.listCallbacks({ signal }), [])
  const [verifiedRefs, setVerifiedRefs] = useState({})
  const [query, setQuery] = useState('')

  const list = useMemo(() => {
    const names = new Map((farmers.data ?? EMPTY).map((farmer) => [farmer.farmer_id, farmer.name]))
    return (drafts.data ?? EMPTY).map((d) => ({ ...d, farmer_name: names.get(d.farmer_id) ?? d.farmer_name }))
  }, [drafts.data, farmers.data])
  const selected = list.find((d) => d.draft_ref === draftRef)
  const visible = useMemo(
    () =>
      list.filter((d) =>
        matchesSearch(query, [d.farmer_name, d.village, d.draft_ref, serviceLabel(d.service), d.caller_phone_last4, d.transcript_en, verifiedRefs[d.draft_ref]]),
      ),
    [list, query, verifiedRefs],
  )

  // On wide screens, open the oldest waiting request straight away.
  useEffect(() => {
    if (!draftRef && list.length && window.matchMedia('(min-width: 1024px)').matches) {
      navigate(`/admin/bookings/${list[0].draft_ref}`, { replace: true })
    }
  }, [draftRef, list, navigate])

  const handleSaved = (ref, booking) => {
    drafts.setData((all) => all.map((draft) => draft.draft_ref === ref ? { ...draft, ...booking, draft_ref: ref } : draft))
  }
  const handleVerified = useCallback((ref, booking) => setVerifiedRefs((m) => ({ ...m, [ref]: booking.id })), [])

  const goNext = useCallback(() => {
    const remaining = list.filter((d) => d.draft_ref !== draftRef && !verifiedRefs[d.draft_ref])
    drafts.setData((all) => all.filter((d) => d.draft_ref !== draftRef))
    navigate(remaining.length ? `/admin/bookings/${remaining[0].draft_ref}` : '/admin/bookings')
  }, [list, draftRef, verifiedRefs, drafts, navigate])

  const addBooking = (seed = {}) => {
    const draft = { ...blankDraft(), ...seed }
    drafts.setData((all) => [draft, ...(all ?? [])])
    navigate(`/admin/bookings/${draft.draft_ref}`)
  }

  const waiting = list.filter((d) => !verifiedRefs[d.draft_ref]).length

  function startCallback(callback) {
    const farmer = callback.farmer_ids?.length === 1 ? farmers.data?.find((item) => item.farmer_id === callback.farmer_ids[0]) : null
    const draft = { source: 'MISSED_CALL', caller_phone_last4: callback.phone.slice(-4), ...(farmer ? { farmer_id: farmer.farmer_id, village: farmer.village, field_id: farmer.fields.length === 1 ? farmer.fields[0].field_id : '' } : {}) }
    addBooking(draft)
  }

  async function closeCallback(id) {
    try { await api.finishCallback(id); await callbacks.reload({ quiet: true }) }
    catch (error) { window.alert(error.message) }
  }

  return (
    <>
      <PageHeader
        title="Booking requests"
        description={
          drafts.loading
            ? 'Loading requests…'
            : waiting
              ? `${waiting} ${waiting === 1 ? 'request is' : 'requests are'} waiting for a person to check them. Nothing reaches the schedule until it's verified here.`
              : 'Every request has been checked.'
        }
        actions={
          <Button variant="outline" icon={Plus} onClick={() => addBooking()} disabled={!farmers.data || drafts.loading}>
            New booking
          </Button>
        }
      />

      {!USE_MOCKS && drafts.data && farmers.data && <BookingIntake onDraft={addBooking} />}

      {drafts.error ? <ErrorState error={drafts.error} onRetry={drafts.reload} /> : null}

      {callbacks.error && <ErrorState error={callbacks.error} onRetry={callbacks.reload} />}
      {callbacks.data?.length ? (
        <section className="mb-4 rounded-[var(--radius-panel)] bg-surface p-4 ring-1 ring-line">
          <h2 className="mb-2 font-semibold">Missed-call callbacks</h2>
          <ul className="flex flex-col gap-2">
            {callbacks.data.map((callback) => (
              <li key={callback.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2 last:border-0">
                <span className="text-[0.875rem]">Caller ending {callback.phone.slice(-4)} · {callback.farmer_ids.length ? `${callback.farmer_ids.length} matching farmer${callback.farmer_ids.length === 1 ? '' : 's'}` : 'No farmer matched'}</span>
                <span className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={!farmers.data} onClick={() => startCallback(callback)}>Start booking</Button>
                  <Button size="sm" variant="ghost" onClick={() => closeCallback(callback.id)}>Mark handled</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!drafts.error ? (
        <div className="grid items-start gap-5 lg:grid-cols-[20.5rem_minmax(0,1fr)]">
          <div className={clsx('flex flex-col gap-3 lg:sticky lg:top-4', selected && 'max-lg:hidden')}>
            {list.length > 1 || query ? (
              <SearchField value={query} onChange={setQuery} placeholder="Farmer, village or ID" label="Search requests" />
            ) : null}
            {!drafts.loading && !list.length ? (
              <EmptyState
                icon={Inbox}
                title="No requests waiting"
                body="New voice notes and missed-call callbacks appear here as drafts. You can also add a booking taken at the counter."
                action={<Button icon={Plus} onClick={() => addBooking()}>New booking</Button>}
              />
            ) : (
              visible.length || drafts.loading ? (
                <DraftInbox drafts={visible} loading={drafts.loading} verifiedRefs={verifiedRefs} />
              ) : (
                <NoMatches query={query} onClear={() => setQuery('')} />
              )
            )}
          </div>

          <div className={clsx(!selected && 'max-lg:hidden')}>
            {selected && farmers.data ? (
              <DraftReview
                key={selected.draft_ref}
                draft={selected}
                farmers={farmers.data}
                onFarmerAdded={(farmer) => farmers.setData((all) => [
                  ...all.filter((item) => item.farmer_id !== farmer.farmer_id), farmer,
                ])}
                onSaved={handleSaved}
                onDeleted={goNext}
                verifiedId={verifiedRefs[selected.draft_ref]}
                onVerified={handleVerified}
                onNext={list.length > 1 ? goNext : undefined}
                onBack={() => navigate('/admin/bookings')}
              />
            ) : drafts.loading || farmers.loading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-[19rem] rounded-[var(--radius-panel)]" />
                <Skeleton className="h-[22rem] rounded-[var(--radius-panel)]" />
              </div>
            ) : farmers.error ? (
              <ErrorState error={farmers.error} onRetry={farmers.reload} />
            ) : draftRef && !selected ? (
              <EmptyState icon={Inbox} title="That request isn't here any more" body="It may have been verified by someone else. Pick another from the list." />
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  )
}
