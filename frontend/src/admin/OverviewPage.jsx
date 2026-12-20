import clsx from 'clsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronDown, MapPin, Tractor, Wheat, Settings2 } from 'lucide-react'
import FieldMap from '../components/FieldMap.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { ErrorState, Panel, SegmentedControl, Skeleton } from '../components/ui.jsx'
import { useResource } from '../hooks/useResource.js'
import { api } from '../services/api.js'
import { formatRupees, greetingFor } from '../services/format.js'
import { historyBuckets, seasonOf } from '../services/moneyHistory.js'
import { useAdmin } from './AdminContext.jsx'
import MoneyChart from './MoneyChart.jsx'

const PERIODS = [
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'season', label: 'Season' },
]

function Hero({ counts, staff }) {
  const tasks = [
    { to: '/admin/bookings', n: counts?.drafts_to_review, one: 'request to check', many: 'requests to check' },
    { to: '/admin/schedule', n: counts?.queued, one: 'booking waiting for a slot', many: 'bookings waiting for a slot' },
    { to: '/admin/jobs', n: counts?.awaiting_confirmation, one: 'job awaiting the farmer’s call', many: 'jobs awaiting the farmer’s call' },
  ].filter((t) => t.n)

  return (
    <section className="relative isolate overflow-hidden rounded-[var(--radius-panel)] bg-field-900 text-white">
      <FieldMap seed={41} rings={11} pivot={{ x: 0.78, y: 0.55 }} />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(19_37_26/0.82)_0%,rgb(19_37_26/0.45)_48%,rgb(19_37_26/0)_80%)]" aria-hidden />

      <div className="relative grid gap-8 p-6 sm:p-8 lg:min-h-[21rem] lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-end">
        <div className="max-w-[36rem]">
          <h1 className="text-[2.5rem] leading-[1.02] font-light tracking-[-0.04em] sm:text-[3.5rem]">
            {greetingFor()}, {staff?.name.split(' ')[0]}.
          </h1>
          <p className="mt-3 max-w-[36ch] text-[1rem] leading-relaxed text-white/80">
            {counts == null
              ? 'Checking the yard…'
              : `${counts.in_field} ${counts.in_field === 1 ? 'machine is' : 'machines are'} working a field right now, and ${counts.scheduled_today} more ${counts.scheduled_today === 1 ? 'job starts' : 'jobs start'} today.`}
          </p>
        </div>

        <div className="glass rounded-[var(--radius-card)] p-2">
          <p className="px-3 pt-2 pb-1 text-[0.8125rem] text-white/70">Waiting on the office</p>
          {counts == null ? (
            <div className="h-28" />
          ) : tasks.length ? (
            <ul>
              {tasks.map((t) => (
                <li key={t.to}>
                  <Link to={t.to} className="press group flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-white/10">
                    <span className="tabular w-7 text-[1.625rem] leading-none font-light tracking-[-0.03em]">{t.n}</span>
                    <span className="flex-1 text-[0.875rem] leading-snug">{t.n === 1 ? t.one : t.many}</span>
                    <span className="grid size-8 place-items-center rounded-full bg-lime text-lime-ink transition-transform group-hover:rotate-45" aria-hidden>
                      <ArrowUpRight className="size-4" strokeWidth={2} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 pb-3 text-[0.875rem]">Nothing waiting. Every request is checked and scheduled.</p>
          )}
        </div>
      </div>
    </section>
  )
}

function Figure({ label, value, note, className }) {
  return (
    <div className={clsx('min-w-0', className)}>
      <p className="text-[0.8125rem] text-ink-soft">{label}</p>
      <p className="tabular mt-1 text-[2rem] leading-none font-light tracking-[-0.035em] sm:text-[2.25rem]">{value}</p>
      {note ? <p className="mt-1.5 text-[0.75rem] text-ink-faint">{note}</p> : null}
    </div>
  )
}

export default function OverviewPage() {
  const { counts, staff } = useAdmin()
  const [period, setPeriod] = useState('day')
  const report = useResource((signal) => api.moneyReport(period, { signal }), [period])
  const data = report.data

  return (
    <div className="flex flex-col gap-4">
      <Hero counts={counts} staff={staff} />

      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}

      <div className="grid min-w-0 gap-4">
        <Panel
          title="Money in"
          description={{ day: 'Last seven days', week: 'Last four weeks', season: `This ${seasonOf(historyBuckets('day').at(-1).from).name} season so far` }[period]}
          actions={<SegmentedControl label="Period" size="sm" options={PERIODS} value={period} onChange={setPeriod} />}
        >
          {!data ? (
            <Skeleton className="h-[22rem]" />
          ) : (
            <div className={clsx('transition-opacity duration-200', report.loading && 'opacity-50')}>
              <div className="mb-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                <Figure label="Billed" value={formatRupees(data.totals.billed_paise)} />
                <Figure label="Collected" value={formatRupees(data.totals.collected_paise)} />
                <Figure label="Still due" value={formatRupees(data.totals.outstanding_paise)} note="All open invoices" />
                <Figure label="Land worked" value={`${data.totals.acres_worked} ac`} />
              </div>
              <MoneyChart series={data.series} />
            </div>
          )}
        </Panel>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <VillageDues villages={data?.village_dues} />
          <Fleet machines={data?.machines} />
        </div>
      </div>
    </div>
  )
}

