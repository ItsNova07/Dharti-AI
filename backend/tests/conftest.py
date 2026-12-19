"""Tests run on real PostgreSQL, because the no-overlap rules live in the database.

Set TEST_DATABASE_URL, in the shell or in .env. That database is erased.
"""

import os
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest
from dotenv import load_dotenv
from sqlalchemy import make_url

BACKEND = Path(__file__).parents[1]
sys.path.insert(0, str(BACKEND))
load_dotenv(BACKEND / ".env")

TEST_URL = os.environ.get("TEST_DATABASE_URL", "")
if not TEST_URL or not (make_url(TEST_URL).database or "").endswith("_test"):
    pytest.exit("Set TEST_DATABASE_URL to a database whose name ends in _test", 2)
os.environ.update(
    DATABASE_URL=TEST_URL,
    DEMO_MODE="true",
    SUPABASE_URL="https://project.example",
    MANAGER_DISCOUNT_LIMIT_PAISE="50000",
    OPENAI_API_KEY="",
)

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

import clock  # noqa: E402
from database import Base, get_engine  # noqa: E402
from dev_seed import seed  # noqa: E402
from main import app  # noqa: E402

# 6 January 2027, 08:00 IST: the day before the guide's sample booking.
NOW = datetime(2027, 1, 6, 2, 30, tzinfo=UTC)


@pytest.fixture(scope="session", autouse=True)
def schema():
    with get_engine().begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    command.upgrade(Config(BACKEND / "alembic.ini"), "head")


@pytest.fixture(autouse=True)
def clean(schema, monkeypatch):
    monkeypatch.setattr(clock, "now", lambda: NOW)
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with Session(get_engine()) as session:
        session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
        seed(session)


@pytest.fixture
def db():
    with Session(get_engine(), expire_on_commit=False) as session:
        yield session


def _client(role: str) -> TestClient:
    return TestClient(app, headers={"X-Demo-Role": role})


@pytest.fixture
def staff():
    return _client("staff")


@pytest.fixture
def operator():
    return _client("operator")


@pytest.fixture
def owner():
    return _client("owner")


@pytest.fixture
def anonymous():
    return TestClient(app)


DRAFT = {
    "farmer_id": "F001",
    "field_id": "FL001",
    "village": "Rampur",
    "service": "TRACTOR_ROTAVATOR",
    "area_acres": 5,
    "requested_start": "2027-01-07T09:00:00+05:30",
    "status": "PENDING_VERIFICATION",
    "missing_fields": [],
}


@pytest.fixture
def queued(staff):
    """Create and verify a booking. Keyword arguments change the draft."""

    def make(**changes) -> str:
        created = staff.post("/api/bookings", json=DRAFT | changes)
        assert created.status_code == 201, created.text
        booking_id = created.json()["id"]
        verified = staff.post(f"/api/bookings/{booking_id}/verify", json={})
        assert verified.status_code == 200, verified.text
        return booking_id

    return make
