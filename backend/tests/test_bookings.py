import time
from datetime import UTC, datetime
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

import auth
import clock
import member3
from config import get_settings
from models import Farmer
from tests.conftest import DRAFT


def error(response):
    return response.status_code, response.json()["error"]["code"]


def test_health(anonymous):
    assert anonymous.get("/api/health").json() == {"status": "ok", "database": "up"}


def test_guide_example_is_saved_verified_and_returns_its_id(staff):
    created = staff.post("/api/bookings", json=DRAFT).json()
    assert {k: created[k] for k in DRAFT} == DRAFT

    verified = staff.post(
        f"/api/bookings/{created['id']}/verify", json={"area_acres": 4.5}
    ).json()
    assert (verified["id"], verified["status"]) == (created["id"], "QUEUED")
    assert verified["area_acres"] == 4.5
    assert verified["verified_by"] == "demo-staff"

    queue = staff.get("/api/bookings", params={"status": "QUEUED"}).json()
    assert [b["id"] for b in queue] == [created["id"]]
    events = staff.get(f"/api/bookings/{created['id']}/events").json()
    assert [e["action"] for e in events] == ["DRAFTED", "VERIFIED"]


def test_doubtful_field_blocks_verification_until_staff_confirm_it(staff):
    draft = DRAFT | {"farmer_id": None, "missing_fields": ["requested_start"]}
    booking = staff.post("/api/bookings", json=draft).json()
    assert booking["missing_fields"] == ["farmer_id", "requested_start"]

    url = f"/api/bookings/{booking['id']}/verify"
    blocked = staff.post(url, json={"farmer_id": "F001"})
    assert error(blocked) == (422, "DETAILS_MISSING")
    assert blocked.json()["error"]["fields"] == ["requested_start"]

    confirmed = {"farmer_id": "F001", "requested_start": DRAFT["requested_start"]}
    assert staff.post(url, json=confirmed).json()["missing_fields"] == []
    assert error(staff.post(url, json={})) == (409, "ALREADY_VERIFIED")


def test_verified_farmer_gets_queue_number_and_price(staff, queued):
    def latest_sms():
        return staff.get("/api/sms").json()[0]["body"]

    first = queued()
    assert first in latest_sms() and "कतार नंबर: 1।" in latest_sms()
    # 5 acres at 45 minutes an acre is 3.75 hours at ₹1,000.
    assert "5.00 एकड़" in latest_sms() and "₹3,750.00" in latest_sms()
    queued(service="SEED_DRILL")  # Needs a tractor too, so it waits behind.
    assert "कतार नंबर: 2।" in latest_sms() and "₹4,500.00" in latest_sms()
    queued(service="HARVESTER")  # A different machine has its own queue.
    assert "कतार नंबर: 1।" in latest_sms() and "₹10,000.00" in latest_sms()


def test_draft_can_be_edited_until_verified(staff):
    doubtful = DRAFT | {"missing_fields": ["village"]}
    booking = staff.post("/api/bookings", json=doubtful).json()
    url = f"/api/bookings/{booking['id']}"
    edited = staff.patch(url, json={"area_acres": 3, "service": None}).json()
    assert (edited["area_acres"], edited["status"]) == (3, "PENDING_VERIFICATION")
    assert edited["missing_fields"] == ["village", "service"]
    wrong_field = staff.patch(url, json={"field_id": "FL002"})
    assert error(wrong_field) == (422, "UNKNOWN_FIELD")
    fixed = {"village": "Rampur", "service": "HARVESTER"}
    assert staff.patch(url, json=fixed).json()["missing_fields"] == []
    assert staff.post(f"{url}/verify", json={}).status_code == 200
    assert error(staff.patch(url, json=fixed)) == (409, "ALREADY_VERIFIED")


def test_bad_drafts_are_refused(staff):
    def post(**changes):
        return staff.post("/api/bookings", json=DRAFT | changes)

    assert error(post(farmer_id="F999")) == (422, "UNKNOWN_FARMER")
    assert error(post(field_id="FL002")) == (422, "UNKNOWN_FIELD")
    assert error(post(area_acres=0)) == (422, "INVALID_REQUEST")
    assert error(post(requested_start="2027-01-07T09:00:00")) == (
        422,
        "INVALID_REQUEST",
    )
    assert error(post(acres=5)) == (422, "INVALID_REQUEST")


def test_member3_routes_need_sign_in_but_no_extra_key(anonymous, operator, staff):
    assert error(anonymous.get("/api/member3/demo")) == (401, "NOT_SIGNED_IN")
    assert error(operator.get("/api/member3/demo")) == (403, "FORBIDDEN")
    assert staff.get("/api/member3/demo").status_code == 200


def test_access(anonymous, operator):
    assert error(anonymous.get("/api/bookings")) == (401, "NOT_SIGNED_IN")
    assert error(anonymous.post("/api/member3/fuel", json={})) == (401, "NOT_SIGNED_IN")
    assert error(operator.get("/api/reports/dashboard")) == (403, "FORBIDDEN")


@pytest.fixture
def token(monkeypatch):
    key = ec.generate_private_key(ec.SECP256R1())

    class Keys:
        def get_signing_key_from_jwt(self, _):
            return type("Key", (), {"key": key.public_key()})

    monkeypatch.setattr(auth, "_jwks", lambda _: Keys())

    def make(**changes):
        claims = {
            "sub": "user-1",
            "aud": "authenticated",
            "iss": "https://project.example/auth/v1",
            "exp": time.time() + 60,
            "app_metadata": {"role": "staff"},
        }
        signed = jwt.encode(claims | changes, key, algorithm="ES256")
        return {"Authorization": f"Bearer {signed}"}

    return make


