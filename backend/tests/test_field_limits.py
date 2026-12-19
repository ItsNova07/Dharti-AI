"""Operator limits, early work, tool payments and planning without a forecast."""

from unittest.mock import patch

import pytest
from fastapi import HTTPException

import clock
from clock import day_bounds
from models import Machine
from models.enums import ResourceStatus
from models.field_operations import ToolItem
from tests.conftest import NOW
from tests.test_schedules import DAY, confirm, generate

REPORT = {
    "client_event_id": "report-early-0001",
    "starts_at": f"{DAY}T06:00:00+05:30",
    "ends_at": f"{DAY}T08:00:00+05:30",
    "stuck_minutes": 0,
    "outcome": "VERIFIED",
}


def error(response):
    return response.status_code, response.json()["error"]["code"]


@pytest.fixture
def job(staff, queued):
    """One confirmed job: its proposal, and headers for its operator and another."""
    queued()
    proposal = generate(staff)["proposals"][0]
    assert confirm(staff, proposal).status_code == 201
    mine = proposal["operator_id"]
    other = "OP2" if mine == "OP1" else "OP1"
    return proposal, {"X-Demo-Operator": mine}, {"X-Demo-Operator": other}


def test_only_the_assigned_operator_reports_a_breakdown(staff, operator, job, db):
    proposal, mine, other = job
    body = {"machine_id": proposal["machine_id"], "reason": "Engine stopped"}
    refused = operator.post("/api/breakdowns", json=body, headers=other)
    assert error(refused) == (403, "NOT_YOUR_MACHINE")
    assert db.get(Machine, body["machine_id"]).status == ResourceStatus.AVAILABLE
    booking = staff.get(f"/api/bookings/{proposal['booking_id']}").json()
    assert booking["status"] == "SCHEDULED"

    for _ in range(2):  # The second is a retry after a lost reply.
        accepted = operator.post("/api/breakdowns", json=body, headers=mine)
        assert accepted.status_code == 201, accepted.text
    booking = staff.get(f"/api/bookings/{proposal['booking_id']}").json()
    assert booking["status"] == "RESCHEDULE_REQUIRED"


def test_finished_job_allows_a_breakdown_report_only_that_day(
    staff, operator, job, monkeypatch
):
    proposal, mine, _ = job
    url = f"/api/jobs/{proposal['booking_id']}"
    assert operator.post(f"{url}/report", json=REPORT, headers=mine).status_code == 200
    readings = {"meter_start": 10, "meter_end": 12, "area_acres": 5}
    assert staff.post(f"{url}/measurements", json=readings).status_code == 200
    assert staff.post(f"{url}/confirm-work").status_code == 200

    body = {"machine_id": proposal["machine_id"], "reason": "Engine stopped"}
    _, next_day = day_bounds((NOW.astimezone(clock.IST)).date().replace(day=7))
    monkeypatch.setattr(clock, "now", lambda: next_day)
    refused = operator.post("/api/breakdowns", json=body, headers=mine)
    assert error(refused) == (403, "NOT_YOUR_MACHINE")
    monkeypatch.setattr(clock, "now", lambda: NOW)
    assert operator.post("/api/breakdowns", json=body, headers=mine).status_code == 201


def test_fuel_needs_the_operators_own_machine_and_job(staff, operator, job):
    proposal, mine, other = job
    body = {
        "event_id": "fuel-limit-0001",
        "machine_id": proposal["machine_id"],
        "booking_id": proposal["booking_id"],
        "litres": 10,
        "cost_paise": 90000,
        "filled_at": f"{DAY}T08:00:00+05:30",
    }

    def post(headers, **changes):
        return operator.post("/api/diesel", json=body | changes, headers=headers)

    assert error(post(other)) == (403, "NOT_YOUR_MACHINE")
    assert error(post(mine, booking_id="BK-other")) == (403, "NOT_YOUR_MACHINE")
    assert staff.get("/api/diesel").json() == []
    first = post(mine)
    assert first.status_code == 201, first.text
    assert post(mine).json()["id"] == first.json()["id"]


def test_job_finished_before_its_slot_can_be_completed(staff, operator, job):
    proposal, mine, _ = job
    assert REPORT["ends_at"] < proposal["starts_at"]
    url = f"/api/jobs/{proposal['booking_id']}"
    assert operator.post(f"{url}/report", json=REPORT, headers=mine).status_code == 200
    readings = {"meter_start": 10, "meter_end": 12, "area_acres": 5}
    recorded = staff.post(f"{url}/measurements", json=readings)
    assert recorded.status_code == 200, recorded.text
    assert recorded.json()["status"] == "AWAITING_CONFIRMATION"


def test_report_for_an_earlier_day_is_refused_at_once(staff, operator, job):
    proposal, mine, _ = job
    early = REPORT | {
        "starts_at": "2027-01-06T06:00:00+05:30",
        "ends_at": "2027-01-06T08:00:00+05:30",
    }
    url = f"/api/jobs/{proposal['booking_id']}/report"
    refused = operator.post(url, json=early, headers=mine)
    assert error(refused) == (422, "INVALID_FINISH_TIME")
    assert staff.get("/api/field-reports").json() == []


def test_tool_overpayment_is_explained(staff, db):
    db.add(
        ToolItem(
            id="TOOL1",
            name="Sprayer",
            condition="GOOD",
            daily_rate_paise=30000,
            deposit_paise=100000,
        )
    )
    db.commit()
    rental = staff.post(
        "/api/tool-rentals",
        json={
            "tool_id": "TOOL1",
            "farmer_id": "F001",
            "checked_out_at": f"{DAY}T08:00:00+05:30",
            "due_at": "2027-01-08T08:00:00+05:30",
            "condition": "GOOD",
        },
    ).json()
    url = f"/api/tool-rentals/{rental['id']}/return"
    body = {"returned_at": "2027-01-08T08:00:00+05:30", "condition": "GOOD"}
    refused = staff.post(url, json=body | {"rental_paid_paise": 30001})
    assert error(refused) == (422, "INVALID_RETURN")
    assert staff.get("/api/tool-rentals").json()[0]["returned_at"] is None
    assert staff.post(url, json=body | {"rental_paid_paise": 30000}).status_code == 200


def live_plan(staff, forecast):
    """Plan in live mode with a fake forecast and ten minutes between all places."""

    def reply(url, **_):
        if "open-meteo" in url:
            if isinstance(forecast, Exception):
                raise forecast
            return {"daily": {"precipitation_probability_max": [forecast]}}
        count = url.count(";") + 1
        return {"durations": [[600] * count for _ in range(count)]}

    with patch("member3.request_data", side_effect=reply):
        response = staff.post(
            "/api/scheduling/generate", json={"day": DAY, "mode": "live"}
        )
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize("forecast", [HTTPException(502, "Provider unavailable"), None])
def test_planning_continues_without_a_forecast(staff, queued, forecast):
    booking = queued()
    [proposal] = live_plan(staff, forecast)["proposals"]
    assert proposal["booking_id"] == booking
    assert proposal["reason"].endswith("The weather could not be checked.")
    assert confirm(staff, proposal).status_code == 201


def test_a_working_forecast_still_decides(staff, queued):
    booking = queued()
    [proposal] = live_plan(staff, 10)["proposals"]
    assert "weather" not in proposal["reason"]
    plan = live_plan(staff, 90)
    assert plan["proposals"] == []
    assert [(d["booking_id"], d["reason"]) for d in plan["deferred"]] == [
        (booking, "rain")
    ]
