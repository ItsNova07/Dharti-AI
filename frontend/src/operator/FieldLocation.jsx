import React, { useState } from 'react'
import { estimateAcres } from './fieldArea.js'


export default function FieldLocation({ record, value, onChange }) {
  const [message, setMessage] = useState('')
  const points = value?.points || []
  const lat = value?.lat ?? '', lon = value?.lon ?? ''
  const valid = lat !== '' && lon !== '' && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180
  const capture = () => {
    if (!navigator.geolocation) { setMessage('Location is unavailable. Enter coordinates manually.'); return }
    navigator.geolocation.getCurrentPosition(p => {
      onChange({ lat: p.coords.latitude, lon: p.coords.longitude, points })
      setMessage('Location captured. Check it against the registered field.')
    }, () => setMessage('Location unavailable. Enter coordinates manually.'), { timeout: 10000 })
  }
  return <section>
    <h2>Field location</h2>
    <p>{record.field_name || record.field_id} · {record.village}</p>
    {record.field_lat != null && record.field_lon != null && <p>
      <a href={'https://www.google.com/maps/dir/?api=1&destination=' + record.field_lat + ',' + record.field_lon}
        target="_blank" rel="noreferrer">Navigate to registered field</a>
    </p>}
    <button type="button" onClick={capture}>Capture GPS</button>
    {['lat','lon'].map(key => <label key={key} className="coordinate">{key === 'lat' ? 'Latitude' : 'Longitude'}
      <input type="number" step="any" value={key === 'lat' ? lat : lon}
        onChange={e => onChange({ lat, lon, points, [key]: e.target.value })}/></label>)}
    {message && <p role="status">{message}</p>}
    <button type="button" disabled={!valid} onClick={() => onChange({ lat, lon, points: [...points, { lat: Number(lat), lon: Number(lon) }] })}>Add boundary point</button>
    <p>{points.length} boundary points · {estimateAcres(points)?.toFixed(2) ?? '—'} estimated acres</p>
    {points.length > 0 && <button type="button" onClick={() => onChange({ lat, lon, points: [] })}>Clear boundary</button>}
    {valid && record.field_lat != null && Math.abs(Number(lat) - record.field_lat) + Math.abs(Number(lon) - record.field_lon) > .01 &&
      <p>Location differs from the registered field. Check the farmer and field before submitting.</p>}
  </section>
}
