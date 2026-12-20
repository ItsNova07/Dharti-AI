# Main Branch Workflow Review — Dharti AI

**Review date:** 19 December 2026  
**Reviewed branch:** `main`  
**Reviewed commit:** `a7e5f0448fd3d8ff56e2dae5ea427e996945be60`  
**Scope:** Files present in `main` only. This is a source-level integration review, not a claim that the application has passed a live end-to-end run.

## Executive summary

The repository has a substantial implementation across the React application, FastAPI backend, database models/migrations, AI intake and scheduling, operator workflow, and mock API. The main remaining risk is integration: several frontend screens send or expect different API contracts from the real FastAPI routes.

**Do not treat the real-backend demo as end-to-end ready until the P0 contract and workflow issues below are resolved.** In particular, the current booking intake/inbox, scheduling approval, office jobs, billing/payment, and dashboard flows do not line up between frontend and backend.

## Priority key

- **P0 — Demo blocker:** core workflow fails or a screen cannot consume the real API response.
- **P1 — Important:** workflow is incomplete, permissions are inconsistent, or data can be misleading.
- **P2 — Cleanup / hardening:** documentation, maintainability, or additional verification.

---

## 1. P0 — Core workflow blockers

### M2-01 — Booking create/edit payload contains fields rejected by FastAPI

**Files**
- `frontend/src/admin/bookings/draftForm.js`
- `frontend/src/admin/bookings/DraftReview.jsx`
- `backend/schemas/bookings.py`
- `backend/schemas/common.py`

The frontend sends `draft_ref` and `notes` in the create, edit, and verify payload. The backend `BookingDraft`, `EditBooking`, and `VerifyBooking` schemas do not define those fields. Shared input schemas use Pydantic `extra="forbid"`, so these unknown fields are rejected rather than ignored. The verify call also sends `verified_by`, while the backend derives the verifier from the authenticated user.

**Required**
1. Decide whether notes are part of the persistent booking model. If yes, add the SQLAlchemy field, migration, Pydantic schemas and response field. If not, remove notes from persisted requests/UI.
2. Do not send `draft_ref` to the booking API unless the backend has a corresponding persisted draft reference.
3. Remove `verified_by` from the client request; retain server-side actor attribution.
4. Add API tests for create, edit and verify using the exact frontend payloads.

### M2-02 — Booking inbox endpoint is missing

**Files**
- `frontend/src/services/api.js`
- `frontend/src/admin/bookings/BookingsPage.jsx`
- `backend/routers/bookings.py`
- `backend/services/drafts.py`

The frontend calls `GET /bookings/drafts`. The real backend exposes `GET /bookings`, but no `GET /bookings/drafts` route is registered. The backend's `BookingOut` is not the inbox shape expected by the frontend (`draft_ref`, `source`, `received_at`, `farmer_name`, transcript and missing-field presentation).

**Required**
1. Implement a persistent draft/inbox contract and endpoint, or change the frontend to use a clearly defined existing booking response.
2. Ensure a new walk-in draft can be created, reloaded and edited after a browser refresh.
3. Ensure verified items leave the pending inbox based on server state, not only local React state.
4. Add tests for empty inbox, pending drafts, refresh, concurrent verification and already-verified drafts.

### M2-03 — Farmer and field identifiers do not match

**Files**
- `frontend/src/admin/bookings/DraftReview.jsx`
- `backend/schemas/resources.py`

The review form looks for `farmer.farmer_id` and `field.field_id`. The real API returns `FarmerOut.id` and `FieldOut.id`. As a result, farmer/field option values and lookups can be undefined in real-backend mode.

**Required**
Use `id` consistently in the frontend, or add one explicit API adapter that maps the backend response to the UI model. Add a test with the real `FarmerOut` shape.

### M2-04 — AI voice booking is calling the wrong endpoint for the shared workflow

**Files**
- `frontend/src/services/api.js`
- `frontend/src/farmer-simulator/FarmerSimulator.jsx`
- `backend/routers/bookings.py`
- `backend/member3.py`
- `backend/services/drafts.py`

