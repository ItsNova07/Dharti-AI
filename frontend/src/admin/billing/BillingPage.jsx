import clsx from 'clsx'
import { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Check, Receipt } from 'lucide-react'
import Button from '../../components/Button.jsx'
import Drawer from '../../components/Drawer.jsx'
import SearchField, { matchesSearch, NoMatches } from '../../components/SearchField.jsx'
import { FormField, UnitInput } from '../../components/Form.jsx'
import StatusBadge from '../../components/StatusBadge.jsx'
import { EmptyState, ErrorState, PageHeader, Panel, SegmentedControl, Skeleton } from '../../components/ui.jsx'
import { useToast } from '../../components/Toast.jsx'
import { useResource } from '../../hooks/useResource.js'
import KhataPanel from './KhataPanel.jsx'
import { USE_MOCKS, api, newClientEventId } from '../../services/api.js'
import { PAYMENT_MODES, serviceLabel } from '../../services/catalog.js'
import { formatDate, formatDateTime, formatRupees, rupeesToPaise } from '../../services/format.js'
import { useAdmin } from '../AdminContext.jsx'

const EMPTY = []
const FILTERS = [
  { value: 'due', label: 'Money due', match: (i) => i.status !== 'PAID' },
  { value: 'PAID', label: 'Paid', match: (i) => i.status === 'PAID' },
  { value: 'all', label: 'All', match: () => true },
]

function PaidBar({ invoice, className }) {
  const pct = invoice.total_paise === 0 ? 100 : Math.min(100, Math.round((invoice.paid_paise / invoice.total_paise) * 100))
  return (
    <div className={clsx('h-1.5 overflow-hidden rounded-full bg-line', className)} role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Share paid">
      <div className="h-full rounded-full bg-field-600 transition-[width] duration-700 ease-[var(--ease-out-soft)]" style={{ width: `${pct}%` }} />
    </div>
  )
}

function PaymentForm({ invoice, onPaid }) {
  const toast = useToast()
  const balance = invoice.total_paise - invoice.paid_paise
  const [amount, setAmount] = useState(String(balance / 100))
  const [mode, setMode] = useState('CASH')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  // One id per payment attempt: a retry after a dropped connection is recorded once.
  const eventId = useRef(newClientEventId())

  async function submit(e) {
    e.preventDefault()
    const paise = rupeesToPaise(amount)
    if (paise == null || paise <= 0) return setError('Enter an amount in rupees, like 1000 or 1000.50.')
    if (paise > balance) return setError(`That's more than the ${formatRupees(balance)} still due.`)
    setSaving(true)
    setError(null)
    try {
      const updated = await api.recordPayment({ invoice_id: invoice.invoice_id, amount_paise: paise, mode, client_event_id: eventId.current }, invoice)
      eventId.current = newClientEventId()
      toast.show({
        tone: 'success',
        title: 'Payment recorded',
        body: updated.status === 'PAID' ? `${invoice.invoice_id} is fully paid.` : `${formatRupees(updated.total_paise - updated.paid_paise)} still due on ${invoice.invoice_id}.`,
      })
      onPaid(updated)
    } catch (err) {
      setError(err.fieldErrors?.amount_paise ?? err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label="Amount received" error={error} hint={`${formatRupees(balance)} still due`}>
        {(p) => (
          <UnitInput
            {...p}
            prefix="₹"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value)
              setError(null)
            }}
          />
        )}
      </FormField>
      <div className="flex flex-col gap-1.5">
        <span className="text-[0.8125rem] font-semibold">Paid by</span>
        <SegmentedControl label="Payment mode" options={PAYMENT_MODES} value={mode} onChange={setMode} className="w-fit" />
      </div>
      <Button type="submit" variant="affirm" icon={Check} loading={saving} className="w-full sm:w-auto sm:self-end">
        Record payment
      </Button>
    </form>
  )
}

