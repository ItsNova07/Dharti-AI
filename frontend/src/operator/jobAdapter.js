// Convert the shared JobOut response into the operator card's display shape.
export function toOperatorCard(job) {
  return {
    id: job.job_id,
    operator_id: job.operator_id,
    farmer_name: job.farmer_name || job.farmer_id,
    village: job.village,
    field_id: job.field_id || '—',
    field_name: job.field_name,
    field_lat: job.field_lat,
    field_lon: job.field_lon,
    service: job.service,
    machine_name: job.machine_name || job.machine_id,
    scheduled_start: job.starts_at,
    reported_start: localClock(job.starts_at),
    reported_end: localClock(job.ends_at),
    reported_area: job.worked_acres ?? job.booked_acres,
    booking_status: job.status,
    // Booking status and inspection outcome are separate concepts.
    inspection_status: job.status === 'COMPLETED' ? 'VERIFIED'
      : (job.status === 'AWAITING_CONFIRMATION' || job.report_submitted) ? 'SUBMITTED' : 'PENDING',
  };
}

function localClock(value) {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(value));
}
