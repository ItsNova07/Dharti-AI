# API contract

All routes start with `/api`. Swagger at `/docs` has every field. This page covers what Swagger can't.

## Conventions

The frontend API client adapts backend response DTOs into the display shapes used by the existing screens. It does not ask the backend to accept UI-only names such as `farmer_name`, `invoice_id` or `machine_names` in write requests. Backend request schemas remain authoritative.

- IDs are strings. A **job ID is the booking ID**.
- Money is integer paise. Durations are minutes. Land is acres.
- Send timestamps with an offset. Responses use `+05:30`.
- Unknown field names are rejected.
- `client_event_id` is made by the client, 8 to 100 characters. Reuse it when retrying. A first save returns 201, or the same record on a retry.

Every error has the same shape:

```json
{"error": {"code": "SCHEDULE_CONFLICT", "message": "Tractor 1 is out of service", "fields": ["machine_id"]}}
```

| Status | Meaning | What the client should do |
| --- | --- | --- |
| 401 | Not signed in | Show sign-in |
| 403 | Role not allowed | Ask the owner |
| 409 | Something changed | Refresh, then try again |
| 422 | Input problem | Highlight `fields` |

## Routes

| Route | Who | Notes |
| --- | --- | --- |
| `GET /health` | Anyone | 503 if the database is down |
| `POST /callbacks` | Any role | `phone`, `client_event_id`. Never touches a job |
| `GET /callbacks`, `POST /callbacks/{id}/done` | Office | |
| `GET /sms?phone=` | Office | Simulated messages only |
| `GET /farmers`, `POST /farmers`, `POST /farmers/{id}/fields` | Office | A phone can match several farmers |
| `GET /machines`, `/attachments`, `/operators` | Office | |
| `GET /me` | Any role | Role, and the linked operator if there is one |
| `PUT /operators/{id}/login` | Owner | `{"user_id": "<Supabase user ID>"}`. Null removes the link |
| `POST /operators` | Owner | `name`, `phone`, `shift_start`, `shift_end` (India time, `"08:00"`) and optional `hourly_wage_paise` |
| `PATCH /operators/{id}` | Owner | Only changed fields. `{"active": false}` when they leave. 409 `OPERATOR_HAS_JOBS` if confirmed jobs need a new slot. Ask the owner, then resend with `"reschedule_jobs": true` and plan them with `/scheduling/recover` |
| `POST /operators/{id}/invite` | Owner, real login | `{"email": "..."}`. Emails an invitation and links the login |
| `GET /staff` | Owner, real login | Owners and staff: `user_id`, `email`, `role`, `active`, `last_sign_in_at` |
| `POST /staff` | Owner, real login | `{"email": "..."}`. Emails an invitation, or gives the staff role to a confirmed account that has none |
| `PATCH /staff/{user_id}` | Owner, real login | `{"active": false}` blocks a staff login, `true` restores it |
| `POST /ai/voice-booking` | Office | Multipart `audio` |
| `POST /ai/text-booking` | Office | `{"text": "..."}` |
| `POST /bookings`, `GET /bookings?status=`, `GET /bookings/{id}` | Office | |
| `PATCH /bookings/{id}` | Office | Save changes to a draft. Null clears a detail |
| `GET /bookings/{id}/events` | Office | Who did what, and why |
| `POST /bookings/{id}/verify` | Office | Send only corrected or confirmed fields; verifier is derived from the authenticated user |
| `POST /bookings/{id}/cancel` | Office | Needs `reason`. Frees the slot |
| `POST /scheduling/generate` | Office | `{"day": "2027-01-07"}` |
| `POST /scheduling/recover` | Office | Same, only for `RESCHEDULE_REQUIRED` |
| `POST /schedules/confirm` | Office | Send a proposal back as received |
| `GET /schedules?day=` | Office | |
| `POST /jobs/{id}/invoice` | Office | Discounts above the limit need the owner |
| `GET /prices` | Anyone | Fixed price list, with Hindi names |
| `GET /jobs` | Office | Confirmed slots, with the operator's readings once they arrive |
| `GET /invoices`, `GET /invoices/{id}`, `POST /payments` | Office | `savings_message` is null without a discount |
| `GET /khata?village=`, `GET /khata/{farmer_id}` | Office | Dues, and one farmer's ledger |
| `GET /reports/dashboard?period=&day=` | Office | `day`, `week` or `season`; returns aggregate totals, not a historical time series |
| `GET /payroll?first_day=&last_day=` | Office | |
| `/member3/*` | Office | Member 3's routes as written |

"Office" is staff or owner.

## Member 1: admin pages

1. Post audio to `/ai/voice-booking`. Show `transcript` and `heard` beside `draft`.
2. Post `draft` unchanged to `/bookings`. It returns the ID.
3. Highlight `missing_fields`. These are empty **or doubtful**. To clear one, include it in the verify request, even if its value is right.
4. Show `proposals` and `deferred` from `/scheduling/generate`. Confirm proposals from the top down.
5. On `PRIORITY_REASON_REQUIRED`, ask staff why they are skipping the queue and resend with `priority_reason`.
6. On `EXCLUSION_DECISION_REQUIRED`, ask how many stuck minutes to exclude and resend with `approved_excluded_minutes`.
7. On `AREA_NOT_RECORDED`, the operator must record the area worked before billing.

