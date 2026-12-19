export function clockMinutes(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function validateWork(values) {
  const errors = {};
  for (const key of ['start_meter', 'end_meter', 'area_acres', 'stuck_hours', 'stuck_minutes']) {
    if (values[key] === '' || values[key] == null || !Number.isFinite(Number(values[key])) || Number(values[key]) < 0)
      errors[key] = 'Enter a non-negative number.';
  }
  if (!errors.start_meter && !errors.end_meter && Number(values.end_meter) < Number(values.start_meter))
    errors.end_meter = 'End meter must be at least the start meter.';
  if (!errors.area_acres && Number(values.area_acres) <= 0)
    errors.area_acres = 'Area must be greater than zero.';
  if (!errors.stuck_hours && !Number.isInteger(Number(values.stuck_hours)))
    errors.stuck_hours = 'Enter whole hours.';
  if (!errors.stuck_minutes && (!Number.isInteger(Number(values.stuck_minutes)) || Number(values.stuck_minutes) > 59))
    errors.stuck_minutes = 'Enter whole minutes from 0 to 59.';
  const start = clockMinutes(values.start_time), end = clockMinutes(values.end_time);
  if (start === null) errors.start_time = 'Use 24-hour time, such as 09:00.';
  if (end === null) errors.end_time = 'Use 24-hour time, such as 13:00.';
  if (start !== null && end !== null) {
    const elapsed = end - start + (values.next_day ? 1440 : 0);
    if (elapsed <= 0 || elapsed > 1440) errors.end_time = 'Check the end time and next-day option.';
    else if (!errors.stuck_hours && !errors.stuck_minutes &&
      Number(values.stuck_hours) * 60 + Number(values.stuck_minutes) > elapsed)
      errors.stuck_minutes = 'Stuck duration cannot exceed the work period.';
  }
  return errors;
}

export function workPayload(values, eventId, photo) {
  return {
    client_event_id: eventId,
    start_meter: Number(values.start_meter),
    end_meter: Number(values.end_meter),
    start_time: values.start_time,
    end_time: values.end_time,
    ends_next_day: Boolean(values.next_day),
    area_acres: Number(values.area_acres),
    stuck_minutes: Number(values.stuck_hours) * 60 + Number(values.stuck_minutes),
    photo_data: photo || null
  };
}
