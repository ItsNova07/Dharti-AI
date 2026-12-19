// Synthetic sample data shaped exactly like the API responses described in
// docs/api-contract.md. No real names, phone numbers or recordings.
// Ramesh's draft is the README's shared example, word for word.

const pad = (n) => String(n).padStart(2, '0')

/** ISO timestamp in IST for today + dayOffset at "HH:MM". */
export function istAt(dayOffset, hhmm, now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60000) // shift so UTC getters read IST wall clock
  ist.setUTCDate(ist.getUTCDate() + dayOffset)
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}T${hhmm}:00+05:30`
}
const minutesAgo = (m, now) => new Date(now.getTime() - m * 60000).toISOString()

export const VILLAGE_TRAVEL_MINUTES = { Rampur: 25, Khajuri: 35, Bhagwanpur: 40 }

export function createFixtures(now = new Date()) {
  const at = (d, t) => istAt(d, t, now)

  const farmers = [
    { farmer_id: 'F001', name: 'Ramesh Yadav', village: 'Rampur', phone_last4: '4410', fields: [
      { field_id: 'FL001', name: 'Canal-side plot', area_acres: 6.2 },
      { field_id: 'FL002', name: 'Behind the school', area_acres: 3 },
    ] },
    { farmer_id: 'F002', name: 'Sunita Devi', village: 'Khajuri', phone_last4: '2287', fields: [
      { field_id: 'FL003', name: 'Home field', area_acres: 2.6 },
    ] },
    { farmer_id: 'F003', name: 'Mohan Lal Patel', village: 'Rampur', phone_last4: '9054', fields: [
      { field_id: 'FL004', name: 'North plot', area_acres: 8 },
    ] },
    { farmer_id: 'F004', name: 'Harpal Singh', village: 'Bhagwanpur', phone_last4: '6612', fields: [
      { field_id: 'FL005', name: 'Tubewell block', area_acres: 4.5 },
    ] },
    { farmer_id: 'F005', name: 'Kamla Devi', village: 'Khajuri', phone_last4: '3398', fields: [
      { field_id: 'FL006', name: 'East strip', area_acres: 3.4 },
    ] },
    { farmer_id: 'F006', name: 'Gurpreet Kaur', village: 'Bhagwanpur', phone_last4: '1176', fields: [
      { field_id: 'FL007', name: 'Mango side', area_acres: 4 },
    ] },
    { farmer_id: 'F007', name: 'Ram Kishan', village: 'Rampur', phone_last4: '8023', fields: [
      { field_id: 'FL008', name: 'Pond field', area_acres: 3.2 },
    ] },
    { farmer_id: 'F008', name: 'Bablu Yadav', village: 'Rampur', phone_last4: '5530', fields: [
      { field_id: 'FL009', name: 'Road plot', area_acres: 2 },
    ] },
    { farmer_id: 'F009', name: 'Shyam Lal', village: 'Bhagwanpur', phone_last4: '4471', fields: [
      { field_id: 'FL010', name: 'Big field', area_acres: 5.5 },
    ] },
  ]

  const drafts = [
    {
      draft_ref: 'DR-501',
      id: null,
      source: 'VOICE_NOTE',
      received_at: minutesAgo(18, now),
      transcript: 'नमस्ते, मैं रामपुर से रमेश बोल रहा हूँ। सात तारीख़ को सुबह नौ बजे पाँच एकड़ में रोटावेटर चाहिए।',
      transcript_en: "Hello, this is Ramesh from Rampur. I need a rotavator on five acres on the 7th at 9 in the morning.",
      transcript_is_fixture: true,
      farmer_id: 'F001',
      field_id: 'FL001',
      village: 'Rampur',
      service: 'TRACTOR_ROTAVATOR',
      area_acres: 5,
      requested_start: '2027-01-07T09:00:00+05:30',
      status: 'PENDING_VERIFICATION',
      missing_fields: [],
      notes: '',
    },
    {
      draft_ref: 'DR-502',
      id: null,
      source: 'MISSED_CALL',
      received_at: minutesAgo(64, now),
      transcript: 'चार बीघा में बीज बोने वाली मशीन चाहिए, नौ तारीख़ को सुबह।',
      transcript_en: 'I need the seed drill for four bigha, on the 9th in the morning.',
      transcript_is_fixture: true,
      farmer_id: 'F002',
      field_id: 'FL003',
      village: 'Khajuri',
      service: 'SEED_DRILL',
      area_acres: null,
      area_hint: { value: 4, unit: 'bigha', acres: 2.5, rule: 'Khajuri: 1 bigha = 0.625 acre' },
      requested_start: '2027-01-09T08:00:00+05:30',
      status: 'PENDING_VERIFICATION',
      missing_fields: ['area_acres'],
      notes: '',
    },
    {
      draft_ref: 'DR-503',
      id: null,
      source: 'VOICE_NOTE',
      received_at: minutesAgo(140, now),
      transcript: 'मोहन लाल बोल रहा हूँ, उत्तर वाले खेत में छह एकड़ जुताई करनी है, मंगलवार या बुधवार को।',
      transcript_en: "This is Mohan Lal. I need six acres tilled in the north plot, on Tuesday or Wednesday.",
      transcript_is_fixture: true,
      farmer_id: 'F003',
      field_id: 'FL004',
      village: 'Rampur',
      service: 'TRACTOR_ROTAVATOR',
      area_acres: 6,
      requested_start: null,
      ambiguity: 'The farmer said "Tuesday or Wednesday". Call back to fix the day before verifying.',
      status: 'PENDING_VERIFICATION',
      missing_fields: ['requested_start'],
      notes: '',
    },
    {
      draft_ref: 'DR-504',
      id: null,
      source: 'MISSED_CALL',
      received_at: minutesAgo(205, now),
      transcript: 'भगवानपुर से बोल रहे हैं, तीन एकड़ गेहूँ कटाई के लिए हार्वेस्टर चाहिए।',
      transcript_en: 'Calling from Bhagwanpur, we need the harvester for three acres of wheat.',
      transcript_is_fixture: true,
      caller_phone_last4: '7731',
      farmer_id: null,
      field_id: null,
      village: 'Bhagwanpur',
      service: 'HARVESTER',
      area_acres: 3,
      requested_start: '2027-01-12T08:00:00+05:30',
      status: 'PENDING_VERIFICATION',
      missing_fields: ['farmer_id', 'field_id'],
      notes: '',
    },
  ]

  const bookings = [
    {
      id: 'B-1038', farmer_id: 'F005', field_id: 'FL006', village: 'Khajuri', service: 'TRACTOR_ROTAVATOR',
      area_acres: 3.4, requested_start: '2027-01-07T09:00:00+05:30', status: 'QUEUED',
      verified_at: minutesAgo(60 * 26, now), verified_by: 'Anjali Sharma', queue_position: 2, priority_change: null,
    },
    {
      id: 'B-1041', farmer_id: 'F009', field_id: 'FL010', village: 'Bhagwanpur', service: 'SEED_DRILL',
      area_acres: 5.5, requested_start: '2027-01-08T07:30:00+05:30', status: 'QUEUED',
      verified_at: minutesAgo(60 * 5, now), verified_by: 'Anjali Sharma', queue_position: 1,
      priority_change: {
        from_position: 2, to_position: 1, reason: 'Wheat must be sown by 10 Jan.',
        changed_by: 'Prakash Verma', changed_at: minutesAgo(60 * 4, now),
      },
    },
  ]

  const machines = [
    { machine_id: 'T-01', name: 'Mahindra 575 DI', kind: 'tractor', status: 'IN_USE', note: 'With Mohan Lal, Rampur' },
    { machine_id: 'T-02', name: 'Swaraj 744 FE', kind: 'tractor', status: 'AVAILABLE', note: 'At the yard' },
    { machine_id: 'RV-01', name: 'Rotavator 7 ft', kind: 'attachment', status: 'IN_USE', note: 'On T-01' },
    { machine_id: 'SD-01', name: 'Seed drill 11-row', kind: 'attachment', status: 'AVAILABLE', note: 'At the yard' },
    { machine_id: 'HV-01', name: 'Combine harvester', kind: 'harvester', status: 'MAINTENANCE', note: 'Hydraulic hose, back 9 Jan' },
  ]

  const operators = [
    { operator_id: 'OP-01', name: 'Suresh Kumar' },
    { operator_id: 'OP-02', name: 'Vijay Pal' },
  ]

  // Allocations already committed (ISO strings). Kept separate so the confirm
  // endpoint can recheck overlaps, like the database transaction will.
  const reservations = [
    { resource_id: 'T-01', booking_id: 'B-1031', start: at(0, '07:15'), end: at(0, '12:30') },
    { resource_id: 'RV-01', booking_id: 'B-1031', start: at(0, '07:15'), end: at(0, '12:30') },
    { resource_id: 'OP-01', booking_id: 'B-1031', start: at(0, '07:15'), end: at(0, '12:30') },
    { resource_id: 'T-02', booking_id: 'B-1035', start: at(0, '14:00'), end: at(0, '15:40') },
    { resource_id: 'SD-01', booking_id: 'B-1035', start: at(0, '14:00'), end: at(0, '15:40') },
    { resource_id: 'OP-02', booking_id: 'B-1035', start: at(0, '14:00'), end: at(0, '15:40') },
  ]

  const jobs = [
    {
      job_id: 'J-2206', booking_id: 'B-1031', farmer_id: 'F003', village: 'Rampur', service: 'TRACTOR_ROTAVATOR',
      area_acres: 4, operator_id: 'OP-01', machine_ids: ['T-01', 'RV-01'], status: 'IN_PROGRESS',
      scheduled_start: at(0, '07:15'), scheduled_end: at(0, '12:30'),
      started_at: at(0, '07:40'), meter_start: 640.5, meter_end: null, stuck_minutes: 0, stuck_approved: null,
      photos: 1, last_sync_at: minutesAgo(22, now), pending_events: 0,
      timeline: [
        { status: 'SCHEDULED', at: at(-1, '16:20') },
        { status: 'IN_PROGRESS', at: at(0, '07:40') },
      ],
    },
    {
      job_id: 'J-2207', booking_id: 'B-1035', farmer_id: 'F008', village: 'Rampur', service: 'SEED_DRILL',
      area_acres: 2, operator_id: 'OP-02', machine_ids: ['T-02', 'SD-01'], status: 'SCHEDULED',
      scheduled_start: at(0, '14:00'), scheduled_end: at(0, '15:40'),
      started_at: null, meter_start: null, meter_end: null, stuck_minutes: 0, stuck_approved: null,
      photos: 0, last_sync_at: null, pending_events: 0,
      timeline: [{ status: 'SCHEDULED', at: at(-1, '18:05') }],
    },
    {
      job_id: 'J-2204', booking_id: 'B-1029', farmer_id: 'F006', village: 'Bhagwanpur', service: 'TRACTOR_ROTAVATOR',
      area_acres: 4, operator_id: 'OP-02', machine_ids: ['T-02', 'RV-01'], status: 'AWAITING_CONFIRMATION',
      scheduled_start: at(-1, '08:00'), scheduled_end: at(-1, '12:30'),
      started_at: at(-1, '08:10'), meter_start: 1204, meter_end: 1208, stuck_minutes: 30, stuck_approved: null,
      stuck_reason: 'Tractor stuck in wet soil near the channel',
      photos: 2, last_sync_at: at(-1, '13:02'), pending_events: 0,
      timeline: [
        { status: 'SCHEDULED', at: at(-3, '11:00') },
        { status: 'IN_PROGRESS', at: at(-1, '08:10') },
        { status: 'AWAITING_CONFIRMATION', at: at(-1, '12:40') },
      ],
    },
    {
      job_id: 'J-2198', booking_id: 'B-1024', farmer_id: 'F004', village: 'Bhagwanpur', service: 'HARVESTER',
      area_acres: 4.2, operator_id: 'OP-01', machine_ids: ['HV-01'], status: 'COMPLETED',
      scheduled_start: at(-3, '08:00'), scheduled_end: at(-3, '12:30'),
      started_at: at(-3, '08:05'), meter_start: 2210, meter_end: 2214.5, stuck_minutes: 0, stuck_approved: null,
      photos: 3, last_sync_at: at(-3, '12:51'), pending_events: 0,
      timeline: [
        { status: 'SCHEDULED', at: at(-5, '10:00') },
        { status: 'IN_PROGRESS', at: at(-3, '08:05') },
        { status: 'AWAITING_CONFIRMATION', at: at(-3, '12:35') },
        { status: 'COMPLETED', at: at(-3, '13:10') },
      ],
    },
    {
      job_id: 'J-2201', booking_id: 'B-1027', farmer_id: 'F002', village: 'Khajuri', service: 'SEED_DRILL',
      area_acres: 2.5, operator_id: 'OP-02', machine_ids: ['T-02', 'SD-01'], status: 'COMPLETED',
      scheduled_start: at(-2, '09:00'), scheduled_end: at(-2, '10:50'),
      started_at: at(-2, '09:12'), meter_start: 1199.5, meter_end: 1201.2, stuck_minutes: 0, stuck_approved: null,
      photos: 1, last_sync_at: at(-2, '11:04'), pending_events: 0,
      timeline: [
        { status: 'SCHEDULED', at: at(-4, '15:30') },
        { status: 'IN_PROGRESS', at: at(-2, '09:12') },
        { status: 'AWAITING_CONFIRMATION', at: at(-2, '10:58') },
        { status: 'COMPLETED', at: at(-2, '11:20') },
      ],
    },
  ]

  const invoices = [
    {
      invoice_id: 'INV-3301', job_id: 'J-2198', farmer_id: 'F004', village: 'Bhagwanpur', service: 'HARVESTER',
      issued_at: at(-3, '13:30'), lines: [{ description: 'Harvester, 4.2 acres × ₹2,000', amount_paise: 840000 }],
      discount_paise: 0, discount_approved_by: null, total_paise: 840000, paid_paise: 500000, status: 'PARTIAL',
      payments: [{ payment_id: 'P-901', amount_paise: 500000, mode: 'UPI', at: at(-3, '13:40') }],
    },
    {
      invoice_id: 'INV-3302', job_id: 'J-2201', farmer_id: 'F002', village: 'Khajuri', service: 'SEED_DRILL',
      issued_at: at(-2, '11:30'), lines: [{ description: 'Seed drill, 2.5 acres × ₹900', amount_paise: 225000 }],
      discount_paise: 0, discount_approved_by: null, total_paise: 225000, paid_paise: 225000, status: 'PAID',
      payments: [{ payment_id: 'P-904', amount_paise: 225000, mode: 'CASH', at: at(-2, '11:35') }],
    },
    {
      invoice_id: 'INV-3297', job_id: 'J-2189', farmer_id: 'F007', village: 'Rampur', service: 'TRACTOR_ROTAVATOR',
      issued_at: at(-9, '17:10'),
      lines: [{ description: 'Tractor + rotavator, 3 h × ₹1,000', amount_paise: 300000 }],
      discount_paise: 20000, discount_approved_by: 'Admin', total_paise: 280000, paid_paise: 0, status: 'UNPAID',
      payments: [],
    },
  ]

  return { farmers, drafts, bookings, machines, operators, reservations, jobs, invoices,
    proposals: [], seenEvents: {}, nextBookingNo: 1044, nextJobNo: 2210, nextPaymentNo: 910 }
}

// Report series are illustrative history; outstanding dues are computed live from invoices.
export const DASHBOARD_SERIES = {
  day: [
    { label: 'Mon', billed_paise: 410000, collected_paise: 300000, acres: 6 },
    { label: 'Tue', billed_paise: 520000, collected_paise: 520000, acres: 7.5 },
    { label: 'Wed', billed_paise: 225000, collected_paise: 225000, acres: 2.5 },
    { label: 'Thu', billed_paise: 840000, collected_paise: 500000, acres: 4.2 },
    { label: 'Fri', billed_paise: 360000, collected_paise: 180000, acres: 5 },
    { label: 'Sat', billed_paise: 0, collected_paise: 120000, acres: 0 },
    { label: 'Today', billed_paise: 0, collected_paise: 0, acres: 4 },
  ],
  week: [
    { label: '24 Nov', billed_paise: 1650000, collected_paise: 1400000, acres: 19 },
    { label: '1 Dec', billed_paise: 2240000, collected_paise: 1980000, acres: 26.5 },
    { label: '8 Dec', billed_paise: 1890000, collected_paise: 1610000, acres: 22 },
    { label: '15 Dec', billed_paise: 2355000, collected_paise: 1845000, acres: 29.2 },
  ],
  season: [
    { label: 'Oct', billed_paise: 6120000, collected_paise: 5840000, acres: 71 },
    { label: 'Nov', billed_paise: 8870000, collected_paise: 8010000, acres: 104 },
    { label: 'Dec', billed_paise: 7340000, collected_paise: 6120000, acres: 88.4 },
  ],
}
