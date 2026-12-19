// Synthetic business records for local UI development.
export const demoOperators = [
  { id: 'OP001', name: 'Asha Patel', village: 'Rampur' },
  { id: 'OP002', name: 'Vikram Rao', village: 'Dewas' },
  { id: 'OP003', name: 'Neha Sharma', village: 'Sanwer' }
];

export const demoAssignments = [
  {
    id: 'J001', operator_id: 'OP001', farmer_name: 'Ramesh', village: 'Rampur',
    field_id: 'FL001', service: 'TRACTOR_ROTAVATOR', machine_name: 'Tractor 01',
    scheduled_start: '2027-01-07T09:00:00+05:30', reported_start: '09:00',
    reported_end: '13:00', reported_area: 5, inspection_status: 'PENDING'
  },
  {
    id: 'J002', operator_id: 'OP002', farmer_name: 'Meena', village: 'Dewas',
    field_id: 'FL002', service: 'SEED_DRILL', machine_name: 'Seed Drill 02',
    scheduled_start: '2027-01-07T14:00:00+05:30', reported_start: '14:00',
    reported_end: '16:00', reported_area: 3, inspection_status: 'PENDING'
  },
  {
    id: 'J003', operator_id: 'OP001', farmer_name: 'Suresh', village: 'Rampur',
    field_id: 'FL003', service: 'COMBINE_HARVESTER', machine_name: 'Harvester 01',
    scheduled_start: '2027-01-06T08:00:00+05:30', reported_start: '08:00',
    reported_end: '10:00', reported_area: 2, inspection_status: 'VERIFIED',
    inspection: { start: '08:00', end: '10:00', stuckMinutes: '0', notes: 'Work matches report.', outcome: 'VERIFIED', photo: '' }
  },
  {
    id: 'J004', operator_id: 'OP003', farmer_name: 'Anita', village: 'Sanwer',
    field_id: 'FL004', service: 'TRACTOR_ROTAVATOR', machine_name: 'Tractor 03',
    scheduled_start: '2027-01-08T10:00:00+05:30', reported_start: '10:00',
    reported_end: '12:30', reported_area: 4, inspection_status: 'PENDING'
  }
];
