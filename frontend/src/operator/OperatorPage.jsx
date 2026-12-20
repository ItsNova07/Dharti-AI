import React, { useEffect, useState } from 'react';
import './operator.css';
import { saveAssignments, readAssignments, clearAssignments } from './assignmentStore.js';
import FieldOperations from './FieldOperations.jsx';
import InspectionForm from './InspectionForm.jsx';
import { readFindings, saveFinding } from './inspectionStore.js';
import { formatJobTime, serviceLabel } from './jobs.js';
import { api } from '../services/api.js';
import { useResource } from '../hooks/useResource.js';
import { toOperatorCard } from './jobAdapter.js';
import { offlineQueue } from './offlineQueue.js';
import { reportPayload } from './reportPayload.js';
import { newClientEventId } from '../services/api.js';
import { LogOut } from 'lucide-react';
import Button from '../components/Button.jsx';
import BrandMark from '../components/BrandMark.jsx';
import { useAuth } from '../auth/AuthContext.jsx';


export default function OperatorPage() {
  const { user, signOut } = useAuth();
  const cacheKey = 'krishora-assignments-' + user.email;
  const jobs = useResource(async signal => {
    if (user.role !== 'operator') return [];
    try {
      const data = await api.myJobs({ signal });
      await saveAssignments(cacheKey, data);
      return data;
    } catch (error) {
      const cached = await readAssignments(cacheKey);
      if (error.status === 0 && cached) return cached;
      throw error;
    }
  }, [cacheKey]);
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [operations, setOperations] = useState(false);
  const [filter, setFilter] = useState('ACTIVE');
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!Array.isArray(jobs.data)) return;
    let active = true;
    const cards = jobs.data.map(toOperatorCard);
    setRecords(cards);
    readFindings().then(saved => {
      if (!active) return;
      setRecords(previous => previous.map(record => {
        const finding = saved.find(item => item.id === record.id && item.operator_id === record.operator_id);
        return finding && record.inspection_status !== 'VERIFIED' ? { ...record, inspection: finding.inspection, inspection_status: finding.inspection_status } : record;
      }));
      setReady(true);
    }).catch(() => {
      if (active) { setNotice('Local storage is unavailable. Please reload before saving.'); setReady(false); }
    });
    return () => { active = false; };
  }, [jobs.data]);
  const assigned = records;
  const visible = assigned.filter(record => {
    if (filter === 'ACTIVE') return ['PENDING', 'DRAFT', 'QUEUED'].includes(record.inspection_status);
    if (filter === 'HISTORY') return ['VERIFIED', 'NEEDS_REVIEW', 'SUBMITTED'].includes(record.inspection_status);
    return true;
  }).sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));

  async function sync() {
    const ids = new Set(records.map(item => item.id + ':' + item.operator_id));
    try {
      const result = await offlineQueue.flush(async event => {
        await api.submitReport(event.job_id, event.payload);
        await saveFinding({ id: event.job_id, operator_id: event.operator_id,
          inspection: event.finding, inspection_status: 'SUBMITTED' });
        setRecords(previous => previous.map(item => item.id === event.job_id
          ? { ...item, inspection: event.finding, inspection_status: 'SUBMITTED' } : item));
      }, event => event.owner_email === user.email || (!event.owner_email && ids.has(event.job_id + ':' + event.operator_id)));
      if (result.failed?.length) setNotice(`${result.sent} sent; ${result.failed.length} rejected and retained on this device. Contact the office to correct them.`);
       else if (result.sent) setNotice('Findings sent to the office.');
    } catch {
      setNotice('Submission is waiting on this device. Retry when connected.');
    }
  }
  useEffect(() => {
    if (!ready) return;
    const onOnline = () => { setOnline(true); sync(); };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (navigator.onLine) sync();
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, [ready, jobs.data]);

  async function saveInspection(id, result, draft) {
    if (!ready) throw new Error('Storage unavailable');
    const record = assigned.find(item => item.id === id);
    if (!record) throw new Error('Assignment unavailable');
    const status = draft ? 'DRAFT' : 'QUEUED';
    if (!draft) {
      const eventId = newClientEventId();
      await offlineQueue.enqueue({ client_event_id: eventId, job_id: id, operator_id: record.operator_id,
        owner_email: user.email, payload: reportPayload(record, result, eventId), finding: result });
    }
    await saveFinding({ id, operator_id: record.operator_id, inspection: result, inspection_status: status });
    setRecords(previous => previous.map(item => item.id === id
      ? { ...item, inspection_status: status, inspection: result } : item));
    setSelected(null);
    setNotice(draft ? 'Draft saved on this device.' : 'Findings queued for the office.');
    if (!draft && navigator.onLine) await sync();
  }

  async function handleSignOut() {
    const queued = assigned.filter(record => record.inspection_status === 'QUEUED').length;
    if (queued > 0 && !window.confirm(queued + ' finding(s) are still waiting to be sent. They stay on this device and send the next time you sign in. Sign out now?')) return;
    try { await clearAssignments(cacheKey); } catch { /* cache is only a convenience */ }
    signOut();
  }

  return <main className="operator-shell member4-workspace">
    <header className="operator-header">
      <BrandMark light />
      <Button variant="on-dark" size="sm" icon={LogOut} onClick={handleSignOut}>Log out</Button>
    </header>
    {operations ? <><button onClick={() => setOperations(false)}>Back to assignments</button><FieldOperations/></> : selected ? <InspectionForm key={selected.id} record={selected}
      onClose={() => setSelected(null)} onSave={saveInspection}/> :
      <section className="operator-content">
        <button className="back-button" onClick={() => setOperations(true)}>Field operations</button>
        <p className="operator-eyebrow">OPERATOR WORKSPACE</p>
        <h1>Operator dashboard</h1>
        <p className="operator-intro">Review your assigned work and update inspection findings.</p>
        <div className="demo-profile"><strong>My assigned work</strong><span>Today's schedule</span></div>
        {jobs.loading && <p role="status">Loading assignments…</p>}
        {jobs.error && <p role="alert">Could not load assignments. <button onClick={() => jobs.reload()}>Retry</button></p>}
        <div className="inspection-stats">
          {[
            ['Pending', 'PENDING'], ['Saved drafts', 'DRAFT'],
            ['Queued', 'QUEUED'], ['Completed', 'VERIFIED']
          ].map(([label, status]) => <div className="stat-card" key={status}>
            <strong>{assigned.filter(record => record.inspection_status === status).length}</strong>
            <span>{label}</span>
          </div>)}
        </div>
        <div className="inspection-heading"><h2>My work</h2></div>
        <nav className="work-tabs" aria-label="Work views">
          {[['ACTIVE', 'To do'], ['HISTORY', 'Submitted history'], ['ALL', 'All assignments']].map(([value, label]) =>
            <button key={value} aria-current={filter === value ? 'page' : undefined}
              onClick={() => setFilter(value)}>{label}</button>)}
        </nav>
        <p role="status">{online ? 'Online' : 'Offline'} · {assigned.filter(x => x.inspection_status === 'QUEUED').length} queued</p>
        {notice && <p role="status">{notice}</p>}
        <div className="form-actions">
          <button className="back-button" onClick={sync}>Retry queued submissions</button>
          <button className="back-button" onClick={() => jobs.reload()}>Refresh assignments</button>
        </div>
        <div className="inspection-list">
          {visible.map(record => <article className="job-card" key={record.id}>
            <div className="job-card-top"><span className="job-status">{record.inspection_status.replaceAll('_', ' ')}</span><span>{record.id}</span></div>
            <h2>{serviceLabel(record.service)}</h2>
            <p className="job-farmer">{record.farmer_name} · {record.village}</p>
            <dl>
              <div><dt>Field</dt><dd>{record.field_id}</dd></div>
              <div><dt>Machine</dt><dd>{record.machine_name}</dd></div>
              <div><dt>Scheduled</dt><dd>{formatJobTime(record.scheduled_start)}</dd></div>
              <div><dt>Reported area</dt><dd>{record.reported_area} acres</dd></div>
            </dl>
            {record.booking_status === 'SCHEDULED' && record.inspection_status === 'PENDING' &&
              <button className="back-button" disabled={!online} onClick={async () => {
                try {
                  await api.startJob(record.id);
                  setRecords(p => p.map(x => x.id === record.id ? { ...x, booking_status: 'IN_PROGRESS' } : x));
                  setNotice('Job started.')
                } catch (error) { setNotice(error.message) }
              }}>Start job</button>}
            <button className="open-job" disabled={!ready || ['SUBMITTED', 'QUEUED', 'VERIFIED'].includes(record.inspection_status)} onClick={() => setSelected(record)}>
              {['DRAFT', 'SAVED_LOCAL'].includes(record.inspection_status) ? 'Edit local findings' : record.inspection ? 'View findings' : ['SUBMITTED', 'QUEUED'].includes(record.inspection_status) ? 'Awaiting confirmation' : 'Inspect work'}
            </button>
          </article>)}
        </div>
        {!jobs.loading && !jobs.error && !visible.length && <p>No assignments in this view.</p>}
      </section>}
  </main>;
}
