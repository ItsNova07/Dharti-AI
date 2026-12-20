from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from sqlalchemy import select

from clock import IST
from models import Booking, Field, JobRecord, Machine, MaintenanceWindow, Operator
from models.enums import BookingStatus, ResourceStatus
from tests.test_bookings import error

DAY = "2027-01-07"
SUNITA = {
    "farmer_id": "F002",
    "field_id": "FL002",
    "village": "Sitapur",
    "area_acres": 3,
}


def generate(client, path="generate"):
    response = client.post(f"/api/scheduling/{path}", json={"day": DAY})
    assert response.status_code == 200, response.text
    return response.json()


def confirm(client, proposal, **changes):
    return client.post("/api/schedules/confirm", json=proposal | changes)


def test_propose_then_confirm(staff, operator, queued):
    booking_id = queued()
    result = generate(staff)
    assert result["solver"] == "CP-SAT"
    [proposal] = result["proposals"]
    assert proposal["booking_id"] == booking_id
    assert proposal["attachment_id"] == "A1"
    assert proposal["starts_at"] == "2027-01-07T09:00:00+05:30"
    assert proposal["ends_at"] == "2027-01-07T12:45:00+05:30"
    assert proposal["travel_minutes"] > 0

    assert error(confirm(operator, proposal)) == (403, "FORBIDDEN")
    reserved = confirm(staff, proposal)
    assert reserved.status_code == 201, reserved.text
    assert reserved.json()["blocked_from"] < proposal["starts_at"]
    assert error(confirm(staff, proposal)) == (409, "SCHEDULE_CONFLICT")

    assert staff.get(f"/api/bookings/{booking_id}").json()["status"] == "SCHEDULED"
    [sms, _] = staff.get("/api/sms", params={"phone": "9000000001"}).json()
    assert "Tractor" in sms["body"] and "09:00" in sms["body"]
    assert len(staff.get("/api/schedules", params={"day": DAY}).json()) == 1


def test_job_list_shows_slots_then_readings(staff, operator, queued, db):
    booking_id = queued()
    assert staff.get("/api/jobs").json() == []
    proposal = generate(staff)["proposals"][0]
    confirm(staff, proposal)
    [job] = staff.get("/api/jobs").json()
    assert (job["job_id"], job["status"]) == (booking_id, "SCHEDULED")
    assert (job["starts_at"], job["meter_end"]) == (proposal["starts_at"], None)
    db.add(
        JobRecord(
            booking_id=booking_id,
            client_event_id="job-0001",
            operator_id="OP1",
            meter_start=812,
            meter_end=816,
            area_acres=4.5,
            finished_at=datetime(2027, 1, 7, 13, tzinfo=IST),
        )
    )
    db.commit()
    [job] = staff.get("/api/jobs").json()
    assert (job["meter_end"], job["worked_acres"]) == (816, 4.5)
    assert error(operator.get("/api/jobs")) == (403, "FORBIDDEN")


def test_second_booking_for_same_tractor_and_time_is_refused(staff, queued):
    first, second = queued(), queued(**SUNITA)
    proposal = generate(staff)["proposals"][0]
    assert proposal["booking_id"] == first
    assert confirm(staff, proposal).status_code == 201

    clash = confirm(staff, proposal, booking_id=second)
    assert error(clash) == (409, "SCHEDULE_CONFLICT")
    # Each resource is protected separately, not only the tractor.
    other = "T2" if proposal["machine_id"] == "T1" else "T1"
    clash = confirm(staff, proposal, booking_id=second, machine_id=other)
    assert clash.json()["error"]["fields"] == ["attachment_id"]
    assert staff.get(f"/api/bookings/{second}").json()["status"] == "QUEUED"


def test_simultaneous_confirmations_reserve_once(staff, queued):
    queued(), queued(**SUNITA)
    ids = [b["id"] for b in staff.get("/api/bookings").json()]
    proposal = generate(staff)["proposals"][0]
    with ThreadPoolExecutor(2) as pool:
        codes = list(
            pool.map(
                lambda b: confirm(
                    staff, proposal, booking_id=b, priority_reason="race"
                ).status_code,
                ids,
            )
        )
    assert sorted(codes) == [201, 409]