The frontend calls `POST /member3/voice`. That route returns Member 3's raw extraction shape (`status`, `booking`, `missing`, `transcript`). The shared office workflow is implemented at `POST /ai/voice-booking`, which calls `to_booking_draft()` and returns the normalized `VoiceDraftOut` shape. The raw Member 3 route also does not persist a booking draft or place it in the office inbox.

**Required**
1. Route the simulator through `/ai/voice-booking`.
2. Define how the returned normalized draft is saved into the shared booking/inbox store.
3. Ensure the inbox displays the transcript and missing fields from the saved draft.
4. Test Hindi audio → normalized draft → persistent inbox → staff correction → verification.

### M2-05 — Scheduling generation request and response do not match

**Files**
- `frontend/src/services/api.js`
- `frontend/src/admin/schedule/SchedulePage.jsx`
- `frontend/src/admin/schedule/ProposalCard.jsx`
- `backend/routers/schedules.py`
- `backend/schemas/schedules.py`

The frontend sends `POST /scheduling/generate` with `{ booking_id }`. The backend requires `{ day, mode }` and returns a day-level `ScheduleOut` containing `proposals[]` and `deferred[]`. The UI expects one proposal object with `start`, `end`, `machine_name`, `operator_name` and related display fields. The backend proposal uses `starts_at`, `ends_at`, `machine_id`, `operator_id`, and does not include the display names expected by the card.

The backend queue response also uses `BookingOut`, which does not include `farmer_name`, `queue_position`, or `priority_change`, although the queue UI reads them.

**Required**
1. Agree whether generation is per-day or per-booking. The current backend is per-day; update the UI accordingly or deliberately change the backend contract.
2. Consume `proposals[]` and match each proposal to its booking.
3. Add the required farmer, queue-position and resource display data to the response or enrich it through a frontend adapter.
4. Handle deferred bookings explicitly.
5. Add contract tests for multiple proposals, deferred jobs and empty schedules.

### M2-06 — Schedule confirmation sends a proposal ID instead of the required allocation

**Files**
- `frontend/src/admin/schedule/SchedulePage.jsx`
- `frontend/src/services/api.js`
- `backend/schemas/schedules.py`
- `backend/routers/schedules.py`

The UI sends `{ proposal_id, booking_id, approved_by }`. The backend `ConfirmSchedule` requires `booking_id`, `machine_id`, `attachment_id`, `operator_id`, `starts_at`, `ends_at`, and `travel_minutes` (plus optional `priority_reason`). It does not accept `proposal_id` or `approved_by`.

The backend confirmation response is a `ReservationOut`, while the UI expects `schedule_id`, `job_id`, `operator_name` and `sms_preview`.

**Required**
1. Send the selected proposal's actual allocation fields.
2. Derive the approving actor on the server.
3. Return the fields needed by the approved-item UI, or adapt the UI to `ReservationOut`.
4. Recheck conflicts at confirmation time (the backend already does this; preserve it).
5. Add tests for successful confirmation, stale proposal conflict and priority reason enforcement.

### M2-07 — Dashboard response contract is incompatible

**Files**
- `frontend/src/admin/OverviewPage.jsx`
- `frontend/src/admin/AdminLayout.jsx`
- `frontend/src/admin/schedule/SchedulePage.jsx`
- `backend/routers/reports.py`
- `backend/schemas/billing.py`

The frontend expects nested `totals`, `counts`, `series`, `village_dues` with farmer details, and `machines`. The backend `DashboardOut` returns flat aggregate fields, `village_dues` without farmer breakdown, and `bookings_by_status`; it does not return `totals`, `counts`, `series`, or `machines`.

This breaks overview rendering and the navigation badges. The schedule page also reads `fleet.data.machines` from this endpoint.

**Required**
Define one authoritative dashboard contract. Either extend the backend response/schema and query the required data, or add a frontend adapter and separate fleet query. Do not leave the mock dashboard response as the implicit production contract.

### M2-08 — Office jobs API does not return the shape consumed by JobsPage

