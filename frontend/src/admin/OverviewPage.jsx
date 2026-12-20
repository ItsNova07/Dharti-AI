import clsx from 'clsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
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
              : `${counts.in_field} ${counts.in_field === 1 ? 'machine is' : 'machines are'} working a field right now${counts.scheduled_today == null ? '.' : ', and ' + counts.scheduled_today + ' more ' + (counts.scheduled_today === 1 ? 'job starts' : 'jobs start') + ' later today.'}`}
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

      <div className="overview-panels grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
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

        <div className="flex flex-col gap-4">
          <Panel title="Dues by village" actions={<Link to="/admin/billing" className="text-[0.8125rem] font-semibold text-field-600 underline-offset-2 hover:underline">Open billing</Link>}>
            {!data ? (
              <Skeleton className="h-32" />
            ) : data.village_dues.length ? (
              <ul className="flex flex-col">
                {data.village_dues.map((v) => (
                  <li key={v.village} className="border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">{v.village}</span>
                      <span className="tabular font-semibold">{formatRupees(v.outstanding_paise)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[0.8125rem] text-ink-soft">
                      {v.farmers?.map((f) => `${f.name} ${formatRupees(f.outstanding_paise)}`).join(', ')}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.875rem] text-ink-soft">No money due in any village.</p>
            )}
          </Panel>

          <Panel title="Machines">
            {!data ? (
              <Skeleton className="h-40" />
            ) : (
              <ul className="flex flex-col">
                {data.machines.map((m) => (
                  <li key={m.machine_id} className="flex items-center justify-between gap-3 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                    <span className="min-w-0">
                      <span className="block truncate text-[0.875rem] font-semibold">{m.name}</span>
                      <span className="block truncate text-[0.75rem] text-ink-soft">{m.note}</span>
                    </span>
                    <StatusBadge kind="machine" status={m.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
