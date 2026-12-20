import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowUpRight, Camera, CloudOff, RefreshCw, Tractor } from 'lucide-react'
import Button from '../../components/Button.jsx'
import Drawer from '../../components/Drawer.jsx'
import SearchField, { matchesSearch, NoMatches } from '../../components/SearchField.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { Detail, EmptyState, ErrorState, PageHeader, Panel, SegmentedControl, Skeleton } from '../../components/ui.jsx'
import { useResource } from '../../hooks/useResource.js'
import InvoiceForm from './InvoiceForm.jsx'
import { api, USE_MOCKS } from '../../services/api.js'
import { BOOKING_STATUS, serviceLabel } from '../../services/catalog.js'
import { formatAcres, formatDate, formatDateTime, formatMinutes, formatRelative, formatTime } from '../../services/format.js'

const EMPTY = []
const STAGES = ['SCHEDULED', 'IN_PROGRESS', 'AWAITING_CONFIRMATION', 'COMPLETED']

const FILTERS = [
  { value: 'active', label: 'Open', match: (j) => j.status === 'SCHEDULED' || j.status === 'IN_PROGRESS' },
  { value: 'confirm', label: 'Awaiting call', match: (j) => j.status === 'AWAITING_CONFIRMATION' },
  { value: 'done', label: 'Completed', match: (j) => j.status === 'COMPLETED' },
  { value: 'all', label: 'All', match: () => true },
]

/** Segmented progress line (the reference's NPK bars), one segment per stage. */
function StageTrack({ status, className }) {
  const reached = STAGES.indexOf(status)
  return (
    <div className={clsx('flex gap-1', className)} aria-label={`Stage ${reached + 1} of ${STAGES.length}: ${BOOKING_STATUS[status]?.label}`}>
      {STAGES.map((s, i) => (
        <span
          key={s}
          className={clsx(
            'h-1 flex-1 rounded-full transition-colors duration-500',
            i < reached ? 'bg-field-600' : i === reached ? (status === 'COMPLETED' ? 'bg-field-600' : 'bg-ink') : 'bg-line',
          )}
        />
      ))}
    </div>
  )
}

/** Meter hours worked minus approved stuck time, in minutes. Server bills the final figure. */
export function billableMinutes(job) {
  if (job.meter_start == null || job.meter_end == null) return null
  const worked = Math.round((job.meter_end - job.meter_start) * 60)
  return worked - (job.excluded_minutes ?? (job.stuck_approved ? job.stuck_minutes : 0))
}

function SyncNote({ job }) {
  if (job.pending_events) {
    return (
      <span className="inline-flex items-center gap-1 text-amber">
        <CloudOff className="size-3.5" aria-hidden /> {job.pending_events} updates waiting on the phone
      </span>
    )
  }
  if (job.last_sync_at) return <span>Synced {formatRelative(job.last_sync_at)}</span>
  if (job.status === 'SCHEDULED') return <span>Not started</span>
  if (job.status === 'IN_PROGRESS') return <span>Work started</span>
  return <span>Work finished{job.finished_at ? ` ${formatDateTime(job.finished_at)}` : ''}</span>
}

function JobRow({ job, onOpen }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="press group grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 rounded-[var(--radius-card)] p-4 text-left hover:bg-inset sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center"
      >
        <div className="min-w-0">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{job.farmer_name}</span>
            <span className="text-[0.8125rem] text-ink-faint">{job.job_id}</span>
          </p>
          <p className="truncate text-[0.875rem] text-ink-soft">
            {serviceLabel(job.service)}, {formatAcres(job.area_acres)} in {job.village}
          </p>
        </div>
        <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
          <div className="flex items-center justify-between gap-2 text-[0.8125rem]">
            <span className="tabular">
              {formatDate(job.scheduled_start)}, {formatTime(job.scheduled_start)} to {formatTime(job.scheduled_end)}
            </span>
          </div>
          <StageTrack status={job.status} className="mt-2" />
          <p className="mt-1.5 truncate text-[0.75rem] text-ink-soft">
            {job.operator_name}, {job.machine_ids.join(' + ')}. <SyncNote job={job} />
          </p>
        </div>
        <div className="flex items-center gap-3 justify-self-end">
          <StatusBadge status={job.status} />
          <span className="hidden size-9 place-items-center rounded-full bg-lime text-lime-ink transition-transform group-hover:rotate-45 sm:grid" aria-hidden>
            <ArrowUpRight className="size-4" strokeWidth={2} />
          </span>
        </div>
      </button>
    </li>
  )
}