**Files**
- `frontend/src/admin/jobs/JobsPage.jsx`
- `backend/routers/billing.py`
- `backend/schemas/billing.py`

The UI reads `farmer_name`, `area_acres`, `scheduled_start`, `scheduled_end`, `operator_name`, `machine_ids`, `machine_names`, `stuck_approved`, `photos`, `timeline`, and other mock-oriented fields. The backend `JobOut` returns `farmer_id`, `booked_acres`, `starts_at`, `ends_at`, `machine_id`, `attachment_id`, `operator_id`, meter readings and a smaller set of fields.

The UI calls array methods such as `job.machine_ids.join()` and `job.machine_names.join()`, which can fail when those properties are absent.

**Required**
Create an office-facing job response that includes the required joined display data and event history, or adapt the page to the actual `JobOut` contract. Keep operator-facing `FieldJobOut` separate if its data requirements differ.

### M2-09 — Invoice list and payment contracts do not match the billing UI

**Files**
- `frontend/src/admin/billing/BillingPage.jsx`
- `frontend/src/services/api.js`
- `backend/routers/billing.py`
- `backend/schemas/billing.py`

The UI expects invoice fields such as `invoice_id`, `job_id`, `farmer_name`, `service`, `village`, `lines`, and `status`. The backend `InvoiceOut` uses `id`, `booking_id`, `farmer_id`, `unit`, `quantity`, `rate_paise`, `payment_status`, and payment records with `id`, `method`, `received_at`. The frontend also expects payment rows with `payment_id`, `mode`, and `at`.

For new payments, the UI sends `mode`; the backend requires `method`. The backend returns `PaymentResult { payment, invoice }`, while the UI treats the result as a flattened invoice.

**Required**
1. Define one invoice response with farmer/service/village display fields, line items and payment history.
2. Use `method` in payment requests and align payment history field names.
3. Adapt the nested `PaymentResult` response before updating the invoice list.
4. Keep `client_event_id` retry protection and add tests for partial payment, full payment, retry and overpayment.

---

## 2. P1 — Incomplete workflows and permission issues

### M2-10 — Queue priority UI calls an endpoint that does not exist

**Files**
- `frontend/src/services/api.js`
- `frontend/src/admin/schedule/SchedulePage.jsx`
- `backend/routers/bookings.py`

The frontend calls `POST /bookings/{id}/priority`. The real backend has no such route. The mock handler implements it, so mock mode can conceal the missing real implementation.

**Required**
Implement a server-side queue reorder route with role enforcement, reason validation and an audit event, or remove/disable the feature in real mode.

### M2-11 — Missed-call callback is stored but not connected to booking intake

**Files**
- `frontend/src/farmer-simulator/FarmerSimulator.jsx`
- `frontend/src/services/api.js`
- `backend/routers/callbacks.py`
- `frontend/src/admin/bookings/BookingsPage.jsx`

The simulator can create a callback task. The backend can list callbacks, but the frontend API client has no callback-list/close functions and the booking inbox does not consume callback tasks. A callback does not itself create a booking draft, which is correct from a safety perspective, but there is no visible office step to resolve the callback into a farmer conversation/draft.

**Required**
Add an office callback queue and an explicit action to create or link a booking draft after staff identify the caller. Never auto-confirm a booking from a missed call.

### M2-12 — Operator route permits admin, but backend operator endpoints require a linked operator

**Files**
- `frontend/src/App.jsx`
- `frontend/src/admin/AdminLayout.jsx`
- `backend/auth.py`
- `backend/routers/field_jobs.py`

The frontend allows `admin` into `/operator` and links the operator app from the admin sidebar. Backend `/jobs/today` requires `CurrentOperator`, which requires role `operator` and a linked active operator record. An admin opening the operator app will be rejected.

**Required**
Either restrict the route/link to actual operators, or implement a separately authorized read-only admin preview. Do not weaken `CurrentOperator` for real operator actions.

### M2-13 — Office field-operations screen exposes operator-only actions

