import React, { useState } from 'react'
import { api } from '../services/api.js'
import { useResource } from '../hooks/useResource.js'
import RecoveryPanel from './RecoveryPanel.jsx'
import { formatJobTime } from '../operator/jobs.js'
import FieldOperations from '../operator/FieldOperations.jsx'

export default function FieldReportsPage() {
  const reports = useResource(signal => api.fieldReports({ signal }), [])
  const [values, setValues] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (id, key, value) => setValues(p => ({ ...p, [id]: { ...p[id], [key]: value } }))
  async function act(report, action) {
    const v = values[report.booking_id] || {}
    setBusy(true)
    try {
      if (action === 'review') await api.reviewReport(report.booking_id, { reason: v.reason })
      else if (action === 'measure') await api.enterMeasurements(report.booking_id, {
        meter_start: v.meter_start, meter_end: v.meter_end, area_acres: v.area_acres
      })
      else if (action === 'invoice') await api.issueInvoice(report.booking_id, {
        approved_excluded_minutes: Number(v.excluded || 0),
        discount_paise: Math.round(Number(v.discount || 0) * 100),
        discount_reason: v.reason || null
      })
      else await api.confirmWork(report.booking_id)
      setNotice('Office update saved.');
      await reports.reload({ quiet: true })
    } catch (error) { setNotice(error.message) }
    finally { setBusy(false) }
  }
  const jobs = useResource(signal => api.listJobs({ signal }), [])
  async function perform(report, action) {
    await act(report, action)
    await jobs.reload({ quiet: true })
  }
  return <main className="member4-workspace">
    <section className="work-panel"><h1>Field reports</h1>
      {notice && <p role="status">{notice}</p>}
      {reports.error && <p role="alert">Could not load reports.</p>}
      {reports.data?.map(report => {
        const job = jobs.data?.find(j => j.job_id === report.booking_id)
        const v = values[report.booking_id] || {}
        return <article className="job-card" key={report.booking_id}>
          <h2>{report.booking_id}</h2><p>{report.outcome} · {job?.status}</p>
          <p>{formatJobTime(report.starts_at)} to {formatJobTime(report.ends_at)} · {report.stuck_minutes} stuck minutes</p>
          <p>{report.notes}</p>{report.photo && <img className="photo-preview" src={report.photo} alt="Field evidence"/>}
          {report.outcome === 'NEEDS_REVIEW' && job?.status === 'IN_PROGRESS' && <form onSubmit={e => { e.preventDefault(); perform(report, 'review') }}>
            <label>Review reason <input required value={v.reason || ''} onChange={e => update(report.booking_id, 'reason', e.target.value)}/></label>
            <button disabled={busy}>Resolve discrepancy</button>
          </form>}
          {report.outcome === 'VERIFIED' && job?.status === 'IN_PROGRESS' && <form onSubmit={e => { e.preventDefault(); perform(report, 'measure') }}>
            {['meter_start', 'meter_end', 'area_acres'].map(key => <label key={key}>{key.replaceAll('_', ' ')}
              <input type="number" min="0" step="0.01" required value={v[key] || ''} onChange={e => update(report.booking_id, key, e.target.value)}/></label>)}
            <button disabled={busy}>Save actual measurements</button>
          </form>}
          {job?.status === 'COMPLETED' && job.excluded_minutes == null && <form onSubmit={e => { e.preventDefault(); perform(report, 'invoice') }}>
            {['excluded', 'discount', 'reason'].map(key => <label key={key}>{({ excluded: 'Approved excluded minutes', discount: 'Discount (₹)', reason: 'Discount reason' })[key]}
              <input type={key === 'reason' ? 'text' : 'number'} min="0" step={key === 'excluded' ? '1' : '0.01'}
                required={key === 'excluded' && report.stuck_minutes > 0} value={v[key] || ''} onChange={e => update(report.booking_id, key, e.target.value)}/></label>)}
            <button disabled={busy}>Issue invoice</button>
          </form>}
          {job?.status === 'AWAITING_CONFIRMATION' && <button disabled={busy} onClick={() => perform(report, 'confirm')}>Record farmer confirmation</button>}
        </article>
      })}
    </section>
    <FieldOperations office/>
    <RecoveryPanel/>
  </main>
}
