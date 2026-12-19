# Member 4 field operations

## Current preview

The operator dashboard shows synthetic assignments, inspection forms, drafts,
photos and submitted history. Findings are stored in browser IndexedDB. The
farmer simulator creates local callback, Hindi message and confirmation events.

## Integration status

These components replace the Member 4 placeholders in the frontend. They
currently use fixed synthetic records. Live assignment retrieval, database
submission and offline synchronization remain pending. The actual area field
required by the backend contract still needs to be agreed with the team.

The simulator sends no real calls or SMS. Diesel, breakdown, maintenance and
tool rental workflows remain pending. The existing shared app owns navigation,
layout and account handling.

## Files

Add the supporting components in the operator and farmer-simulator folders.
Replace only OperatorApp.jsx and SimulatorApp.jsx after checking the team's
latest versions. Keep App.jsx, main.jsx, shared styles and backend files intact.

## Business-logic work in progress

- `backend/services/field_operations.py` contains fuel-cost calculations,
  service-due checks, tool-return settlement and affected-booking selection.
  These helpers are not registered API routes. The default late-day rate
  equals the daily hire rate as a provisional assumption for team review.
- `frontend/src/operator/offlineQueue.js` provides a local IndexedDB queue
  with retry using the original event ID. It awaits the live submission API
  and UI integration. Server-side deduplication is still required.
- Unit tests cover these helpers. Database persistence and end-to-end
  integration remain pending.

## Field-job lifecycle service

`backend/services/field_jobs.py` records readings and completes confirmed
work using the shared booking lifecycle. The caller owns the transaction and
must establish the actor and confirmation before calling the service.
Retries with matching readings return the existing record.

This service targets the `develop` JobRecord schema with `area_acres` and
the corresponding migration. It is not yet exposed as an API. Photo storage,
live UI submission, and integration testing against PostgreSQL remain pending.
Unit tests use mocked sessions.

The field-job service also includes a day-based assignment query using the
shared JobOut shape. The frontend has a JobOut-to-card adapter. Neither is
wired to a live route yet. The operator form still needs the team's agreed
measurement fields and submission mapping.

## Integration test status

This draft branch combines the shared develop backend with the frontend from
main. Fuel fills, tool hire and maintenance/breakdown business services have
been added, together with migration 0004. They are not yet exposed by live
routes. The dashboard still uses synthetic assignments and local findings.

The frontend build and Vitest suite pass. The backend suite has one failing
project table-protection check for the new tables. The migration needs review
by the shared backend owner before merging. PostgreSQL was used for testing.

Remaining work includes live route registration, submission/photo integration,
offline UI synchronization, and end-to-end testing. The provisional tool late
rate equals the daily hire rate pending team agreement.