function VillageDues({ villages }) {
  const [expanded, setExpanded] = useState(false)
  const ranked = [...(villages ?? [])].sort((a, b) => b.outstanding_paise - a.outstanding_paise)
  const highest = ranked[0]?.outstanding_paise || 1
  const visible = expanded ? ranked : ranked.slice(0, 5)
  return (
    <Panel
      title="Dues by village"
      className="min-w-0"
      description={ranked.length ? `Outstanding across ${ranked.length} ${ranked.length === 1 ? 'village' : 'villages'}` : null}
      actions={<Link to="/admin/billing" className="flex items-center gap-1 text-sm font-semibold text-field-600 hover:underline">Open billing <ArrowUpRight size={15} /></Link>}
    >
      {!villages ? <Skeleton className="h-48" /> : !ranked.length ? (
        <p className="text-sm text-ink-soft">No money due in any village.</p>
      ) : (
        <div className="divide-y divide-line">
          {visible.map((v) => (
            <details key={v.village} className="group">
              <summary className="cursor-pointer list-none py-3 [&::-webkit-details-marker]:hidden">
                <div className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 truncate font-semibold">{v.village}</span>
                  <span className="tabular ml-auto font-semibold">{formatRupees(v.outstanding_paise)}</span>
                  <ChevronDown size={16} className="shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-soft" aria-hidden="true">
                  <div className="h-full rounded-full bg-[#c48036]" style={{ width: `${100 * v.outstanding_paise / highest}%` }} />
                </div>
              </summary>
              <ul className="mb-3 max-h-48 overflow-auto rounded-xl bg-[#faf6ee] px-3 py-2 text-[0.8125rem]">
                {v.farmers.map((farmer, index) => (
                  <li key={farmer.farmer_id ?? index} className="flex justify-between gap-3 py-1">
                    <span>{farmer.name}</span>
                    <span className="tabular">{formatRupees(farmer.outstanding_paise)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      {ranked.length > 5 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-field-100 py-2 text-sm font-semibold text-field-900 hover:bg-field-300/50">
          {expanded ? 'Show top 5' : `View all ${ranked.length} villages`}
          <ChevronDown size={15} className={expanded ? 'rotate-180' : ''} />
        </button>
      )}
    </Panel>
  )
}

function Fleet({ machines }) {
  const [expanded, setExpanded] = useState(false)
  const available = machines?.filter((m) => m.status === 'AVAILABLE').length
  const priority = { BREAKDOWN: 0, MAINTENANCE: 1, IN_USE: 2, AVAILABLE: 3 }
  const fleet = [...(machines ?? [])].sort((a, b) => priority[a.status] - priority[b.status])
  return (
    <Panel title="Machines" className="min-w-0"
      description={fleet.length ? `${available} of ${fleet.length} available` : null}
      actions={<Link to="/admin/schedule" className="flex items-center gap-1 text-sm font-semibold text-field-600 hover:underline">Schedule <ArrowUpRight size={15} /></Link>}
    >
      {!machines ? <Skeleton className="h-48" /> : !fleet.length ? (
        <p className="text-sm text-ink-soft">No machines registered.</p>
      ) : (
        <ul className="divide-y divide-line">
          {(expanded ? fleet : fleet.slice(0, 5)).map((machine) => {
            const type = (machine.type ?? machine.kind ?? '').toLowerCase()
            const Icon = type === 'harvester' ? Wheat : type === 'attachment' ? Settings2 : Tractor
            return (
              <li key={machine.machine_id} className="flex items-center gap-3 py-2.5">
                <span className={clsx('grid size-10 shrink-0 place-items-center rounded-xl', type === 'harvester' ? 'bg-amber-soft text-amber' : 'bg-field-100 text-field-800')}>
                  <Icon size={22} strokeWidth={1.7} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" title={machine.name}>{machine.name}</p>
                  <p className="flex items-center gap-1 text-xs text-ink-soft">
                    <MapPin size={12} className="shrink-0" aria-hidden />
                    <span className="truncate" title={machine.note}>{machine.note || machine.machine_id}</span>
                  </p>
                </div>
                <StatusBadge kind="machine" status={machine.status} />
              </li>
            )
          })}
        </ul>
      )}
      {fleet.length > 5 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-field-100 py-2 text-sm font-semibold text-field-900 hover:bg-field-300/50">
          {expanded ? 'Show fewer machines' : `View all ${fleet.length} machines`}
          <ChevronDown size={15} className={expanded ? 'rotate-180' : ''} />
        </button>
      )}
    </Panel>
  )
}
