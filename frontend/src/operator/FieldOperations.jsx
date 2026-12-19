import React, { useState } from 'react'
import { api } from '../services/api.js'
import { useResource } from '../hooks/useResource.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { newClientEventId } from '../services/api.js'
import './operator.css'
import PhotoReader from './PhotoReader.jsx'

const text = (key, label) => ({ key, label, type: 'text' })
const num = (key, label) => ({ key, label, type: 'number' })
const date = (key, label) => ({ key, label, type: 'datetime-local' })
const machine = text('machine_id', 'Machine ID')
const actions = {
  fuel: { label: 'Record fuel', fields: [machine, text('booking_id', 'Booking ID (optional)'), num('litres', 'Litres'), num('cost', 'Cost (₹)'), date('filled_at', 'Filled at'), text('notes', 'Notes')], send: api.addFuel },
  breakdown: { label: 'Report breakdown', fields: [machine, text('reason', 'Reason')], send: api.reportBreakdown },
  service: { label: 'Schedule maintenance', office: true, fields: [machine, date('starts_at', 'Start'), date('ends_at', 'End'), text('reason', 'Reason')], send: api.scheduleService },
  tool: { label: 'Add tool', office: true, fields: [text('id', 'Tool ID'), text('name', 'Name'), num('rate', 'Daily rate (₹)'), num('deposit', 'Deposit (₹)')], send: api.addTool },
  checkout: { label: 'Check out tool', office: true, fields: [text('tool_id', 'Tool ID'), text('farmer_id', 'Farmer ID'), date('checked_out_at', 'Checked out'), date('due_at', 'Due at'), text('condition', 'Condition')], send: api.checkoutTool },
  return: { label: 'Return tool', office: true, fields: [text('rental_id', 'Rental ID'), date('returned_at', 'Returned at'), text('condition', 'Condition'), num('damage', 'Damage (₹)'), num('paid', 'Rental paid (₹)')], send: api.returnTool }
}

export default function FieldOperations({ office = false }) {
  const [action, setAction] = useState('fuel')
  const [values, setValues] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [eventId, setEventId] = useState(newClientEventId)
  const history = useResource(signal => office ? Promise.all([
    api.fuelHistory({ signal }), api.maintenance({ signal }), api.tools({ signal }), api.rentals({ signal })
  ]) : Promise.resolve([]), [office])
  const [hours, setHours] = useState('')
  const [historyRates, setHistoryRates] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const config = actions[action]
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      const body = {}
      for (const field of config.fields) {
        const value = values[field.key] ?? ''
        if (field.type === 'datetime-local') body[field.key] = new Date(value + '+05:30').toISOString()
        else if (['cost', 'rate', 'deposit', 'damage', 'paid'].includes(field.key)) {
          const key = { cost: 'cost_paise', rate: 'daily_rate_paise', deposit: 'deposit_paise', damage: 'damage_paise', paid: 'rental_paid_paise' }[field.key]
          body[key] = Math.round(Number(value) * 100)
        } else body[field.key] = field.type === 'number' ? Number(value) : value
      }
      if (action === 'fuel') {
        if (!body.booking_id) delete body.booking_id
        body.event_id = eventId
        if (analysis) body.notes = [body.notes, analysis.review ? 'Fuel anomaly: investigate' : 'Fuel rate reviewed', JSON.stringify(analysis)].filter(Boolean).join(' · ')
      }
      if (action === 'return') {
        const id = body.rental_id
        delete body.rental_id
        await config.send(id, body)
      } else await config.send(body)
      setNotice('Saved successfully.')
      setValues({})
      setAnalysis(null)
      setEventId(newClientEventId())
      history.reload({ quiet: true })
    } catch (error) { setNotice(error.message || 'Could not save.') }
    finally { setBusy(false) }
  }
  return <section className="work-panel">
    <h1>Field operations</h1>
    <label>Operation <select value={action} onChange={e => { setAction(e.target.value); setValues({}); setNotice(''); setEventId(newClientEventId()) }}>
      {Object.entries(actions).filter(([, a]) => office || !a.office).map(([key, a]) => <option key={key} value={key}>{a.label}</option>)}
    </select></label>
    {action === 'fuel' && <section>
      <PhotoReader kind="receipt" onAccept={f => setValues(v => ({ ...v,
        litres: f.litres ?? v.litres, cost: f.total_inr ?? v.cost,
        notes: [v.notes, f.vendor, f.purchase_date].filter(Boolean).join(' · ')
      }))}/>
      <label>Operating hours <input type="number" min="0.01" step="any" value={hours} onChange={e => setHours(e.target.value)}/></label>
      <label>Previous litres per hour (at least five, comma separated)
        <input value={historyRates} onChange={e => setHistoryRates(e.target.value)}/></label>
      <button type="button" onClick={async () => {
        try {
          const result = await api.fuelAnalysis({ litres: Number(values.litres), hours: Number(hours),
            previous_litres_per_hour: historyRates.split(',').map(x => Number(x.trim())) })
          setAnalysis(result); setNotice(result.review ? 'Unusual consumption. Investigate this reading.' : 'Fuel rate within threshold.')
        } catch (error) { setNotice(error.message) }
      }}>Check fuel rate</button>
    </section>}
    <form onSubmit={submit}>
      {config.fields.map(field => <div className="work-field" key={field.key}>
        <label htmlFor={field.key}>{field.label}</label>
        <input id={field.key} type={field.type} min={field.type === 'number' ? 0 : undefined}
          step={field.type === 'number' ? 'any' : undefined} required={!['notes', 'booking_id'].includes(field.key)}
          value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: e.target.value })}/>
      </div>)}
      <button className="open-job" disabled={busy}>{busy ? 'Saving…' : config.label}</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {office && <div><h2>Operation records</h2>
      {history.error && <p role="alert">Could not load records.</p>}
      {history.data?.map((rows, i) => <section key={i}><h3>{['Fuel', 'Maintenance', 'Tools', 'Rentals'][i]}</h3>
        {rows.length ? rows.map(row => <p key={row.id}>{Object.entries(row).map(([k,v]) => `${k}: ${v ?? '—'}`).join(' · ')}</p>) : <p>No records.</p>}
      </section>)}
    </div>}
  </section>
}
