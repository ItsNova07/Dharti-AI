import { useState } from 'react'
import { ErrorState, Panel } from '../../components/ui.jsx'
import { useResource } from '../../hooks/useResource.js'
import { api } from '../../services/api.js'
import { formatDateTime, formatRupees } from '../../services/format.js'

export default function KhataPanel() {
  const [village, setVillage] = useState('')
  const [farmer, setFarmer] = useState('')
  const dues = useResource((signal) => api.listDues({ signal }))
  const ledger = useResource((signal) => farmer ? api.farmerKhata(farmer, { signal }) : Promise.resolve(null), [farmer])
  const villages = [...new Set((dues.data ?? []).map((item) => item.village))].sort()

  return (
    <Panel title="Village-wise khata" className="mt-5">
      {dues.error ? <ErrorState error={dues.error} onRetry={dues.reload} /> : dues.loading ? <p>Loading dues…</p> : <>
        <label className="text-sm">Village <select value={village} onChange={(event) => { setVillage(event.target.value); setFarmer('') }}>
          <option value="">All villages</option>
          {villages.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        {dues.data.length ? <ul className="mt-2 divide-y divide-line">
          {dues.data.filter((item) => !village || item.village === village).map((item) => (
            <li key={item.farmer_id}><button type="button" className="flex w-full justify-between gap-3 py-2 text-left hover:underline" onClick={() => setFarmer(item.farmer_id)}>
              <span>{item.name} · {item.village}</span><span>{formatRupees(item.outstanding_paise)}</span>
            </button></li>
          ))}
        </ul> : <p className="mt-2 text-sm text-ink-soft">No outstanding dues.</p>}
      </>}
      {farmer && (ledger.error ? <ErrorState error={ledger.error} onRetry={ledger.reload} /> : ledger.loading || ledger.data?.farmer_id !== farmer ? <p>Loading ledger…</p> : <div className="mt-4">
        <h3 className="font-semibold">{ledger.data.name} · {formatRupees(ledger.data.balance_paise)} due</h3>
        <ul>{ledger.data.entries.map((entry) => <li key={entry.reference_id} className="py-1 text-sm">
          {formatDateTime(entry.at)} · {entry.kind} · {formatRupees(entry.amount_paise)} · Balance {formatRupees(entry.balance_paise)}
        </li>)}</ul>
      </div>)}
    </Panel>
  )
}
