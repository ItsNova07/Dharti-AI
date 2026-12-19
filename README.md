# Krishora AI | Team development guide

**Working name:** Krishora AI (earlier pitch decks use KrishiFlow AI).  
**Stage:** Hackathon planning. This README describes the proposed repository. The application and setup files still need to be created.

We are building one farm machinery rental system for three groups. Office staff use a desktop dashboard, operators use an offline-capable mobile web app, and farmers can book by missed call and receive Hindi SMS. WhatsApp voice notes are an additional option.

**First milestone:** Get one booking through staff verification, scheduling, field work and billing. Use simulated calls and SMS throughout the demo.

## 1. Find your assignment

| Member | Branch | Owns | First deliverable |
| --- | --- | --- | --- |
| 1 · Admin frontend | `feature/admin-dashboard` | React scaffold, navigation, shared UI, admin pages, API client | Open a booking draft, correct it and click Verify |
| 2 · Core backend | `feature/core-backend` | FastAPI entry point, database, migrations, auth, bookings, schedule commits, invoices, khata, payroll, reports and deployment | Persist a draft, verify it and return its ID |
| 3 · AI and scheduling (Advaith) | `feature/ai-optimization` | Synthetic data, Hindi transcription, draft extraction, fair scheduling, breakdown proposals, fuel alerts | Return a structured draft and a conflict-free proposed slot using fixtures |
| 4 · Field operations | `feature/field-operations` | Operator app, farmer phone simulator, job APIs, photos, offline sync, fuel, maintenance and tool rentals | Record a job offline, reconnect and submit it once |

Member 1 owns shared frontend files. Member 2 owns shared backend files and merges into `develop`. Members 3 and 4 expose FastAPI routers for Member 2 to register. Coordinate changes to shared files before editing them.

## 2. Use the same stack

| Layer | Team choice |
| --- | --- |
| Frontend | Node.js 22.12+ on the 22.x line, npm, React + Vite, **JavaScript and JSX**, Tailwind CSS |
| UI and maps | shadcn/ui configured for JavaScript, Recharts, Leaflet, Turf.js for GPS area estimates |
| Mobile | Responsive React PWA, service worker for app assets, IndexedDB for jobs and pending photos |
| Backend | Python 3.11, FastAPI, Uvicorn, Pydantic, SQLAlchemy, Alembic, psycopg |
| Data | One PostgreSQL database on Supabase, Supabase Auth, private Storage for photos |
| AI and optimisation | Python, Groq SDK for speech transcription and extraction, OR-Tools CP-SAT for scheduling |
| Tests | pytest and HTTPX for APIs, Vitest for frontend logic, manual offline demo on a phone |

Use one React app, one FastAPI app and one shared database. Browser clients call FastAPI for business data. Keep AI credentials, database access and privileged storage operations on the server.

## 3. Proposed repository layout

```text
.
├── README.md
├── .gitignore
├── docs/
│   ├── api-contract.md          # Shared payloads, errors and status transitions
│   └── demo.md                  # Demo script and reset steps
├── frontend/
│   ├── .env.example
│   ├── package.json
│   ├── package-lock.json
│   ├── public/
│   └── src/
│       ├── main.jsx
│       ├── App.jsx              # Routes: /admin, /operator, /simulator
│       ├── components/          # Shared controls
│       ├── services/api.js      # Base URL, auth and error handling
│       ├── admin/               # Member 1
│       ├── operator/            # Member 4, including offline queue
│       └── farmer-simulator/    # Member 4
└── backend/
    ├── .env.example
    ├── requirements.txt
    ├── alembic.ini
    ├── migrations/
    ├── main.py                  # FastAPI app and router registration
    ├── database.py
    ├── models/                  # SQLAlchemy tables
    ├── schemas/                 # Pydantic requests and responses
    ├── routers/
    │   ├── bookings.py          # Member 2
    │   ├── farmers.py
    │   ├── machines.py
    │   ├── billing.py
    │   ├── reports.py
    │   ├── field_jobs.py        # Member 4
    │   ├── diesel.py
    │   ├── maintenance.py
    │   └── tools.py
    ├── intelligence/            # Member 3
    │   ├── routes.py
    │   ├── voice_agent.py
    │   ├── scheduler.py
    │   ├── recovery.py
    │   └── anomalies.py
    ├── data/                    # Member 3
    │   ├── fixtures/
    │   └── seed.py
    └── tests/
```

