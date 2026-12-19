// Convert the shared JobOut response into the operator card's display shape.
export function toOperatorCard(job) {
  return {
    id: job.job_id,
    operator_id: job.operator_id,
    farmer_name: job.farmer_name || job.farmer_id,
    village: job.village,
    field_id: job.field_id || '—',
    service: job.service,
    machine_name: job.machine_name || job.machine_id,
    scheduled_start: job.starts_at,
    reported_start: null,
    reported_end: null,
    reported_area: job.worked_acres ?? job.booked_acres,
    booking_status: job.status,
    // Booking status and inspection outcome are separate concepts.
    inspection_status: job.status === 'COMPLETED' ? 'VERIFIED' : 'PENDING',
  };
}
