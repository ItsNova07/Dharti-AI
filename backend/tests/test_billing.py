from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text, update

from clock import IST
from models import Booking, Invoice, JobRecord, Operator, Payment
from models.enums import BookingStatus
from routers.reports import period_days
from tests.conftest import BACKEND
from tests.test_bookings import error


@pytest.fixture
def finished(queued, db):
    """Stand in for Member 4: 812 to 816 meter hours, confirmed by the farmer."""

    def make(stuck=30, **changes) -> str:
        booking_id = queued(**changes)
        db.add(
            JobRecord(
                booking_id=booking_id,
                client_event_id=f"job-{booking_id}",
                operator_id="OP1",
                meter_start=812,
                meter_end=816,
                stuck_minutes=stuck,
                finished_at=datetime(2027, 1, 7, 13, tzinfo=IST),
            )
        )
        db.get(Booking, booking_id).status = BookingStatus.COMPLETED
        db.commit()
        return booking_id

    return make


RAMESH = {
    "approved_excluded_minutes": 30,
    "discount_paise": 40_000,
    "discount_reason": "Old customer",
}


def bill(client, booking_id, **body):
    return client.post(f"/api/jobs/{booking_id}/invoice", json=body)


def pay(client, invoice_id, amount, event):
    return client.post(
        "/api/payments",
        json={
            "invoice_id": invoice_id,
            "amount_paise": amount,
            "method": "CASH",
            "client_event_id": event,
        },
    )


def test_ramesh_owes_2100_then_zero(manager, finished):
    booking_id = finished()
    invoice = bill(manager, booking_id, **RAMESH).json()
    assert (invoice["quantity"], invoice["gross_paise"]) == (3.5, 350_000)
    assert (invoice["total_paise"], invoice["payment_status"]) == (310_000, "UNPAID")

    after = pay(manager, invoice["id"], 100_000, "payment-1").json()["invoice"]
    assert (after["outstanding_paise"], after["payment_status"]) == (210_000, "PARTIAL")
    [due] = manager.get("/api/khata").json()
    assert (due["farmer_id"], due["outstanding_paise"]) == ("F001", 210_000)

    after = pay(manager, invoice["id"], 210_000, "payment-2").json()["invoice"]
    assert (after["outstanding_paise"], after["payment_status"]) == (0, "PAID")
    assert manager.get("/api/khata").json() == []
    khata = manager.get("/api/khata/F001").json()
    assert [e["balance_paise"] for e in khata["entries"]] == [310_000, 210_000, 0]


def test_retries_never_duplicate(manager, finished, db):
    booking_id = finished()
    first = bill(manager, booking_id, **RAMESH)
    again = bill(manager, booking_id, **RAMESH)
    assert (first.status_code, again.status_code) == (201, 200)
    assert first.json()["id"] == again.json()["id"]
    changed = bill(manager, booking_id, approved_excluded_minutes=0)
    assert error(changed) == (409, "INVOICE_EXISTS")

    invoice_id = first.json()["id"]
    with ThreadPoolExecutor(4) as pool:
        codes = list(
            pool.map(lambda _: pay(manager, invoice_id, 100, "retry-01"), range(4))
        )
    assert sorted(r.status_code for r in codes) == [200, 200, 200, 201]
    assert db.query(Payment).count() == 1
    assert error(pay(manager, invoice_id, 200, "retry-01")) == (409, "EVENT_REUSED")


def test_simultaneous_payments_cannot_overpay(manager, finished):
    invoice = bill(manager, finished(), **RAMESH).json()
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(
                lambda n: pay(manager, invoice["id"], 310_000, f"full-pay-{n}"),
                range(2),
            )
        )
    assert sorted(r.status_code for r in results) == [201, 409]


def test_approval_limits(staff, manager, owner, finished):
    booking_id = finished()
    assert error(bill(staff, booking_id)) == (422, "EXCLUSION_DECISION_REQUIRED")
    assert error(bill(staff, booking_id, approved_excluded_minutes=30)) == (
        403,
        "MANAGER_REQUIRED",
    )
    assert error(bill(manager, booking_id, approved_excluded_minutes=31)) == (
        422,
        "EXCLUSION_TOO_LARGE",
    )
    big = {
        "approved_excluded_minutes": 0,
        "discount_paise": 50_001,
        "discount_reason": "Crop loss",
    }
    assert error(bill(manager, booking_id, **big)) == (403, "OWNER_REQUIRED")
    assert bill(owner, booking_id, **big).status_code == 201
    event = owner.get(f"/api/bookings/{booking_id}/events").json()[-1]
    assert (event["actor"], event["details"]["approver_role"]) == (
        "demo-owner",
        "owner",
    )


@pytest.mark.parametrize(
    ("service", "total"), [("SEED_DRILL", 450_000), ("HARVESTER", 1_000_000)]
)
def test_acre_rates(staff, finished, service, total):
    invoice = bill(staff, finished(stuck=0, service=service)).json()
    assert (invoice["unit"], invoice["total_paise"]) == ("ACRE", total)


def test_unconfirmed_work_cannot_be_billed(manager, queued):
    assert error(bill(manager, queued())) == (409, "NOT_CONFIRMED")


def test_dashboard_and_payroll(manager, finished, db):
    invoice = bill(manager, finished(), **RAMESH).json()
    pay(manager, invoice["id"], 100_000, "payment-1")
    # The database stamps money with the real time, so move it to the demo day.
    at = datetime(2027, 1, 7, 14, tzinfo=IST)
    db.execute(update(Invoice).values(issued_at=at))
    db.execute(update(Payment).values(received_at=at))
    db.commit()

    def report(**params):
        return manager.get("/api/reports/dashboard", params=params).json()

    for period in ("day", "week", "season"):
        totals = report(period=period, day="2027-01-07")
        assert totals["jobs_completed"] == 1
        assert totals["acres_completed"] == 5
        assert totals["machine_minutes"] == 240
        assert totals["billed_paise"] == 310_000
        assert totals["collected_paise"] == 100_000
        assert totals["village_dues"] == [
            {"village": "Rampur", "outstanding_paise": 210_000}
        ]
    other_day = report(period="day", day="2027-01-08")
    assert (other_day["billed_paise"], other_day["outstanding_paise"]) == (0, 210_000)

    dates = {"first_day": "2027-01-01", "last_day": "2027-01-31"}
    [row] = manager.get("/api/payroll", params=dates).json()["rows"]
    assert (row["minutes"], row["amount_paise"]) == (240, 60_000)
    db.get(Operator, "OP1").hourly_wage_paise = None
    db.commit()
    [row] = manager.get("/api/payroll", params=dates).json()["rows"]
    assert row["amount_paise"] is None


def test_seasons():
    rabi = (date(2026, 11, 1), date(2027, 3, 31))
    assert period_days("season", date(2027, 1, 7)) == rabi
    assert period_days("season", date(2026, 12, 19)) == rabi
    assert period_days("season", date(2027, 5, 31))[0] == date(2027, 4, 1)
    assert period_days("season", date(2027, 10, 31))[0] == date(2027, 6, 1)


def test_migration_matches_models_and_locks_out_browsers(db):
    command.check(Config(BACKEND / "alembic.ini"))
    unprotected = db.scalars(
        text(
            "SELECT relname FROM pg_class WHERE relkind = 'r' "
            "AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity"
        )
    ).all()
    assert unprotected == []
