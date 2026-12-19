# Dhatri Member 3

Run from this folder with Python 3.11 in PowerShell.

```
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m unittest -v
.\.venv\Scripts\python -m uvicorn member3:app --port 8034
```

Open http://127.0.0.1:8034/ for the operations desk or http://127.0.0.1:8034/docs for the API.
For voice and text create a local .env containing OPENAI_API_KEY=your_key. Keep it out of Git.

To integrate, copy member3.py into the backend, install the dependencies and call `app.include_router(member3.router)` after importing member3. The backend handles authentication, staff approval, persistence and conflict checks before committing a plan.

- POST /member3/voice accepts multipart audio under audio. POST /member3/draft accepts {"text":"कल दो एकड़ के लिए ट्रैक्टर चाहिए"}. Both send input to OpenAI and return editable drafts. Staff must verify units, dates and contact details.
- POST /member3/schedule accepts one day's pending, verified jobs. Times are minutes from midnight IST. Send each machine's current location and next free time, excluding completed and active jobs. For breakdowns add machine IDs to broken and resubmit pending work with remaining durations. Use one continuous free shift per machine. Return travel is excluded.
- Live mode sends coordinates to Open-Meteo and OSRM. The daily maximum rain probability holds sensitive jobs at 70% by default. Driving times approximate machinery travel. Demo mode uses estimated distances and demo_wet_jobs. CP-SAT maximizes the sum of 10 plus days waited per served job, then minimizes travel. A missing solver triggers a longest-wait-first fallback.
- POST /member3/fuel accepts {"litres":15,"hours":2,"previous_litres_per_hour":[5,5,4,6,5]}. Use comparable work on the same machine. Review triggers above 130% of the historical median, a prototype threshold.

## Operations desk

The Windows launcher uses port 8035. For a rehearsal without an API key choose Booking, Enter manually, fill the review form and select Verify and plan. This creates a single-machine demonstration proposal. Use Log completed job and enter the actual collection and fuel. Save only demo records in a test database. Open Reports to verify totals. The separate team router uses the Dhatri-AI contract.

1. Dispatch opens with three sample bookings. Choose Recover and run the planner to see T2 take over. Expand the editor to change the shift, location or remaining work. POST /member3/recover accepts the full editor object. Include only pending work and set now in IST minutes. The previous map tracks the prior machine for each job. The result is a proposal. Staff review and commit it in the team backend.
2. AI report sends the incident text and available machine IDs to OpenAI for tool selection. POST /member3/agent replaces failed with message, for example "T1 broke down". Use exact standalone machine IDs.
3. Messages generates Hindi previews via POST /member3/sms. Sending is simulated. Photos sends a re-encoded image to OpenAI via POST /member3/vision/meter or /receipt. Review the returned fields. Images are not saved locally.
4. Job log records one completed job per service day and job ID. POST /member3/records uses a stable UUID on retries, integer paise and millilitres. Identical retries return the existing entry. Changes conflict. This ledger is independent of the team billing system.
5. Reports reads GET /member3/report?day=YYYY-MM-DD. POST /member3/ask accepts day and text. Ask about one daily total such as "T1 diesel" or "वसूली". With OpenAI configured the model selects a metric and machine from the question. The server computes totals. Offline keyword matching recognizes known machine IDs as separate words. Check the scope displayed with the answer.

## Storage and access

Copy .env.example to .env before starting. SQLite is the default. Keep the server on localhost for the demo. For Supabase run supabase.sql in a dedicated project and configure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and a strong MEMBER3_KEY. Restart and enter only MEMBER3_KEY in the desk. API clients send it as X-Member-Key. Keep the service role key server-side. The shared key is intended for trusted operators in a single team. Use the team's authenticated backend before public deployment. SQLite data stays local when switching storage. Requests exceeding the Supabase row limit fail instead of returning partial totals.

## Example schedule request

```json
{
  "day":"2026-12-19",
  "mode":"demo",
  "machines":[{"id":"T1","equipment":"tractor","lat":26.85,"lon":80.95}],
  "jobs":[{"id":"B1","equipment":"tractor","lat":26.87,"lon":80.96,"minutes":90,"waited_days":3}]
}
```