def test_one_rotavator_serves_both_farmers_in_turn(staff, queued):
    queued(), queued(**SUNITA)
    proposals = generate(staff)["proposals"]
    assert [p["queue_position"] for p in proposals] == [1, 2]
    assert {p["attachment_id"] for p in proposals} == {"A1"}
    for proposal in proposals:
        assert confirm(staff, proposal).status_code == 201


def test_second_round_uses_what_is_left(staff, queued):
    queued()
    confirm(staff, generate(staff)["proposals"][0])
    later = queued(**SUNITA)
    [proposal] = generate(staff)["proposals"]
    assert proposal["booking_id"] == later
    assert proposal["starts_at"] >= "2027-01-07T12:45:00+05:30"
    assert confirm(staff, proposal).status_code == 201


def test_different_services_run_side_by_side(staff, queued):
    queued(), queued(**SUNITA, service="SEED_DRILL")
    proposals = generate(staff)["proposals"]
    assert {p["attachment_id"] for p in proposals} == {"A1", "A2"}
    assert len({p["machine_id"] for p in proposals}) == 2
    assert len({p["operator_id"] for p in proposals}) == 2
    for proposal in proposals:
        assert confirm(staff, proposal).status_code == 201


def test_skipping_the_queue_needs_a_logged_reason(staff, queued):
    first, second = queued(), queued(**SUNITA)
    proposals = {p["booking_id"]: p for p in generate(staff)["proposals"]}
    refused = confirm(staff, proposals[second])
    assert error(refused) == (422, "PRIORITY_REASON_REQUIRED")
    assert first in refused.json()["error"]["message"]

    reason = "Sowing deadline on 8 January"
    accepted = confirm(staff, proposals[second], priority_reason=reason)
    assert accepted.status_code == 201
    event = staff.get(f"/api/bookings/{second}/events").json()[-1]
    assert (event["reason"], event["actor"]) == (reason, "demo-staff")
    assert event["details"]["skipped_requests"] == [first]


def test_confirm_rechecks_the_real_world(staff, queued, db):
    queued()
    proposal = generate(staff)["proposals"][0]

    def refused(**changes):
        return error(confirm(staff, proposal, **changes))

    conflict = (409, "SCHEDULE_CONFLICT")
    assert refused(machine_id="H1") == (422, "WRONG_MACHINE")
    assert refused(attachment_id="A2") == (422, "WRONG_ATTACHMENT")
    assert refused(attachment_id=None) == (422, "WRONG_ATTACHMENT")
    assert refused(starts_at="2027-01-07T08:30:00+05:30") == (422, "TOO_EARLY")
    assert refused(ends_at="2027-01-07T18:01:00+05:30") == conflict

    window = MaintenanceWindow(
        id="MW1",
        machine_id=proposal["machine_id"],
        starts_at=datetime(2027, 1, 7, 12, tzinfo=IST),
        ends_at=datetime(2027, 1, 7, 13, tzinfo=IST),
        reason="Oil change",
    )
    db.add(window)
    db.commit()
    assert refused() == conflict
    db.delete(window)
    db.get(Machine, proposal["machine_id"]).status = ResourceStatus.BREAKDOWN
    db.commit()
    assert refused() == conflict


def test_planner_avoids_maintenance_and_shift_ends(staff, queued, db):
    queued()
    for machine in ("T1", "T2"):
        db.add(
            MaintenanceWindow(
                id=f"MW-{machine}",
                machine_id=machine,
                starts_at=datetime(2027, 1, 7, 8, tzinfo=IST),
                ends_at=datetime(2027, 1, 7, 11, tzinfo=IST),
                reason="Service",
            )
        )
    db.commit()
    [proposal] = generate(staff)["proposals"]
    assert proposal["starts_at"] > "2027-01-07T11:00:00+05:30"
    assert confirm(staff, proposal).status_code == 201


