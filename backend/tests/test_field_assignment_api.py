"""Integration coverage for the operator assignment list."""
from tests.test_schedules import DAY, confirm, generate


def test_operator_assignments_follow_confirmed_schedule(staff, operator, queued):
    booking_id = queued()
    proposal = generate(staff)["proposals"][0]
    assert confirm(staff, proposal).status_code == 201
    response = operator.get("/api/jobs/today", params={"day": DAY})
    assert response.status_code == 200, response.text
    [job] = response.json()
    assert job["job_id"] == booking_id
    assert job["operator_id"] == proposal["operator_id"]
    assert job["farmer_name"]
    assert job["machine_name"]
    assert job["worked_acres"] is None
    assert operator.get("/api/jobs/today", params={"day": "2027-01-08"}).json() == []
