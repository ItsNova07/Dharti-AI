// Catches mistyped field coordinates by comparing them with fields already saved.

/** A field this far from every other field is almost certainly a typing mistake. */
export const FAR_FIELD_KM = 100

const radians = (degrees) => (degrees * Math.PI) / 180
const hasLocation = (place) => Number.isFinite(place?.lat) && Number.isFinite(place?.lon)

/** Straight-line distance in km between two { lat, lon } points. */
export function distanceKm(a, b) {
  const lat = Math.sin(radians(b.lat - a.lat) / 2) ** 2
  const lon = Math.sin(radians(b.lon - a.lon) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(lat + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * lon))
}

/** Whole km to the nearest other saved field if that is suspiciously far, otherwise null. */
export function farFieldKm(location, farmers, ownFieldId) {
  if (!hasLocation(location)) return null
  const others = farmers.flatMap((farmer) => farmer.fields ?? [])
    .filter((field) => field.field_id !== ownFieldId && hasLocation(field))
  if (!others.length) return null
  const nearest = Math.min(...others.map((field) => distanceKm(location, field)))
  return nearest > FAR_FIELD_KM ? Math.round(nearest) : null
}

export const farFieldWarning = (km) =>
  `This location is about ${km.toLocaleString('en-IN')} km from the nearest saved field. Check the latitude and longitude, or save again to keep it.`

/** Replace the planner's short "capacity, route or time window" with what staff can do about it. */
export function deferredMessage(reason, booking, farmers) {
  if (reason !== 'capacity, route or time window') return reason
  const field = farmers.flatMap((farmer) => farmer.fields ?? []).find((item) => item.field_id === booking?.field_id)
  const km = farFieldKm(field, farmers, field?.field_id)
  return km
    ? `The map location saved for "${field.name}" is about ${km.toLocaleString('en-IN')} km from the nearest other field, so no machine can reach it in time. The location is probably wrong. Correct it here to get a slot.`
    : 'No machine and operator can fit this job in that day. Try a later day.'
}