def test_unplannable_bookings_are_explained(staff, queued, db):
    booking_id = queued()
    db.get(Field, "FL001").lat = None
    db.commit()
    [deferred] = generate(staff)["deferred"]
    assert deferred["booking_id"] == booking_id
    assert "map location" in deferred["reason"]

    db.get(Field, "FL001").lat = 26.87
    for operator in db.scalars(select(Operator)):
        operator.active = False
    db.commit()
    result = generate(staff)
    assert result["proposals"] == [] and len(result["deferred"]) == 1


def test_breakdown_moves_only_displaced_jobs(staff, queued, db):
    first, second = queued(), queued(**SUNITA)
    proposals = generate(staff)["proposals"]
    for proposal in proposals:
        assert confirm(staff, proposal).status_code == 201
    broken = proposals[1]["machine_id"]

    # Member 4's breakdown endpoint will do this.
    db.get(Machine, broken).status = ResourceStatus.BREAKDOWN
    db.get(Booking, first).status = BookingStatus.COMPLETED
    db.get(Booking, second).status = BookingStatus.RESCHEDULE_REQUIRED
    db.commit()

    [replacement] = generate(staff, "recover")["proposals"]
    assert replacement["booking_id"] == second
    assert replacement["machine_id"] != broken
    assert confirm(staff, replacement).status_code == 201
    events = staff.get(f"/api/bookings/{second}/events").json()
    assert events[-1]["action"] == "RESCHEDULED"
    assert len(staff.get("/api/schedules", params={"day": DAY}).json()) == 2


def test_displaced_jobs_do_not_block_each_other(staff, queued, db):
    # The replacement is farther away, so each new slot runs into the next old one.
    db.get(Machine, "T2").lat += 0.12
    db.commit()
    early = {"requested_start": f"{DAY}T08:00:00+05:30"}
    jobs = []
    for area in (5, 3):
        jobs.append(queued(area_acres=area, **early))
        [proposal] = generate(staff)["proposals"]
        assert proposal["machine_id"] == "T1"
        assert confirm(staff, proposal).status_code == 201
    db.get(Machine, "T1").status = ResourceStatus.BREAKDOWN
    for job in jobs:
        db.get(Booking, job).status = BookingStatus.RESCHEDULE_REQUIRED
    db.commit()

    proposals = generate(staff, "recover")["proposals"]
    assert [p["booking_id"] for p in proposals] == jobs
    for proposal in proposals:
        response = confirm(staff, proposal)
        assert response.status_code == 201, response.text
    slots = staff.get("/api/schedules", params={"day": DAY}).json()
    assert [(s["booking_id"], s["machine_id"]) for s in slots] == [
        (job, "T2") for job in jobs
    ]


def test_cancelling_frees_the_slot(staff, queued):
    first, second = queued(), queued(**SUNITA)
    proposal = generate(staff)["proposals"][0]
    confirm(staff, proposal)
    cancelled = staff.post(f"/api/bookings/{first}/cancel", json={"reason": "Rain"})
    assert cancelled.json()["status"] == "CANCELLED"
    assert confirm(staff, proposal, booking_id=second).status_code == 201


def test_past_day_is_refused(staff):
    response = staff.post("/api/scheduling/generate", json={"day": "2027-01-05"})
    assert error(response) == (422, "DAY_IN_PAST")


def test_dashboard_counts_only_today_in_india(staff, queued, monkeypatch):
    import clock

    queued()
    assert confirm(staff, generate(staff)["proposals"][0]).status_code == 201
    assert staff.get("/api/reports/dashboard").json()["scheduled_today"] == 0
    monkeypatch.setattr(clock, "now", lambda: datetime(2027, 1, 7, 0, 1, tzinfo=IST))
    assert staff.get("/api/reports/dashboard").json()["scheduled_today"] == 1