Use `PascalCase.jsx` for React components, `camelCase` for JavaScript variables and `snake_case` for Python and JSON fields. Use the same API field names in frontend requests.

## 4. First hour together

1. Member 2 creates `develop` from the initial `main` commit, adds the backend scaffold, `GET /api/health`, dependency pins and an initial migration.
2. Member 1 creates the frontend once with `npm create vite@latest frontend -- --template react`, configures the shared UI and commits the npm lockfile. The rest of the team pulls this scaffold.
3. Member 3 writes a small fixture with Ramesh, two tractors, a rotavator, two operators and travel times. Member 4 prepares a matching offline job and simulated phone events.
4. Agree on IDs, timestamps and payloads in `docs/api-contract.md`. Merge the scaffold early. Everyone branches from the updated `develop`.
5. Connect the admin page to the health endpoint and render the same sample booking on both interfaces before adding more features.

## 5. Local setup after the scaffold is merged

Install Git, Node.js and Python. Clone the team repository and open its root in VS Code. Commands below use Windows PowerShell. Replace `YOUR_BRANCH` with your branch from section 1.

```powershell
git switch develop
git pull --ff-only origin develop
git switch -c YOUR_BRANCH
```

If the feature branch already exists, use `git switch YOUR_BRANCH` instead of creating it again.

### Terminal A — backend

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Fill in the local environment values before continuing. Member 2 runs migrations once per shared development database. For an isolated local database, run `.\.venv\Scripts\python.exe -m alembic upgrade head` yourself.

```powershell
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

Check [API health](http://localhost:8000/api/health) and [Swagger](http://localhost:8000/docs). Allow the frontend origin in FastAPI CORS.

### Terminal B — frontend

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open [the frontend](http://localhost:5173). Copy environment templates only on first setup. On macOS or Linux use `python3.11`, `.venv/bin/python` and `cp` for the equivalent steps.

### Environment templates

`frontend/.env.example`

```dotenv
VITE_API_BASE_URL=http://localhost:8000/api
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

`backend/.env.example`

```dotenv
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/postgres
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
GROQ_API_KEY=
GROQ_TRANSCRIPTION_MODEL=
GROQ_CHAT_MODEL=
FRONTEND_ORIGIN=http://localhost:5173
DEMO_MODE=true
```

Member 2 shares credentials privately. Anything prefixed with `VITE_` is public. Never commit credentials, real phone numbers, recordings or field photos. Use synthetic records. Add these patterns to the root `.gitignore`.

```gitignore
.env
.env.*
!.env.example
.venv/
node_modules/
dist/
__pycache__/
.pytest_cache/
*.pyc
backend/uploads/
```

## 6. Integration contract

All routes below use the `/api` prefix. Member 2 keeps Swagger and the contract in sync. Use JSON except for multipart audio and photo uploads.

| Endpoint | Owner | Result |
| --- | --- | --- |
| `POST /callbacks` | 2 | Save a missed-call callback task |
| `POST /ai/voice-booking` | 3 | Return a draft and missing fields from audio |
| `POST /bookings` | 2 | Save an unverified draft |
| `POST /bookings/{id}/verify` | 2 | Verify staff corrections and queue the booking |
| `POST /scheduling/generate` | 3 | Propose resources, time, queue position and reason |
| `POST /schedules/confirm` | 2 | Recheck conflicts and commit an approved allocation |
| `GET /jobs/today` | 4 | Return the signed-in operator’s assignments |
| `POST /jobs/{id}/sync` | 4 | Save offline readings, photos and stuck time once |
| `POST /jobs/{id}/confirm` | 4 | Match a simulated missed call to the pending job |
| `POST /jobs/{id}/invoice` | 2 | Issue one invoice for confirmed work |
| `POST /payments` | 2 | Record a full or partial payment |
| `POST /breakdowns` | 4 | Block the machine and create a maintenance ticket |
| `POST /scheduling/recover` | 3 | Propose replacement slots for affected jobs |
| `GET /reports/dashboard` | 2 | Return totals for day, week or season |

