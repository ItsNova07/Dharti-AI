import React, { useState } from 'react'
import { api } from '../services/api.js'

export default function PhotoReader({ kind, onAccept }) {
  const [result, setResult] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function read(file) {
    if (!file) return
    setBusy(true); setResult(null); setMessage('')
    try {
      const response = await api.vision(kind, file)
      setResult(response.fields)
      setMessage('Review all extracted values before accepting. Unclear values require manual entry.')
    } catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }
  return <section>
    <label>Read {kind} photo <input type="file" accept="image/jpeg,image/png,image/webp"
      onChange={e => read(e.target.files?.[0])} disabled={busy}/></label>
    {busy && <p>Reading photo…</p>}{message && <p role="status">{message}</p>}
    {result && <><dl>{Object.entries(result).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value ?? 'Unclear'}</dd></div>)}</dl>
      <button type="button" onClick={() => onAccept(result)}>Accept reviewed values</button></>}
  </section>
}