function JobDetail({ job }) {
  const billable = billableMinutes(job)
  return (
    <div className="flex flex-col gap-6">
      <StageTrack status={job.status} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
        <Detail label="Service">{serviceLabel(job.service)}</Detail>
        <Detail label="Area">{formatAcres(job.area_acres)}</Detail>
        <Detail label="Operator">{job.operator_name}</Detail>
        <Detail label="Machines">{job.machine_names.join(', ')}</Detail>
        <Detail label="Slot" className="col-span-2">
          {formatDateTime(job.scheduled_start)} to {formatTime(job.scheduled_end)}
        </Detail>
      </dl>

      <section>
        <h3 className="mb-2 text-[0.9375rem] font-semibold">Meter and time</h3>
        <div className="grid grid-cols-3 overflow-hidden rounded-[var(--radius-card)] bg-inset">
          {[
            ['Start', job.meter_start != null ? `${job.meter_start} h` : '—'],
            ['End', job.meter_end != null ? `${job.meter_end} h` : '—'],
            ['Billable', billable != null ? formatMinutes(billable) : '—'],
          ].map(([label, value], i) => (
            <div key={label} className={clsx('p-3.5', i && 'border-l border-line')}>
              <p className="text-[0.75rem] text-ink-soft">{label}</p>
              <p className="tabular text-[1.375rem] font-light tracking-[-0.02em]">{value}</p>
            </div>
          ))}
        </div>
        {job.stuck_minutes ? (
          <p className="mt-2.5 rounded-2xl bg-sand-soft px-3.5 py-2.5 text-[0.8125rem] leading-snug text-sand">
            {formatMinutes(job.stuck_minutes)} stuck recorded by the operator
            {job.stuck_reason ? `: ${job.stuck_reason.toLowerCase()}` : ''}.{' '}
            {job.stuck_approved == null
              ? 'Not deducted yet. It comes off the bill only once an admin approves it.'
              : job.stuck_approved
                ? 'Approved, so it is deducted from the bill.'
                : 'Not approved, so it is billed.'}
          </p>
        ) : null}
      </section>

      <section>
        <h3 className="mb-2 text-[0.9375rem] font-semibold">Field record</h3>
        <p className="flex items-center gap-2 text-[0.875rem] text-ink-soft">
          <Camera className="size-4" strokeWidth={1.7} aria-hidden />
          {job.photos ? `${job.photos} ${job.photos === 1 ? 'photo' : 'photos'} uploaded` : 'No photos yet'}
        </p>
        <p className="mt-1 text-[0.875rem] text-ink-soft">
          <SyncNote job={job} />
        </p>
      </section>

      <section>
        <h3 className="mb-3 text-[0.9375rem] font-semibold">History</h3>
        <ol className="relative flex flex-col gap-4 pl-5 before:absolute before:top-1.5 before:bottom-1.5 before:left-[0.3125rem] before:w-px before:bg-line">
          {job.timeline.map((t) => (
            <li key={t.status} className="relative">
              <span className="absolute top-1.5 -left-5 size-2.5 rounded-full bg-field-600 ring-4 ring-surface" aria-hidden />
              <p className="text-[0.875rem] font-semibold">{BOOKING_STATUS[t.status]?.label}</p>
              <p className="tabular text-[0.8125rem] text-ink-soft">{formatDateTime(t.at)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

export default function JobsPage() {
  const { jobId } = useParams()
  const navigate = useNavigate()
  const jobs = useResource((signal) => api.listJobs({ signal }), [])
  const [filter, setFilter] = useState('active')
  const [query, setQuery] = useState('')

  const list = jobs.data ?? EMPTY
  const searched = useMemo(
    () => list.filter((j) => matchesSearch(query, [j.farmer_name, j.village, j.job_id, j.booking_id, j.operator_name, serviceLabel(j.service), ...j.machine_ids])),
    [list, query],
  )
  const visible = useMemo(() => searched.filter(FILTERS.find((f) => f.value === filter).match), [searched, filter])
  const options = FILTERS.map((f) => ({ ...f, count: jobs.data ? searched.filter(f.match).length : null }))
  const open = list.find((j) => j.job_id === jobId)

  // A link straight to a job (e.g. from the schedule) should show it in the list behind the drawer.
  useEffect(() => {
    if (open && !FILTERS.find((f) => f.value === filter).match(open)) {
      setFilter(FILTERS.find((f) => f.value !== 'all' && f.match(open))?.value ?? 'all')
    }
  }, [open, filter])

  return (
    <>
      <PageHeader
        title="Field jobs"
        description="What the operators are doing, as their phones report it. Updates recorded offline appear once the phone reconnects."
        actions={
          <Button variant="outline" icon={RefreshCw} onClick={() => jobs.reload({ quiet: true })}>
            Refresh
          </Button>
        }
      />
      <Panel
        actions={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
            <SearchField value={query} onChange={setQuery} placeholder="Farmer, operator, machine or ID" label="Search jobs" className="sm:w-64" />
            <SegmentedControl label="Show jobs" options={options} value={filter} onChange={setFilter} className="w-fit max-w-full overflow-x-auto" />
          </div>
        }
        bodyClassName="px-2 pb-2 pt-3 sm:px-2 sm:pb-2"
      >
        {jobs.error ? (
          <div className="p-3"><ErrorState error={jobs.error} onRetry={jobs.reload} /></div>
        ) : jobs.loading ? (
          <div className="flex flex-col gap-2 p-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        ) : visible.length ? (
          <ul className="flex flex-col">
            {visible.map((j) => (
              <JobRow key={j.job_id} job={j} onOpen={() => navigate(`/admin/jobs/${j.job_id}`)} />
            ))}
          </ul>
        ) : query ? (
          <NoMatches query={query} onClear={() => setQuery('')} />
        ) : (
          <EmptyState icon={Tractor} title="No jobs here" body="Approved slots become jobs on the operator's phone." />
        )}
      </Panel>

      <Drawer
        open={Boolean(open)}
        onClose={() => navigate('/admin/jobs')}
        title={open ? open.farmer_name : ''}
        subtitle={open ? `${open.job_id}, ${open.village}` : ''}
      >
        {open ? <><JobDetail job={open} />{!USE_MOCKS && open.status === 'COMPLETED' && <InvoiceForm job={open} />}</> : null}
      </Drawer>
    </>
  )
}