**Files**
- `frontend/src/admin/FieldReportsPage.jsx`
- `frontend/src/operator/FieldOperations.jsx`
- `backend/routers/field_operations.py`

The office screen renders `FieldOperations office`. In that mode, the action filter displays all actions, including fuel recording and breakdown reporting. The backend fuel and breakdown endpoints require `CurrentOperator`, so office users receive 403 for those actions.

**Required**
Separate office actions from operator actions in the UI. If office fuel entry or breakdown entry is a desired business workflow, implement a distinct office-authorized endpoint with explicit audit attribution.

### M2-14 — Operator job cards fall back to IDs instead of displaying farmer and machine names

**Files**
- `frontend/src/operator/jobAdapter.js`
- `backend/routers/field_jobs.py`
- `backend/schemas/billing.py`

`FieldJobOut` includes farmer and machine IDs, but not `farmer_name` or `machine_name`. The adapter falls back to those IDs. This is not necessarily a request failure, but it makes the operator workflow less usable and can be confusing in the field.

**Required**
Enrich the operator assignment response with farmer name and machine/attachment display names, or fetch and join the reference data in one server-side response.

### M2-15 — Mock API and real API have diverged

**Files**
- `frontend/src/services/mock/handlers.js`
- `frontend/src/services/api.js`
- relevant backend routers and schemas

The mock API supplies fields and routes that the real backend does not, including draft inbox, priority changes, proposal objects, dashboard totals/counts/series/machines, enriched jobs and invoice/payment UI shapes. Passing mock-mode tests therefore does not prove the real API integration works.

**Required**
Add contract tests that validate the frontend's request/response expectations against FastAPI schemas and routes. Treat mocks as fixtures of the real contract, not a separate implementation.

### M2-16 — Offline report workflow needs an authenticated, multi-session acceptance test

**Files**
- `frontend/src/operator/OperatorPage.jsx`
- `frontend/src/operator/offlineQueue.js`
- `frontend/src/operator/reportPayload.js`
- `backend/routers/field_reports.py`

The queue retains the same event ID on retry and the backend checks duplicate report submissions, which is a good foundation. However, the current implementation needs end-to-end verification for reload while offline, token expiry before sync, account switching on a shared device, multiple queued reports, a failed event followed by later events, and a successful server write followed by local IndexedDB failure.

**Required**
Add browser tests for those cases. Confirm the operator sees a clear pending/sent state and that the office sees exactly one report after retries.

### M2-17 — Confirm the field-work state machine against the business demo

**Files**
- `backend/routers/field_jobs.py`
- `backend/routers/field_reports.py`
- `backend/services/field_jobs.py`
- `backend/routers/billing.py`
- `frontend/src/admin/FieldReportsPage.jsx`

The implemented path is broadly: scheduled → in progress → field report received → office review/measurements → awaiting farmer confirmation → completed → invoice. Verify that every UI action is available only in the corresponding state, and that duplicate report, duplicate confirmation, edited report, cancellation/reassignment and invoice retry cases are safe.

**Required**
Add one integration test for the complete lifecycle, including a `NEEDS_REVIEW` report and the normal `VERIFIED` report path. Assert the final invoice and outstanding balance.

### M2-18 — Booking queue and confirmation responses need explicit display/audit fields

**Files**
- `backend/schemas/bookings.py`
- `backend/schemas/schedules.py`
- `backend/routers/bookings.py`
- `backend/routers/schedules.py`
- `frontend/src/admin/schedule/SchedulePage.jsx`

Beyond the main scheduling request mismatch, the frontend expects queue rank and priority history, and the post-confirmation UI expects a generated job ID, operator name and SMS preview. Those are not fields in the current `BookingOut` or `ReservationOut`.

**Required**
Agree on response DTOs for queue rows and schedule confirmation. Include server-generated values only; do not trust client-provided names or actor labels.

---

## 3. P2 — Documentation and maintainability

### DOC-01 — README describes an earlier proposed repository, not the current implementation

**File**
- `README.md`

The README says the application and setup files still need to be created and presents a proposed layout, while the repository now contains the frontend, backend, migrations, routers, tests and operator/simulator apps.

