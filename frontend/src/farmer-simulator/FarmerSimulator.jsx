import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, newClientEventId } from '../services/api.js'
import { useResource } from '../hooks/useResource.js'
import { useAuth } from '../auth/AuthContext.jsx'
import '../operator/operator.css'

export default function FarmerSimulator() {
  const { user } = useAuth()
  const data = useResource(signal => user && ['staff','admin'].includes(user.role)
    ? Promise.all([api.listFarmers({ signal }), api.listJobs({ signal }), api.sms({ signal })])
    : Promise.resolve([[], [], []]), [user?.email])
  const [farmerId, setFarmerId] = useState('')
  const [jobId, setJobId] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [audio, setAudio] = useState(null)
  const [voiceResult, setVoiceResult] = useState(null)
  const [callId, setCallId] = useState(newClientEventId)
  const [farmers, jobs, messages] = data.data || [[], [], []]
  const farmer = farmers.find(f => f.id === farmerId)
  const pending = jobs.filter(j => j.farmer_id === farmerId && j.status === 'AWAITING_CONFIRMATION')
  async function run(action) {
    setBusy(true); setNotice('')
    try { await action(); await data.reload({ quiet: true }) }
    catch (error) { setNotice(error.message) }
    finally { setBusy(false) }
  }
  if (!user || !['staff','admin'].includes(user.role)) return <main className="work-panel">
    <h1>Farmer phone simulator</h1><p>Office sign-in is required to connect the simulator to shared records.</p><a href="/login?next=%2Fsimulator">Office sign in</a>
  </main>
  return <main className="operator-shell member4-workspace"><section className="operator-content">
    <Link to="/admin/bookings">Back to booking requests</Link>
    <h1>Farmer phone simulator</h1><p>Simulated calls and messages using shared records.</p>
    {data.error && <p role="alert">{data.error.message}</p>}
    <label>Farmer <select value={farmerId} onChange={e => { setFarmerId(e.target.value); setJobId(''); setCallId(newClientEventId()) }}>
      <option value="">Select farmer</option>{farmers.map(f => <option key={f.id} value={f.id}>{f.name} · {f.village}</option>)}
    </select></label>
    <button disabled={!farmer || busy} onClick={() => run(async () => {
      await api.callback({ phone: farmer.phone, client_event_id: callId })
      setNotice('Callback requested.'); setCallId(newClientEventId())
    })}>Simulate missed call</button>
    <section><h2>Hindi voice booking</h2><input type="file" accept="audio/*" onChange={e => setAudio(e.target.files?.[0])}/>
      <button disabled={!audio || busy} onClick={() => run(async () => {
        const result = await api.voiceBooking(audio)
        const saved = await api.createBooking({ ...result.draft, draft_ref: `VOICE-${Date.now().toString(36).toUpperCase()}`, source: 'VOICE_NOTE' })
        setVoiceResult({ ...result, saved_booking_id: saved.id })
        setNotice(`Voice request saved for office review as ${saved.id}.`)
      })}>Read voice message</button>
      {voiceResult && <pre>{JSON.stringify(voiceResult, null, 2)}</pre>}
    </section>
    <section><h2>Confirm completed work</h2>
      <select value={jobId} onChange={e => setJobId(e.target.value)}><option value="">Select pending job</option>
        {pending.map(j => <option key={j.job_id} value={j.job_id}>{j.job_id} · {j.service}</option>)}
      </select>
      <button disabled={!jobId || busy} onClick={() => run(async () => {
        await api.farmerConfirm({ farmer_id: farmerId, job_id: jobId })
        setJobId(''); setNotice('Farmer completion confirmation recorded.')
      })}>Simulate work confirmation</button>
    </section>
    {notice && <p role="status">{notice}</p>}
    <h2>Messages</h2>
    {messages.filter(m => !farmer || m.phone === farmer.phone).map(m => <article key={m.id}><p>{m.body}</p><small>{m.created_at}</small></article>)}
  </section></main>
}