Verifying a booking sends an SMS with the queue number and an **estimated** price. The number is the place among waiting requests for the same kind of machine, so it can differ from `queue_position` in a day's plan.

## Member 3: AI and scheduling

`backend/member3.py` is a copy of `examples/member3/backend/member3.py` on `main` with three changes. `draft()` keeps a date that the AI returns with a time, and tells the AI what कल and परसों mean. `draft()` also returns `service_time`, the spoken start time as `HH:MM`. `schedule()` carries on without a forecast and lists those jobs in `weather_unchecked`. Keep all three when copying a newer version. The archived `archive/member3-v1/member3.py` is an older version. Office sign-in protects its routes here, so `MEMBER3_KEY` is not needed.

Do not use `/member3/records`, `/report` or `/ask` for real totals. They keep a separate job log, so they can disagree with `/payments` and `/reports/dashboard`.

The backend depends on:

- `voice`, `draft`, `Message` and the keys `booking` and `transcript`
- `Plan`, `Machine`, `Job`, `schedule` and the keys `solver`, `scheduled`, `deferred` and `weather_unchecked`

`services/drafts.py` turns the AI's text into IDs. "Tractor" alone is left blank, because it could be rotavator or seed drill work. A clearly spoken time is kept. Without one, 09:00 is suggested and flagged for staff. A time that has already passed is flagged too.

`services/planner.py` pairs each machine with one attachment and one operator before calling the planner. Known limits:

- A machine gets one service per round. Confirm, then generate again for the next.
- Free time before an already confirmed job is not used.
- Moving an attachment or operator between machines is not counted as travel.
- `MINUTES_PER_ACRE` in `models/enums.py` is a **guess**. Please confirm it.

With `DEMO_MODE=true` planning uses estimated distances and no weather. Otherwise field coordinates go to Open-Meteo and OSRM. Send `"mode"` to choose. If the forecast is unavailable, planning continues and the proposal's `reason` says the weather could not be checked. Travel times are still required.

## Member 4: field operations

Add your routers in `main.py`. Tables are ready in `models/`.

- **Today's jobs:** read active `Reservation` rows for the operator.
- **Signed-in operator:** add `operator: CurrentOperator` (from `auth`) to a route to get the operator's own row. It refuses other roles, unlinked logins and inactive operators. In demo mode this is `OP1`, or send `X-Demo-Operator: OP2`.
- **Sync:** write one `JobRecord` per booking with a unique `client_event_id`. Send `area_acres`, the area actually worked: seed drill and harvester jobs cannot be billed without it. Move the booking from `SCHEDULED` to `IN_PROGRESS`, then `AWAITING_CONFIRMATION`.
- **Confirm:** set the booking to `COMPLETED`. Billing refuses anything else.
- **Breakdown:** set the machine to `BREAKDOWN` and its unfinished `SCHEDULED` bookings to `RESCHEDULE_REQUIRED`. Leave their reservations alone. Confirming a replacement releases the old slot, and any other displaced booking's old slot that is in the way.
- **Operator limits:** `/breakdowns` accepts only a machine the operator holds for unfinished work or a job today. `/diesel` accepts only a machine the operator has been assigned, and only their own `booking_id`. Anything else gets 403 `NOT_YOUR_MACHINE`.
- **Early work:** a report may finish before the booked time, but not before the booked day.
- Lock the booking first with `services.bookings.lock_booking`, and record changes with `log_event`.

## Status transitions

| From | To | By |
| --- | --- | --- |
| `PENDING_VERIFICATION` | `QUEUED` | Verify |
| `QUEUED`, `RESCHEDULE_REQUIRED` | `SCHEDULED` | Confirm schedule |
| `SCHEDULED` | `IN_PROGRESS`, `RESCHEDULE_REQUIRED` | Member 4 |
| `IN_PROGRESS` | `AWAITING_CONFIRMATION` | Member 4 |
| `AWAITING_CONFIRMATION` | `COMPLETED` | Member 4 |
| Any before `IN_PROGRESS` | `CANCELLED` | Cancel |

## Frontend integration notes

- The office booking inbox is built from `GET /bookings?status=PENDING_VERIFICATION`; there is no separate `/bookings/drafts` backend route.
- Farmer and field identifiers are `id` in backend DTOs. The frontend adapter exposes `farmer_id` and `field_id` to the existing form controls.
- Voice booking uses `POST /ai/voice-booking`, then the simulator saves the returned `draft` with `POST /bookings`.
- Schedule generation is day-based and returns `proposals[]` plus `deferred[]`. The browser selects the proposal matching the booking and confirms the complete allocation.
- The backend does not currently implement `POST /bookings/{id}/priority`; the real-backend UI hides queue reordering. The mock demo retains its sample-only priority feature.
- Invoice and job display names are joined by the frontend adapter from the backend reference endpoints. Payment writes use `method`, and the nested `PaymentResult` is converted to the invoice view model.
- Booking creation accepts an optional source (WALK_IN, MISSED_CALL or VOICE_NOTE). The creation event preserves it. Older records default to WALK_IN.
- The simulator requires office access for shared records. Dashboard scheduled_today counts active scheduled reservations starting on the current India calendar day.
