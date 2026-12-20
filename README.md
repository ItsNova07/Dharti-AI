# Dharti AI

Dharti AI helps farm machinery rental teams verify farmer requests, schedule equipment and operators, record field work and track payments.

[Frontend guide](frontend/README.md) · [Backend setup](docs/backend.md) · [API contract](docs/api-contract.md)

## Run the full demo

Start Docker Desktop and run this command from the repository root.

```sh
docker compose -f frontend/compose.yaml up --build -d --wait
```

Open [Dharti AI](http://127.0.0.1:5175/login) and select **Local backend test accounts**. The stack includes React, FastAPI and PostgreSQL. It seeds an empty database with sample records.

| Workspace | Access | What to try |
| --- | --- | --- |
| [Office](http://127.0.0.1:5175/admin) | Staff and admins | Review bookings, schedule jobs and check payments |
| [Field app](http://127.0.0.1:5175/operator) | Operators | Open an assignment and record field work |
| [Phone simulator](http://127.0.0.1:5175/simulator) | Staff and admins | Simulate a missed call or submit a Hindi voice note |

For live voice and text extraction, set `OPENAI_API_KEY` in the shell before starting Compose. Keep demo authentication local. Check the [API docs](http://127.0.0.1:8001/docs) or [server health](http://127.0.0.1:8001/api/health).

Stop the stack and keep the database volume with `docker compose -f frontend/compose.yaml down`.

## Find your code

| Directory | Contents |
| --- | --- |
| [frontend/src](frontend/src) | Screens for [office staff](frontend/src/admin), [operators](frontend/src/operator) and the [simulator](frontend/src/farmer-simulator) |
| [frontend/src/services](frontend/src/services) | API client, authentication and mock data |
| [backend](backend) | FastAPI [entry point](backend/main.py), [routes](backend/routers), [services](backend/services) and [models](backend/models) |
| [backend/migrations](backend/migrations) | PostgreSQL schema changes |
| [backend/tests](backend/tests) | API and database tests |
| [docs](docs/README.md) | Setup, contracts and team notes |

## Develop locally

Use Node.js 22.12+ on the 22.x line and Python 3.11. For a quick browser demo with sample data, follow the [frontend setup](frontend/README.md). For API development, follow the [backend setup](docs/backend.md). Windows users can run [start-server.bat](start-server.bat) after configuring the backend virtual environment.

Run `npm test`, `npm run lint` and `npm run build` inside `frontend/`. Run `python -m pytest` inside `backend/` with a disposable `TEST_DATABASE_URL` ending in `_test`. The suite resets that database.

## Standalone demos and history

The [Member 3 demo](examples/member3/README.md) runs separately with its own launcher and sample data. The [earlier prototype](archive/member3-v1/README.md) and [original team plan](docs/history/team-plan.md) are available for reference.
