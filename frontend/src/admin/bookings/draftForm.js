// Pure helpers for the booking review form, kept out of the components so they
// can be unit-tested and reused when the backend replaces the mock.

import { SERVICES } from '../../services/catalog.js'
import { fromLocalInputValue, toLocalInputValue } from '../../services/format.js'

export const REQUIRED = ['farmer_id', 'field_id', 'village', 'service', 'area_acres', 'requested_start']

/** API draft -> values the inputs hold (strings). */
export function toFormValues(draft) {
  return {
    farmer_id: draft.farmer_id ?? '',
    field_id: draft.field_id ?? '',
    notes: draft.notes ?? '',
    village: draft.village ?? '',
    service: draft.service ?? '',
    area_acres: draft.area_acres == null ? '' : String(draft.area_acres),
    requested_start: toLocalInputValue(draft.requested_start),
  }
}

/** Form values -> request body for POST /bookings and /verify (snake_case, numbers, ISO+offset). */
export function toPayload(values, draftRef) {
  return {
    ...(draftRef && { draft_ref: draftRef }),
    farmer_id: values.farmer_id || null,
    field_id: values.field_id || null,
    ...(values.notes !== undefined && { notes: values.notes.trim() }),
    village: values.village.trim() || null,
    service: values.service || null,
    area_acres: values.area_acres === '' ? null : Number(values.area_acres),
    requested_start: fromLocalInputValue(values.requested_start),
  }
}

/** Client-side check before calling /verify. The server re-validates. */
export function findMissing(values) {
  const errors = {}
  for (const key of REQUIRED) {
    if (!String(values[key] ?? '').trim()) errors[key] = 'Required before verifying.'
  }
  if (values.area_acres !== '' && !(Number(values.area_acres) > 0)) errors.area_acres = 'Enter a number of acres above 0.'
  return errors
}

/** Rough charge so staff can sanity-check the request. Final billing is server-side. */
export function estimateCharge(service, acres) {
  const meta = SERVICES[service]
  const area = Number(acres)
  if (!meta || !(area > 0)) return null
  if (meta.unit === 'acre') return { paise: Math.round(area * meta.rate_paise), basis: `${area} acres × ₹${meta.rate_paise / 100}` }
  if (meta.unit === 'hour') {
    const hours = Math.ceil((area / 1.25) * 2) / 2 // about 1.25 acres an hour, rounded up to half hours
    return { paise: Math.round(hours * meta.rate_paise), basis: `about ${hours} h × ₹${(meta.rate_paise / 100).toLocaleString('en-IN')}` }
  }
  return null
}

export const hashSeed = (text = '') => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