function InvoiceDetail({ invoice, onPaid }) {
  const balance = invoice.total_paise - invoice.paid_paise
  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-[var(--radius-card)] bg-inset p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[0.75rem] text-ink-soft">{balance ? 'Still due' : 'Fully paid'}</p>
            <p className="tabular text-[2.25rem] leading-none font-light tracking-[-0.035em]">{formatRupees(balance || invoice.total_paise)}</p>
          </div>
          <StatusBadge kind="payment" status={invoice.status} />
        </div>
        <PaidBar invoice={invoice} className="mt-4" />
        <p className="tabular mt-2 text-[0.8125rem] text-ink-soft">
          {formatRupees(invoice.paid_paise)} paid of {formatRupees(invoice.total_paise)}
        </p>
      </div>

      <section>
        <h3 className="mb-2 text-[0.9375rem] font-semibold">Bill</h3>
        <dl className="flex flex-col text-[0.875rem]">
          {invoice.lines.map((l) => (
            <div key={l.description} className="flex justify-between gap-4 border-b border-line py-2">
              <dt>{l.description}</dt>
              <dd className="tabular">{formatRupees(l.amount_paise)}</dd>
            </div>
          ))}
          {invoice.discount_paise ? (
            <div className="flex justify-between gap-4 border-b border-line py-2 text-ink-soft">
              <dt>Discount{invoice.discount_approved_by ? `, approved by ${invoice.discount_approved_by.toLowerCase()}` : ''}</dt>
              <dd className="tabular">−{formatRupees(invoice.discount_paise)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 py-2 font-semibold">
            <dt>Total</dt>
            <dd className="tabular">{formatRupees(invoice.total_paise)}</dd>
          </div>
        </dl>
      </section>

      {invoice.payments.length ? (
        <section>
          <h3 className="mb-2 text-[0.9375rem] font-semibold">Payments</h3>
          <ul className="flex flex-col text-[0.875rem]">
            {invoice.payments.map((p) => (
              <li key={p.payment_id} className="flex justify-between gap-4 border-b border-line py-2 last:border-b-0">
                <span>
                  {PAYMENT_MODES.find((m) => m.value === p.mode)?.label ?? p.mode}
                  <span className="text-ink-soft">, {formatDateTime(p.at)}</span>
                </span>
                <span className="tabular">{formatRupees(p.amount_paise)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {balance ? (
        <section>
          <h3 className="mb-3 text-[0.9375rem] font-semibold">Record a payment</h3>
          <PaymentForm key={invoice.paid_paise} invoice={invoice} onPaid={onPaid} />
        </section>
      ) : null}
    </div>
  )
}

export default function BillingPage() {
  const { refreshCounts } = useAdmin()
  const invoices = useResource((signal) => api.listInvoices({ signal }), [])
  const [filter, setFilter] = useState('due')
  const [openId, setOpenId] = useState(null)
  const [query, setQuery] = useState('')

  const list = invoices.data ?? EMPTY
  const searched = useMemo(
    () => list.filter((i) => matchesSearch(query, [i.farmer_name, i.village, i.invoice_id, i.job_id, serviceLabel(i.service)])),
    [list, query],
  )
  const visible = useMemo(() => searched.filter(FILTERS.find((f) => f.value === filter).match), [searched, filter])
  const open = list.find((i) => i.invoice_id === openId)
  const totalDue = list.reduce((s, i) => s + i.total_paise - i.paid_paise, 0)

  const handlePaid = (updated) => {
    invoices.setData((all) => all.map((i) => (i.invoice_id === updated.invoice_id ? { ...i, ...updated, farmer_name: i.farmer_name, village: i.village, service: i.service } : i)))
    refreshCounts()
  }

  return (
    <>
      <PageHeader
        title="Billing and dues"
        description="Invoices are issued once a farmer confirms the work. Rates and discounts are set by the office, never by operators."
        actions={
          invoices.data ? (
            <div className="text-right">
              <p className="text-[0.75rem] text-ink-soft">Outstanding across all farmers</p>
              <p className="tabular text-[1.75rem] leading-tight font-light tracking-[-0.03em]">{formatRupees(totalDue)}</p>
            </div>
          ) : null
        }
      />

      <Panel
        actions={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
            <SearchField value={query} onChange={setQuery} placeholder="Farmer, village or invoice" label="Search invoices" className="sm:w-64" />
            <SegmentedControl label="Show invoices" options={FILTERS.map((f) => ({ ...f, count: invoices.data ? searched.filter(f.match).length : null }))} value={filter} onChange={setFilter} className="w-fit" />
          </div>
        }
        bodyClassName="px-2 pb-2 pt-3 sm:px-2 sm:pb-2"
      >
        {invoices.error ? (
          <div className="p-3"><ErrorState error={invoices.error} onRetry={invoices.reload} /></div>
        ) : invoices.loading ? (
          <div className="flex flex-col gap-2 p-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : visible.length ? (
          <ul className="flex flex-col">
            <li className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7rem_7rem_8rem_2.25rem] gap-4 px-4 pb-2 text-[0.75rem] text-ink-soft md:grid">
              <span>Farmer</span>
              <span>Paid so far</span>
              <span className="text-right">Total</span>
              <span className="text-right">Due</span>
              <span>Status</span>
              <span />
            </li>
            {visible.map((inv) => (
              <li key={inv.invoice_id}>
                <button
                  type="button"
                  onClick={() => setOpenId(inv.invoice_id)}
                  className="press group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-[var(--radius-card)] p-4 text-left hover:bg-inset md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7rem_7rem_8rem_2.25rem]"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{inv.farmer_name}</span>
                    <span className="block truncate text-[0.8125rem] text-ink-soft">
                      {inv.invoice_id}, {serviceLabel(inv.service)}, {inv.village}, {formatDate(inv.issued_at)}
                    </span>
                  </span>
                  <PaidBar invoice={inv} className="col-span-2 md:col-span-1" />
                  <span className="tabular hidden text-right text-[0.875rem] text-ink-soft md:block">{formatRupees(inv.total_paise)}</span>
                  <span className="tabular row-start-1 text-right text-[1rem] font-semibold md:row-start-auto">{formatRupees(inv.total_paise - inv.paid_paise)}</span>
                  <span className="max-md:hidden"><StatusBadge kind="payment" status={inv.status} /></span>
                  <span className="hidden size-9 place-items-center rounded-full bg-lime text-lime-ink transition-transform group-hover:rotate-45 md:grid" aria-hidden>
                    <ArrowUpRight className="size-4" strokeWidth={2} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : query ? (
          <NoMatches query={query} onClear={() => setQuery('')} />
        ) : (
          <EmptyState icon={Receipt} title={filter === 'due' ? 'No money due' : 'No invoices here'} body={filter === 'due' ? 'Every issued invoice has been paid in full.' : undefined} />
        )}
      </Panel>

      {!USE_MOCKS && <KhataPanel />}
      <Drawer
        open={Boolean(open)}
        onClose={() => setOpenId(null)}
        title={open?.farmer_name ?? ''}
        subtitle={open ? `${open.invoice_id} for job ${open.job_id}, ${open.village}` : ''}
      >
        {open ? <InvoiceDetail invoice={open} onPaid={handlePaid} /> : null}
      </Drawer>
    </>
  )
}
