# Core backend

## First setup

Use Python 3.11. Run these in `backend/`.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Fill in `DATABASE_URL`, `SUPABASE_URL` and `OPENAI_API_KEY` in `.env`. Then create the tables, load sample data and start the server.

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe dev_seed.py
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

Swagger is at http://localhost:8000/docs.

## Sign-in

**Demo:** with `DEMO_MODE=true`, send the header `X-Demo-Role: owner`, `staff` or `operator`. Anyone who can reach the server can pick any role, so use this on your own computer only.

**Real:** send `Authorization: Bearer <Supabase access token>`. Set each user's role in `app_metadata`, for example in the Supabase SQL editor:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role": "staff"}'
where email = 'PERSON@EXAMPLE.COM';
```

Once one owner exists, they can invite everyone else through `POST /api/staff` and `POST /api/operators/{id}/invite`. This needs `SUPABASE_SERVICE_ROLE_KEY` in `.env`, and a real sign-in: the demo owner is refused, because in demo mode anyone can claim that role. Supabase sends the emails. Its built-in sender is limited to your project's team and a few emails an hour, so set up custom SMTP for other people. The link opens the Site URL set in Supabase, where the website must let the person choose a password.

A blocked staff login cannot sign in again, but a session that is already open can last until its token expires, an hour by default.

For an operator whose account already exists, the owner links the login to an operator record with `PUT /api/operators/{id}/login`, using the user's ID from Supabase.

They must sign in again after a role change. The Supabase project must use asymmetric JWT signing keys (ES256 or RS256), not the legacy shared secret.

## Tests

Set `TEST_DATABASE_URL` to a PostgreSQL database whose name ends in `_test`. **Tests erase it.** With Docker Desktop running:

```powershell
docker run -d --name krishora-test -p 5433:5432 -e POSTGRES_PASSWORD=test -e POSTGRES_DB=krishora_test postgres:17
```

Then put `TEST_DATABASE_URL=postgresql+psycopg://postgres:test@localhost:5433/krishora_test` in `.env` and run:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

## Changing tables

Edit `models/`, then create a migration and read it before applying it. Every new table needs `ENABLE ROW LEVEL SECURITY`, as in the first migration. Without it, anyone with the public Supabase key could read the table. A test checks this.

```powershell
.\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe the change"
```

## Deployment

`backend/Dockerfile` runs on any container host that sets `PORT`.

1. Set `DATABASE_URL`, `SUPABASE_URL`, `OPENAI_API_KEY`, `FRONTEND_ORIGIN` and `MANAGER_DISCOUNT_LIMIT_PAISE` on the host.
2. Set `DEMO_MODE=false`.
3. Run `python -m alembic upgrade head` once per release, before starting the new version.
4. Point the host's health check at `/api/health`.
