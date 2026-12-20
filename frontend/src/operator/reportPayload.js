import { estimateAcres } from './fieldArea.js'
import { clockMinutes } from './fieldWork.js'

export function reportPayload(record, finding, eventId) {
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date(record.scheduled_start))
  const next = new Date(day + 'T00:00:00Z')
  next.setUTCDate(next.getUTCDate() + 1)
  const endDay = finding.nextDay ? next.toISOString().slice(0, 10) : day
  if (clockMinutes(finding.start) == null || clockMinutes(finding.end) == null) throw new Error('Invalid time')
  return {
    client_event_id: eventId,
    starts_at: `${day}T${finding.start}:00+05:30`,
    ends_at: `${endDay}T${finding.end}:00+05:30`,
    stuck_minutes: Number(finding.stuckMinutes), outcome: finding.outcome,
    notes: [finding.notes, finding.stuckReason && 'Stuck reason: ' + finding.stuckReason,
      finding.location && 'Reported GPS: Latitude ' + finding.location.lat + ', Longitude ' + finding.location.lon,
      finding.location?.points?.length >= 3 && 'Boundary: ' + JSON.stringify(finding.location.points),
      finding.location?.points?.length >= 3 && 'Estimated acres: ' + estimateAcres(finding.location.points).toFixed(2)].filter(Boolean).join('\n'), photo: finding.photo
  }
}
