export const demoJobs = [
  {
    id: 'J001', booking_id: 'B001', farmer_name: 'Ramesh', village: 'Rampur',
    field_id: 'FL001', service: 'TRACTOR_ROTAVATOR', area_acres: 5,
    scheduled_start: '2027-01-07T09:00:00+05:30',
    scheduled_end: '2027-01-07T13:00:00+05:30',
    machine_name: 'Tractor 01', attachment_name: 'Rotavator 01', status: 'SCHEDULED'
  }
];

export function formatJobTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit', hourCycle: 'h23'
  }).format(date);
}

export function serviceLabel(service) {
  return ({
    TRACTOR_ROTAVATOR: 'Tractor + Rotavator',
    SEED_DRILL: 'Seed Drill',
    COMBINE_HARVESTER: 'Combine Harvester',
    SMALL_TOOLS: 'Small Tools'
  })[service] ?? service;
}