**Shared example** — AI draft before office verification

```json
{
  "farmer_id": "F001",
  "field_id": "FL001",
  "village": "Rampur",
  "service": "TRACTOR_ROTAVATOR",
  "area_acres": 5,
  "requested_start": "2027-01-07T09:00:00+05:30",
  "status": "PENDING_VERIFICATION",
  "missing_fields": []
}
```

Use string IDs, ISO 8601 timestamps with offsets, Asia/Kolkata for display, integer paise for money and minutes for durations. Store land in acres. Use configured district conversions for bigha. Ask for clarification if a date or field is ambiguous.

- **Booking:** `PENDING_VERIFICATION → QUEUED → SCHEDULED → IN_PROGRESS → AWAITING_CONFIRMATION → COMPLETED`. Verification moves a draft into the queue. Use `CANCELLED` or `RESCHEDULE_REQUIRED` when needed.
- **Payment:** `UNPAID → PARTIAL → PAID`. A completed job can still have an unpaid invoice.
- **Machine:** `AVAILABLE`, `IN_USE`, `MAINTENANCE` or `BREAKDOWN`. Use dated reservations to determine future availability.

## 7. Rules that must survive integration

- AI drafts bookings. Office staff verify them. The optimiser proposes a schedule and the manager approves it. Log manual priority changes with actor, reason and time.
- Use request order with documented crop-deadline exceptions. Include travel, shifts, attachment compatibility and maintenance. Group nearby jobs only when earlier commitments still hold.
- Enforce non-overlap for machines, attachments and operators in the database transaction. Return HTTP 409 on a stale proposal and refresh availability.
- A phone number helps find a farmer. Match confirmation to one pending job and send ambiguous cases to staff. A callback request must never confirm a job by accident.
- Persist offline updates with a unique `client_event_id`. Retrying the same event must never duplicate a job, payment or invoice. Test GPS and camera on HTTPS or localhost.
- Field staff record readings and stuck time. Only approved exclusions reduce billed time. Operators cannot change rates. Enforce discount limits on the backend and log owner approval above the manager’s limit.
- Use the brief’s rates: tractor and rotavator ₹1,000/hour, seed drill ₹900/acre, harvester ₹2,000/acre, small tools ₹300/day with a standard ₹1,000 deposit.
- Keep SMS and call events inside the simulator. Label fixture-based transcripts if the live speech service is unavailable.

## 8. Git and testing

Commit only your files. Keep dependency changes with their matching lockfile or pinned requirements. Open pull requests into `develop`. Include what changed, how you tested it and any API or migration changes. Reserve `main` for the tested submission.

```powershell
git status
git add path/to/your/file
git diff --cached
git commit -m "feat: add verified booking queue"
git push -u origin HEAD
```

Replace the example path and message. Before merging, run `npm run build` and `npx vitest run` in `frontend/` and `.\.venv\Scripts\python.exe -m pytest` in `backend/` once tests are configured.

## 9. Joint demo checklist

- [ ] **4 → 3 → 1:** Send Ramesh’s Hindi voice note, extract a draft and display it for staff review.
- [ ] **1 → 2 → 3:** Verify the request. Show the queue and a feasible allocation. Reject a second booking for the same tractor and time.
- [ ] **1 → 2 → 4:** Approve the allocation. Display the simulated Hindi SMS and download the operator’s job.
- [ ] **4:** Go offline. Record 812 to 816 meter hours, 30 minutes stuck and a field photo. Reconnect and retry sync twice. Confirm only one record appears.
- [ ] **4 → 2:** Match the confirmation call. With 30 minutes excluded, bill 3.5 hours × ₹1,000 less an approved ₹400 discount. Record ₹1,000 paid and **₹2,100 outstanding**.
- [ ] **4 → 3 → 1 → 2:** Report a breakdown after Ramesh’s job. Propose and approve a replacement for the next farmer. Leave Ramesh’s invoice unchanged.
- [ ] **1:** Show the owner’s dashboard and village dues. Record the final payment and verify the balance reaches zero.

After the main flow works, complete group rates, tool returns, diesel reconciliation, service alerts, spare parts, straw reaper offers, payroll and subsidy tracking. Leave forecasting and the optional chatbot until the team has rehearsed the demo.

