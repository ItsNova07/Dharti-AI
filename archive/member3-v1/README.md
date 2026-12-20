# Member 3 prototype (archived)

For current development use the [shared backend](../../backend). For the newer demo see [examples/member3](../../examples/member3/README.md).

Run from this folder with Python 3.11 in PowerShell.

```
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m unittest -v
.\.venv\Scripts\python -m uvicorn member3:app --port 8033
```

Open http://127.0.0.1:8033/docs or http://127.0.0.1:8033/member3/demo.
For voice and text create a local .env containing OPENAI_API_KEY=your_key. Keep it out of Git.

To integrate, copy member3.py into the backend, install the dependencies and call `app.include_router(member3.router)` after importing member3. The backend handles authentication, staff approval, persistence and conflict checks before committing a plan.

- POST /member3/voice accepts multipart audio under audio. POST /member3/draft accepts {"text":"कल दो एकड़ के लिए ट्रैक्टर चाहिए"}. Both send input to OpenAI and return editable drafts. Staff must verify units, dates and contact details.
- POST /member3/schedule accepts one day's pending, verified jobs. Times are minutes from midnight IST. Send each machine's current location and next free time, excluding completed and active jobs. For breakdowns add machine IDs to broken and resubmit pending work with remaining durations. Use one continuous free shift per machine. Return travel is excluded.
- Live mode sends coordinates to Open-Meteo and OSRM. The daily maximum rain probability holds sensitive jobs at 70% by default. Driving times approximate machinery travel. Demo mode uses estimated distances and demo_wet_jobs. CP-SAT maximizes the sum of 10 plus days waited per served job, then minimizes travel. A missing solver triggers a longest-wait-first fallback.
- POST /member3/fuel accepts {"litres":15,"hours":2,"previous_litres_per_hour":[5,5,4,6,5]}. Use comparable work on the same machine. Review triggers above 130% of the historical median, a prototype threshold.

## Example schedule request

```json
{
  "day":"2026-12-19",
  "mode":"demo",
  "machines":[{"id":"T1","equipment":"tractor","lat":26.85,"lon":80.95}],
  "jobs":[{"id":"B1","equipment":"tractor","lat":26.87,"lon":80.96,"minutes":90,"waited_days":3}]
}
```
