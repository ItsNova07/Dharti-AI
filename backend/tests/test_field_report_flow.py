from tests.test_schedules import confirm, generate


def test_office_measurements_and_confirmation(staff, operator, queued):
    booking_id = queued()
    proposal = generate(staff)["proposals"][0]
    assert confirm(staff, proposal).status_code == 201
    assert operator.post(f"/api/jobs/{booking_id}/start").status_code == 200
    report = {
        "client_event_id": "report-test-0001",
        "starts_at": "2027-01-07T09:00:00+05:30",
        "ends_at": "2027-01-07T13:00:00+05:30",
        "stuck_minutes": 30, "outcome": "VERIFIED", "notes": "Work complete", "photo": "",
    }
    url = f"/api/jobs/{booking_id}"
    response = operator.post(url + "/report", json=report)
    assert response.status_code == 200, response.text
    assert operator.post(url + "/report", json=report).status_code == 200
    assert staff.get("/api/field-reports").json()[0]["booking_id"] == booking_id
    response = staff.post(url + "/measurements", json={
        "meter_start": "812", "meter_end": "816", "area_acres": "5"
    })
    assert response.status_code == 200, response.text
    farmer_id = next(j["farmer_id"] for j in staff.get("/api/jobs").json() if j["job_id"] == booking_id)
    confirmation = staff.post("/api/farmer-confirmations", json={"farmer_id": farmer_id, "job_id": booking_id})
    assert confirmation.status_code == 200, confirmation.text
    invoice = staff.post(url + "/invoice", json={
        "approved_excluded_minutes": 30, "discount_paise": 40000,
        "discount_reason": "Approved discount"
    })
    assert invoice.status_code == 201, invoice.text
    assert invoice.json()["total_paise"] == 310000
    invoice_id = invoice.json()["id"]
    payment = {"invoice_id": invoice_id, "amount_paise": 100000,
               "method": "CASH", "client_event_id": "payment-test-0001"}
    first = staff.post("/api/payments", json=payment)
    assert first.status_code == 201, first.text
    assert first.json()["invoice"]["outstanding_paise"] == 210000
    assert staff.post("/api/payments", json=payment).status_code == 200
    last = staff.post("/api/payments", json=payment | {
        "amount_paise": 210000, "client_event_id": "payment-test-0002"
    })
    assert last.status_code == 201, last.text
    assert last.json()["invoice"]["outstanding_paise"] == 0
