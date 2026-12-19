import React, { useState } from 'react';
import FieldLocation from './FieldLocation.jsx';
import PhotoReader from './PhotoReader.jsx';
import { serviceLabel } from './jobs.js';
import { validateFinding } from './inspectionValidation.js';

export default function InspectionForm({ record, onClose, onSave }) {
  const existing = record.inspection;
  const [finding, setFinding] = useState(() => ({
    start: existing?.start ?? record.reported_start,
    end: existing?.end ?? record.reported_end,
    nextDay: existing?.nextDay ?? false,
    stuckMinutes: existing?.stuckMinutes ?? String(Number(existing?.stuckHours ?? 0) * 60),
    outcome: existing?.outcome ?? '',
    notes: existing?.notes ?? '',
    photo: existing?.photo ?? '',
    stuckReason: existing?.stuckReason ?? '',
    location: existing?.location ?? null
  }));
  const [errors, setErrors] = useState([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const completed = Boolean(existing && existing.outcome && !['DRAFT', 'SAVED_LOCAL'].includes(record.inspection_status));
  const update = (key, value) => setFinding(previous => ({ ...previous, [key]: value }));

  async function save(draft) {
    const issues = draft ? [] : validateFinding(finding);
    setErrors(issues);
    if (issues.length) return;
    setSaving(true);
    try {
      await onSave(record.id, finding, draft);
    } catch {
      setErrors(['Local storage failed. Your entries are still on this page.']);
    } finally { setSaving(false); }
  }

  function readPhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      setErrors(['Choose an image up to 5 MB.']);
      event.target.value = '';
      return;
    }
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => { update('photo', String(reader.result)); setReading(false); };
    reader.onerror = () => { setErrors(['Could not read photo.']); setReading(false); };
    reader.readAsDataURL(file);
  }

  const field = (key, label, type, extra = {}) => <div className="work-field">
    <label htmlFor={key}>{label}</label>
    <input id={key} type={type} value={finding[key]} onChange={e => update(key, e.target.value)} {...extra}/>
  </div>;

  return <section className="work-panel" aria-labelledby="inspection-title">
    <button className="back-button" onClick={onClose} disabled={saving}>← Back to dashboard</button>
    <p className="operator-eyebrow">WORK {record.id}</p>
    <h1 id="inspection-title">{serviceLabel(record.service)}</h1>
    <p>{record.farmer_name} · {record.village}</p>
    <h2>Reported work</h2>
    <dl>
      <div><dt>Machine</dt><dd>{record.machine_name}</dd></div>
      <div><dt>Start</dt><dd>{record.reported_start}</dd></div>
      <div><dt>End</dt><dd>{record.reported_end}</dd></div>
      <div><dt>Area</dt><dd>{record.reported_area} acres</dd></div>
    </dl>
    <form onSubmit={e => { e.preventDefault(); save(false); }} noValidate>
      <h2>Inspection findings</h2>
      <p>Submit findings to the office, or save a draft on this device.</p>
      <fieldset disabled={completed || saving}>
        {field('start', 'Machine start time (HH:MM)', 'text', { placeholder: '09:00', maxLength: 5 })}
        {field('end', 'Machine end time (HH:MM)', 'text', { placeholder: '13:00', maxLength: 5 })}
        <label className="next-day"><input type="checkbox" checked={finding.nextDay}
          onChange={e => update('nextDay', e.target.checked)}/> Ends next day</label>
        {field('stuckMinutes', 'Machine stuck time (minutes)', 'number', { min: 0, step: 1 })}
        {Number(finding.stuckMinutes) > 0 && <div className="work-field"><label>Stuck reason
          <input value={finding.stuckReason} onChange={e => update('stuckReason', e.target.value)}/></label></div>}
        <FieldLocation record={record} value={finding.location} onChange={v => update('location', v)}/>
        <PhotoReader kind="meter" onAccept={fields => update('notes', (finding.notes + '\nMeter reading for office review: ' + (fields.hours ?? 'unclear')).trim())}/>
        <div className="work-field"><label htmlFor="outcome">Outcome</label>
          <select id="outcome" value={finding.outcome} onChange={e => update('outcome', e.target.value)}>
            <option value="">Select outcome</option>
            <option value="VERIFIED">Verified</option>
            <option value="NEEDS_REVIEW">Needs office review</option>
          </select></div>
        <div className="work-field"><label htmlFor="notes">Inspection notes</label>
          <textarea id="notes" rows="4" value={finding.notes} onChange={e => update('notes', e.target.value)}/></div>
        {!completed && <div className="work-field"><label htmlFor="photo">Inspection photo (optional)</label>
          <input id="photo" type="file" accept="image/*" capture="environment" onChange={readPhoto}/></div>}
        {finding.photo && <><img className="photo-preview" src={finding.photo} alt="Inspection evidence"/>
          {!completed && <button type="button" className="back-button" onClick={() => update('photo', '')}>Remove photo</button>}</>}
      </fieldset>
      {errors.length > 0 && <ul role="alert">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
      {!completed && <div className="form-actions">
        <button type="button" className="back-button" disabled={saving || reading} onClick={() => save(true)}>Save draft</button>
        <button className="open-job" disabled={saving || reading} type="submit">{saving ? 'Saving…' : 'Submit findings'}</button>
      </div>}
    </form>
  </section>;
}
