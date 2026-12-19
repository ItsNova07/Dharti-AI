import React, { useState } from 'react'
import { api } from '../services/api.js'

export default function RecoveryPanel() {
  const [day, setDay] = useState('')
  const [result, setResult] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [machine, setMachine] = useState('')
  async function run(action) {
    setBusy(true)
    try { await action() } catch (error) { setNotice(error.message) }
    finally { setBusy(false) }
  }
  return <section className="work-panel"><h2>Breakdown recovery</h2>
    <form onSubmit={e => { e.preventDefault(); run(async () => {
      setResult(await api.recover({ day, mode: 'demo' })); setNotice('Review proposals before confirming.')
    }) }}>
      <label>Recovery day <input type="date" required value={day} onChange={e => setDay(e.target.value)}/></label>
      <button disabled={busy}>Get replacement proposals</button>
    </form>
    {result?.proposals.map(p => <article key={p.booking_id}>
      <p>{p.booking_id} · {p.machine_id} · {p.operator_id} · {p.starts_at}</p>
      <button disabled={busy} onClick={() => run(async () => {
        await api.confirmSchedule(p); setResult(r => ({ ...r, proposals: r.proposals.filter(x => x.booking_id !== p.booking_id) }))
        setNotice('Replacement confirmed.')
      })}>Confirm replacement</button>
    </article>)}
    {result?.deferred.map(p => <p key={p.booking_id}>{p.booking_id} · Deferred: {p.reason}</p>)}
    <form onSubmit={e => { e.preventDefault(); run(async () => {
      await api.returnToService(machine); setNotice('Machine returned to service.'); setMachine('')
    }) }}><label>Machine ID <input required value={machine} onChange={e => setMachine(e.target.value)}/></label>
      <button disabled={busy}>Return machine to service</button></form>
    {notice && <p role="status">{notice}</p>}
  </section>
}
