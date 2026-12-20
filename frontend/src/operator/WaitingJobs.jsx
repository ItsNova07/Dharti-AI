import React, { useState } from 'react';
import { api } from '../services/api.js';
import { formatJobTime, indiaDay, serviceLabel } from './jobs.js';

const NO_SLOT = {
  'capacity, route or time window': 'No free time that day. Try a later day.',
  'no working machine': 'You or the machine are busy that day. Try a later day.',
  'field has no map location': 'This field has no map location. Ask the office to add it.',
  'too large for one day, split the booking': 'This is too large for one day. Ask the office to split it.',
};

function WaitingJob({ job, online, onScheduled }) {
  const today = indiaDay();
  const wanted = indiaDay(job.requested_start);
  const earliest = wanted > today ? wanted : today;
  const [day, setDay] = useState(earliest);
  const [slot, setSlot] = useState(null);
  const [reason, setReason] = useState(null); // null until the backend asks for one
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function clearSlot() { setSlot(null); setReason(null); setMessage(''); }

  async function findTime() {
    clearSlot();
    setBusy(true);
    try {
      const plan = await api.generateSchedule(job.booking_id, day);
      const found = plan.proposals.find(item => item.booking_id === job.booking_id);
      const why = plan.deferred.find(item => item.booking_id === job.booking_id)?.reason;
      if (found) setSlot(found);
      else setMessage(NO_SLOT[why] ?? why ?? 'No free time that day. Try a later day.');
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }

  async function confirm() {
    setBusy(true);
    setMessage('');
    try {
      await api.confirmSchedule({ ...slot, priority_reason: reason?.trim() });
      onScheduled(`${job.farmer_name} is scheduled for ${formatJobTime(slot.starts_at)}.`);
    } catch (error) {
      if (error.code === 'PRIORITY_REASON_REQUIRED') setReason('');
      else if (error.isConflict) setSlot(null);
      setMessage(error.message);
    } finally { setBusy(false); }
  }

  return <article className="job-card">
    <div className="job-card-top">
      <span className="job-status">{job.status === 'RESCHEDULE_REQUIRED' ? 'NEEDS NEW TIME' : 'WAITING'}</span>
      <span>{job.booking_id}</span>
    </div>
    <h2>{serviceLabel(job.service)}</h2>
    <p className="job-farmer">{job.farmer_name} · {job.village}</p>
    <dl>
      <div><dt>Field</dt><dd>{job.field_name}</dd></div>
      <div><dt>Area</dt><dd>{job.area_acres} acres</dd></div>
      <div><dt>Farmer wants</dt><dd>{formatJobTime(job.requested_start)}</dd></div>
    </dl>
    <label>Day <input type="date" min={earliest} value={day} disabled={busy}
      onChange={event => { if (event.target.value) { setDay(event.target.value); clearSlot(); } }}/></label>
    {slot && <p><strong>{formatJobTime(slot.starts_at)} to {formatJobTime(slot.ends_at)}</strong><br/>{slot.reason}</p>}
    {reason !== null && <div className="work-field">
      <label htmlFor={`reason-${job.booking_id}`}>Why should this go first?</label>
      <input id={`reason-${job.booking_id}`} value={reason} onChange={event => setReason(event.target.value)}/>
    </div>}
    {message && <p role="alert">{message}</p>}
    {slot
      ? <button className="open-job" disabled={busy || !online || reason?.trim() === ''} onClick={confirm}>Schedule this time</button>
      : <button className="open-job" disabled={busy || !online} onClick={findTime}>{busy ? 'Finding a time…' : 'Find a time'}</button>}
  </article>;
}

/** Verified bookings nobody has scheduled yet. */
export default function WaitingJobs({ waiting, online, onScheduled }) {
  if (waiting.loading) return <p role="status">Loading bookings…</p>;
  if (waiting.error) return <p role="alert">Could not load waiting bookings. <button onClick={() => waiting.reload()}>Retry</button></p>;
  if (!waiting.data.length) return <p>No bookings are waiting for a time.</p>;
  return <div className="inspection-list">
    {waiting.data.map(job => <WaitingJob key={job.booking_id} job={job} online={online} onScheduled={onScheduled}/>)}
  </div>;
}