**Required**
Rewrite the README to document the current app structure, environment variables, actual startup commands, migration process, mock vs real mode, auth setup and tested demo flow.

### DOC-02 — API contract document is missing

The README references `docs/api-contract.md`, but the shared contract needs to be written and maintained against the actual routes and schemas.

**Required**
Create/maintain a single API contract covering paths, roles, request bodies, response DTOs, error responses, timestamps, IDs, state transitions and idempotency keys.

### CODE-01 — Duplicate `confirmSchedule` property in API client

**File**
- `frontend/src/services/api.js`

The `api` object declares `confirmSchedule` twice. The latter property overwrites the earlier one. Keep one canonical declaration and add a lint check for duplicate object keys.

### CODE-02 — Two Member 3 module copies create ambiguity

**Files**
- `member3.py`
- `backend/member3.py`

Both paths contain a Member 3 implementation, but the main FastAPI app imports `backend/member3.py` as `member3`. Confirm whether the root-level copy is still needed; otherwise remove it or clearly label it as legacy so contributors do not modify the wrong copy.

### TEST-01 — CI and real-backend integration must be demonstrated

The source contains backend and frontend tests, but this review did not execute them. No GitHub Actions workflow was verified during this source review.

**Required**
1. Run backend pytest against a disposable PostgreSQL database whose name ends in `_test`. The test fixture drops and recreates the `public` schema; never point it at development or production.
2. Run frontend tests and production build.
3. Add CI for backend tests, frontend tests/build and lint.
4. Run a clean database migration from zero to head.
5. Run the browser against FastAPI with `VITE_USE_MOCKS=false`; do not use mock mode as proof of integration.

---

## 4. Required end-to-end acceptance workflow

Do not mark the application complete until this sequence passes against the real FastAPI backend and PostgreSQL:

1. **Farmer callback:** simulate a missed call; verify a callback task is stored; office staff can see it and explicitly resolve it.
2. **Voice intake:** upload Hindi audio; receive the normalized shared draft; save it persistently; verify it appears in the office inbox after refresh.
3. **Manual booking:** create a walk-in booking; edit it; reload; confirm the edits persist.
4. **Verification:** staff correct farmer, field, service, acres and requested time; verify; server records the authenticated verifier and queues the booking.
5. **Queue:** office sees farmer name, booking ID, queue position and audit history; priority changes work only for authorized users and retain a reason.
6. **Scheduling:** generate a day plan; display each proposal and deferred booking; verify machine, attachment, operator, shift, travel and maintenance constraints.
7. **Approval:** approve a proposal using its actual allocation fields; server rechecks conflicts and persists the reservation; UI displays the confirmed job and simulated SMS.
8. **Operator assignment:** linked operator signs in and sees only their assignments with farmer, field and equipment details.
9. **Offline work:** start a job; go offline; record readings, stuck time, notes and photo; reload; reconnect; retry; confirm exactly one report is stored.
10. **Office review:** office can inspect the report, resolve discrepancies, enter actual meter/area measurements and record farmer confirmation.
11. **Invoice:** issue one invoice only after completion; calculate approved stuck-time exclusion and discount server-side; confirm the invoice appears in billing.
12. **Payment:** record partial payment; retry with the same event ID; verify no duplicate payment; record remaining payment; verify zero outstanding.
13. **Dashboard:** verify counts, billed/collected/outstanding totals, village dues and fleet status against database records.

## 5. Verification boundary

This review inspected the source files on `main` at the commit recorded above. It did **not** execute the frontend build, Vitest, pytest, migrations, live HTTP requests, Supabase authentication, external AI providers, camera/GPS permissions, or the full browser workflow. Findings described as contract mismatches are visible directly in the frontend calls and backend route/schema definitions; runtime-only behavior still needs the acceptance tests above.

**Recommended fix order:** M2-01 to M2-09 first; then M2-10 to M2-18; then documentation, CI and the complete acceptance workflow. Fix the API contracts before redesigning screens or rewriting working business logic.
