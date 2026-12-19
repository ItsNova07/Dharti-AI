# Dhatri AI — Member 3 consolidated package

Windows: extract, double-click Start Dhatri.cmd, enter an OpenAI API key privately or press Enter for offline demo. Open http://127.0.0.1:8035/ or /docs. Python 3.11 or 3.12 recommended. Internet required for initial installation and live providers.

One running FastAPI app exposes both the existing dashboard /member3 endpoints and the original team /api endpoints. GET /fixture supplies a sample team queue. The dashboard uses the operations scheduler; the team scheduler retains crew, attachment, reservation and deadline constraints. These are distinct contracts, not a single combined scheduling algorithm. The team scheduler directly minimizes the original single-choice objective; the dashboard uses its existing greedy fallback without optional OR-Tools. To enable its CP-SAT path install ortools>=9.11,<10 separately.

Run Tests.cmd executes the combined tests. Test Hindi Voice.cmd exercises live transcription using the supplied synthetic MP3. No live API credentials are bundled. See backend/OPERATIONS.md and backend/intelligence/README.md for endpoint details. The optional Supabase SQL is for the prototype ledger only; coordinate with Member 2 before applying it. The team backend must verify and commit proposals atomically. Actual telephony and SMS delivery are not implemented. Weather, routing, voice and cloud database calls require live verification. Do not expose this demo publicly.

Validation: 20 existing automated tests passed in the build environment with mocked external providers and the dashboard greedy fallback. Windows launch and live APIs were not tested here.

## Team repository
This directory is the standalone Member 3 handoff. Run it separately from the shared backend in the repository root. Integrate its router contracts with Member 2 after review. The included test results predate installation of optional OR-Tools; run the tests in your environment.
