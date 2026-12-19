import React, { useState } from 'react';
import '../operator/operator.css';
import { farmers, pendingConfirmations, callbackEvent, confirmationEvent, bookingMessage } from './simulatorData.js';

export default function FarmerSimulator() {
  const [farmerId, setFarmerId] = useState('F001');
  const [jobId, setJobId] = useState('');
  const [service, setService] = useState('Tractor + Rotavator');
  const [date, setDate] = useState('');
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const farmer = farmers.find(item => item.id === farmerId);
  const jobs = pendingConfirmations.filter(item => item.farmerId === farmerId);
  const confirmed = new Set(events.filter(e => e.type === 'WORK_CONFIRMATION').map(e => e.jobId));

  function add(event) {
    if (!event) { setError('Select a matching pending job.'); return; }
    setError('');
    setEvents(previous => [{ ...event, id: crypto.randomUUID(), at: new Date().toISOString() }, ...previous]);
  }

  return <main className="operator-shell member4-workspace">
    <header className="operator-header">
      <div className="operator-brand"><span className="brand-mark">K</span> Krishora AI</div>
      <span className="operator-badge">Farmer simulator</span>
    </header>
    <section className="operator-content">
      <p className="operator-eyebrow">FARMER INTERFACE</p>
      <h1>Farmer phone simulator</h1>
      <p className="operator-intro">Simulate calls and Hindi messages for the team’s local walkthrough.</p>
      <p className="demo-notice">Simulation only · No real calls or SMS are sent</p>
      <div className="demo-profile">
        <label htmlFor="farmer">Farmer</label>
        <select id="farmer" value={farmerId} onChange={e => { setFarmerId(e.target.value); setJobId(''); setError(''); }}>
          {farmers.map(item => <option key={item.id} value={item.id}>{item.name} · {item.village}</option>)}
        </select>
      </div>
      <div className="simulator-grid">
        <article className="job-card">
          <h2>Missed call</h2>
          <p>Create a callback request for office staff.</p>
          <button className="open-job" onClick={() => add(callbackEvent(farmer))}>Simulate missed call</button>
        </article>
        <article className="job-card">
          <h2>Hindi message</h2>
          <form onSubmit={e => { e.preventDefault(); add(bookingMessage(farmer, service, date)); }}>
            <div className="work-field"><label htmlFor="service">Service</label>
              <select id="service" value={service} onChange={e => setService(e.target.value)}>
                {['Tractor + Rotavator', 'Seed Drill', 'Combine Harvester', 'Small Tools'].map(s => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div className="work-field"><label htmlFor="date">Booking date</label>
              <input id="date" type="date" required value={date} onChange={e => setDate(e.target.value)}/></div>
            <button className="open-job">Simulate SMS</button>
          </form>
        </article>
        <article className="job-card">
          <h2>Confirm completed work</h2>
          <p>Match the farmer to a pending job.</p>
          <div className="work-field"><label htmlFor="job">Pending job</label>
            <select id="job" value={jobId} onChange={e => setJobId(e.target.value)}>
              <option value="">Select a job</option>
              {jobs.map(job => <option key={job.id} value={job.id} disabled={confirmed.has(job.id)}>
                {job.id} · {job.service} · {job.area} acres {confirmed.has(job.id) ? '(confirmed)' : ''}
              </option>)}
            </select>
          </div>
          <button className="open-job" disabled={!jobId || confirmed.has(jobId)}
            onClick={() => add(confirmationEvent(farmerId, jobId))}>Simulate confirmation</button>
        </article>
      </div>
      {error && <p role="alert">{error}</p>}
      <h2>Simulated activity</h2>
      <div aria-live="polite">
        {!events.length && <p>No events yet.</p>}
        {events.map(event => <article className="activity-event" key={event.id}>
          <strong>{event.type.replaceAll('_', ' ')}</strong>
          <p>{event.message}</p>
          <small>{farmers.find(f => f.id === event.farmerId)?.name} · {new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short'
          }).format(new Date(event.at))}</small>
        </article>)}
      </div>
      <button className="back-button" disabled={!events.length} onClick={() => { setEvents([]); setJobId(''); setError(''); }}>Clear simulation</button>
    </section>
  </main>;
}