def test_supabase_token(anonymous, token):
    def get(headers):
        return anonymous.get("/api/bookings", headers=headers)

    assert get(token()).status_code == 200
    assert error(get(token(exp=1))) == (401, "INVALID_TOKEN")
    assert error(get(token(aud="anon"))) == (401, "INVALID_TOKEN")
    assert error(get(token(iss="https://evil.example"))) == (401, "INVALID_TOKEN")
    # Users can edit user_metadata, so a role there must not count.
    self_made = token(app_metadata={}, user_metadata={"role": "owner"})
    assert error(get(self_made)) == (403, "NO_ROLE")


def test_demo_header_is_ignored_outside_demo_mode(staff, monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_mode", False)
    assert error(staff.get("/api/bookings")) == (401, "NOT_SIGNED_IN")


def test_callback_is_saved_once(staff):
    event = {"phone": "+91 90000 00001", "client_event_id": "call-0001"}
    first = staff.post("/api/callbacks", json=event).json()
    assert staff.post("/api/callbacks", json=event).json() == first
    assert (first["phone"], first["farmer_ids"]) == ("9000000001", ["F001"])
    other = event | {"phone": "9000000002"}
    assert error(staff.post("/api/callbacks", json=other)) == (409, "EVENT_REUSED")

    staff.post(f"/api/callbacks/{first['id']}/done")
    assert staff.get("/api/callbacks").json() == []


HEARD = {
    "farmer": "Ramesh",
    "village": "Rampur",
    "equipment": "रोटावेटर",
    "acres": 5,
    "service_date": "2027-01-07",
    "service_time": None,
    "phone": "9000000001",
}


def speak(staff, **changes):
    booking = member3.Draft(**HEARD | changes)
    replies = [
        {"text": "कल पाँच एकड़ के लिए रोटावेटर चाहिए"},
        {"choices": [{"message": {"content": booking.model_dump_json()}}]},
    ]
    with patch("member3.openai", side_effect=replies):
        return staff.post(
            "/api/ai/voice-booking", files={"audio": ("note.ogg", b"audio")}
        )


def test_voice_draft_goes_straight_into_bookings(staff):
    result = speak(staff).json()
    # No time of day was heard, so staff must confirm the suggested one.
    assert result["draft"] == DRAFT | {"missing_fields": ["requested_start"]}
    assert staff.post("/api/bookings", json=result["draft"]).status_code == 201


def test_hindi_village_name_suggests_the_only_field(staff):
    draft = speak(staff, village="रामपुर").json()["draft"]
    assert (draft["field_id"], draft["village"]) == ("FL001", "Rampur")
    assert draft["missing_fields"] == ["requested_start", "field_id", "village"]


def test_voice_date_survives_an_added_time(staff):
    draft = speak(staff, service_date="2027-01-07T09:00:00").json()["draft"]
    assert draft["requested_start"] == DRAFT["requested_start"]
    for unusable in ("2020-01-01T09:00:00", "kal"):
        draft = speak(staff, service_date=unusable).json()["draft"]
        assert draft["requested_start"] is None


def test_spoken_time_is_kept(staff):
    draft = speak(staff, service_time="14:30").json()["draft"]
    assert draft == DRAFT | {"requested_start": "2027-01-07T14:30:00+05:30"}
    # Midnight is a real time, not a missing one.
    draft = speak(staff, service_time="00:00").json()["draft"]
    assert draft["requested_start"] == "2027-01-07T00:00:00+05:30"
    assert draft["missing_fields"] == []


def test_unusable_spoken_time_is_left_to_staff(staff):
    for unusable in ("subah", "25:00", ""):
        draft = speak(staff, service_time=unusable).json()["draft"]
        assert draft == DRAFT | {"missing_fields": ["requested_start"]}
    # A time without a day is not enough to suggest a start.
    result = speak(staff, service_date=None, service_time="14:30").json()
    assert result["draft"]["requested_start"] is None
    assert result["heard"]["service_time"] == "14:30"


def test_time_already_past_today_needs_confirmation(staff, monkeypatch):
    # draft() reads the real date, so move the test clock past the booking instead.
    late = datetime(2027, 1, 7, 12, tzinfo=UTC)
    monkeypatch.setattr(clock, "now", lambda: late)
    draft = speak(staff, service_time="14:30").json()["draft"]
    assert draft["requested_start"] == "2027-01-07T14:30:00+05:30"
    assert draft["missing_fields"] == ["requested_start"]


def test_voice_draft_never_guesses(staff, db):
    assert speak(staff, equipment="ट्रैक्टर").json()["draft"]["service"] is None
    assert speak(staff, phone=None).json()["draft"]["farmer_id"] is None
    assert speak(staff, acres=1e9).json()["draft"]["area_acres"] is None

    db.add(Farmer(id="F9", name="Suresh", phone="9000000001", village="Rampur"))
    db.commit()
    assert speak(staff).json()["draft"]["farmer_id"] == "F001"
    assert speak(staff, farmer=None).json()["draft"]["farmer_id"] is None


def test_missing_openai_key_is_explained(staff):
    response = staff.post("/api/ai/text-booking", json={"text": "ट्रैक्टर चाहिए"})
    assert response.status_code == 503
    assert "OPENAI_API_KEY" in response.json()["error"]["message"]


def test_voice_source_survives_inbox_and_detail(staff):
    created = staff.post("/api/bookings", json=DRAFT | {"source": "VOICE_NOTE"}).json()
    assert created["source"] == "VOICE_NOTE"
    inbox = staff.get("/api/bookings?status=PENDING_VERIFICATION").json()
    assert next(row for row in inbox if row["id"] == created["id"])["source"] == "VOICE_NOTE"
    assert staff.get("/api/bookings/" + created["id"]).json()["source"] == "VOICE_NOTE"
