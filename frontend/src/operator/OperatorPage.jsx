import React, { useEffect, useState } from 'react';
import './operator.css';
import InspectionForm from './InspectionForm.jsx';
import { readFindings, saveFinding } from './inspectionStore.js';
import { formatJobTime, serviceLabel } from './jobs.js';
import { demoOperators, demoAssignments } from './demoData.js';

// Temporary demo profile. The shared app will supply the current operator later.
const demoOperator = demoOperators[0];

export default function OperatorPage() {
  const [records, setRecords] = useState(demoAssignments);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('ACTIVE');
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    readFindings().then(saved => {
      if (!active) return;
      setRecords(previous => previous.map(record => {
        const finding = saved.find(item => item.id === record.id && item.operator_id === record.operator_id);
        return finding ? { ...record, inspection: finding.inspection, inspection_status: finding.inspection_status } : record;
      }));
      setReady(true);
    }).catch(() => {
      if (active) { setNotice('Local storage is unavailable. Please reload before saving.'); setReady(false); }
    });
    return () => { active = false; };
  }, []);
  const assigned = records.filter(record => record.operator_id === demoOperator.id);
  const visible = assigned.filter(record => {
    if (filter === 'ACTIVE') return ['PENDING', 'DRAFT'].includes(record.inspection_status);
    if (filter === 'HISTORY') return ['VERIFIED', 'NEEDS_REVIEW'].includes(record.inspection_status);
    return true;
  }).sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));

  async function saveInspection(id, result, draft) {
    if (!ready) throw new Error('Storage unavailable');
    const record = assigned.find(item => item.id === id);
    if (!record) throw new Error('Assignment unavailable');
    const status = draft ? 'DRAFT' : result.outcome;
    await saveFinding({ id, operator_id: record.operator_id, inspection: result, inspection_status: status });
    setRecords(previous => previous.map(item => item.id === id
      ? { ...item, inspection_status: status, inspection: result } : item));
    setSelected(null);
    setNotice(draft ? 'Draft saved on this device.' : 'Findings saved on this device.');
  }

  return <main className="operator-shell member4-workspace">
    <header className="operator-header">
      <div className="operator-brand"><span className="brand-mark">K</span> Krishora AI</div>
      <span className="operator-badge">Operator workspace</span>
    </header>
    {selected ? <InspectionForm key={selected.id} record={selected}
      onClose={() => setSelected(null)} onSave={saveInspection}/> :
      <section className="operator-content">
        <p className="operator-eyebrow">OPERATOR WORKSPACE</p>
        <h1>Operator dashboard</h1>
        <p className="operator-intro">Review your assigned work and update inspection findings.</p>
        <p className="demo-notice">Local demo · Synthetic records</p>
        <div className="demo-profile">
          <strong>Operator: {demoOperator.name}</strong>
          <span>My assigned work</span>
        </div>
        <div className="inspection-stats">
          {[
            ['Pending', 'PENDING'], ['Saved drafts', 'DRAFT'],
            ['Verified', 'VERIFIED'], ['Needs review', 'NEEDS_REVIEW']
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
        {notice && <p role="status">{notice}</p>}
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
            <button className="open-job" disabled={!ready} onClick={() => setSelected(record)}>
              {record.inspection_status === 'DRAFT' ? 'Resume draft' : record.inspection ? 'View findings' : 'Inspect work'}
            </button>
          </article>)}
        </div>
        {!visible.length && <p>No assignments in this view.</p>}
      </section>}
  </main>;
}
