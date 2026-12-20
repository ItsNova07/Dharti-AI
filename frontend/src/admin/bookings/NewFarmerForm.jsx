import { useState } from 'react'
import Button from '../../components/Button.jsx'
import { FormField, TextInput } from '../../components/Form.jsx'
import { Panel } from '../../components/ui.jsx'
import { api } from '../../services/api.js'
import { farFieldKm, farFieldWarning } from '../../services/fieldDistance.js'

const comparable = (value) => value?.trim().normalize('NFKC').toLowerCase()
const phoneDigits = (value) => value?.replace(/\D/g, '').slice(-10)

function isKnownFarmer(farmers, name, phone) {
  return farmers.some((farmer) => comparable(farmer.name) === comparable(name)
    || (phoneDigits(phone) && phoneDigits(farmer.phone) === phoneDigits(phone)))
}

export default function NewFarmerForm({ disabled, onAdded, suggested, existingFarmers }) {
  const [open, setOpen] = useState(() => Boolean(suggested
    && !isKnownFarmer(existingFarmers, suggested.name, suggested.phone)))
  const [farmer, setFarmer] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [keptLocation, setKeptLocation] = useState('')

  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = data.get('name')?.trim()
    const village = farmer?.village ?? data.get('village')?.trim()
    const phone = data.get('phone')?.trim()
    const fieldName = data.get('field')?.trim()
    const latitude = data.get('latitude')
    const longitude = data.get('longitude')
    if (Boolean(latitude) !== Boolean(longitude)) {
      setError('Enter both coordinates, or leave both blank.')
      return
    }
    if (!fieldName || (!farmer && (!name || !village || !phone))) {
      setError('Fill in the farmer and field details.')
      return
    }
    if (!farmer && existingFarmers.some((record) => comparable(record.name) === comparable(name)
      && phoneDigits(record.phone) === phoneDigits(phone))) {
      setError('A farmer already has this name and phone. Select that record in the booking form.')
      return
    }
    const location = latitude && longitude ? { lat: Number(latitude), lon: Number(longitude) } : null
    const key = `${latitude},${longitude}`
    const km = farFieldKm(location, existingFarmers)
    if (km && keptLocation !== key) {
      setKeptLocation(key)
      setError(farFieldWarning(km))
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = farmer ?? await api.createFarmer({ name, village, phone })
      setFarmer(saved)
      const field = await api.createField(saved.farmer_id, {
        name: fieldName, village, area_acres: Number(data.get('acres')),
        ...location,
      })
      onAdded({ ...saved, fields: [field] })
      setFarmer(null)
      setOpen(false)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return <Button className="self-start" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>Add new farmer</Button>

  return (
    <Panel title="New farmer and field">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {suggested && !farmer && <p className="text-sm text-ink-soft">Review the details heard in the recording. Enter the farmer’s phone and field details if they are missing.</p>}
        {farmer ? <p className="text-sm text-ink-soft">Farmer saved. Finish adding a field for {farmer.name}.</p> : null}
        <fieldset disabled={busy || disabled} className="grid gap-3 sm:grid-cols-2">
          {!farmer && [
            ['name', 'Farmer name', 'text'], ['phone', 'Phone number', 'tel'], ['village', 'Village', 'text'],
          ].map(([name, label, type]) => (
            <FormField key={name} label={label}>{(props) => <TextInput {...props} name={name} type={type} defaultValue={suggested?.[name] ?? ''} required />}</FormField>
          ))}
          <FormField label="Field name">{(props) => <TextInput {...props} name="field" required />}</FormField>
          <FormField label="Field area (acres)">{(props) => <TextInput {...props} name="acres" type="number" step="any" min="0.01" required />}</FormField>
          {[['latitude', 'Field latitude', 90], ['longitude', 'Field longitude', 180]].map(([name, label, limit]) => (
            <label key={name} className={`flex items-center gap-2 text-[0.8125rem] font-semibold text-ink ${name === 'latitude' ? 'sm:col-start-1' : ''}`}>
              <span className="shrink-0">{label}</span>
              <TextInput className="min-w-0" name={name} type="number" step="any" min={-limit} max={limit} aria-describedby="field-location-hint" />
            </label>
          ))}
          <p id="field-location-hint" className="text-[0.8125rem] leading-snug text-ink-soft sm:col-span-2">Latitude and longitude are needed for scheduling.</p>
        </fieldset>
        {error && <p role="alert" className="text-sm text-clay">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="affirm" loading={busy} disabled={disabled}>Save and select</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>{farmer ? 'Close' : 'Cancel'}</Button>
        </div>
      </form>
    </Panel>
  )
}
