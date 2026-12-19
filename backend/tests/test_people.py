"""The owner adds, edits and removes operators and staff."""

from uuid import uuid4

import pytest

from config import get_settings
from models import Booking, Operator
from services import accounts
from tests.test_bookings import error, token  # noqa: F401
from tests.test_schedules import DAY, confirm, generate

RAVI = {
    "name": "Ravi",
    "phone": "+91 90000 00013",
    "shift_start": "08:00",
    "shift_end": "18:00",
    "hourly_wage_paise": 16000,
}


def edit(client, operator_id, **changes):
    return client.patch(f"/api/operators/{operator_id}", json=changes)


def test_owner_adds_and_edits_an_operator(owner):
    added = owner.post("/api/operators", json=RAVI)
    assert added.status_code == 201, added.text
    ravi = added.json()
    assert (ravi["phone"], ravi["hourly_wage_paise"]) == ("9000000013", 16000)
    assert (ravi["active"], ravi["user_id"]) == (True, None)
    assert ravi in owner.get("/api/operators").json()

    edited = edit(owner, ravi["id"], hourly_wage_paise=None, shift_end="17:00").json()
    assert edited["rescheduled_booking_ids"] == []
    assert edited["operator"] == ravi | {
        "hourly_wage_paise": None,
        "shift_end": "17:00:00",
    }


def test_bad_operator_details_are_refused(owner):
    def post(**changes):
        return error(owner.post("/api/operators", json=RAVI | changes))

    invalid = (422, "INVALID_REQUEST")
    assert post(shift_end="08:00") == invalid
    assert post(shift_start="08:00+05:30") == invalid
    assert post(phone="123") == invalid
    assert post(hourly_wage_paise=-1) == invalid
    assert error(edit(owner, "OP1", name=None)) == invalid
    assert error(edit(owner, "OP1", active=None)) == invalid
    assert error(edit(owner, "OP1", shift_end="07:00")) == (422, "INVALID_SHIFT")
    assert error(edit(owner, "OP9", name="X")) == (404, "OPERATOR_NOT_FOUND")


def test_only_the_owner_manages_people(staff, operator):
    for client in (staff, operator):
        forbidden = (403, "FORBIDDEN")
        assert error(client.post("/api/operators", json=RAVI)) == forbidden
        assert error(edit(client, "OP1", active=False)) == forbidden
        assert error(client.get("/api/staff")) == forbidden
        body = {"email": "a@example.com"}
        assert error(client.post("/api/staff", json=body)) == forbidden
        assert error(client.post("/api/operators/OP1/invite", json=body)) == forbidden


@pytest.fixture
def job(staff, queued):
    queued()
    proposal = generate(staff)["proposals"][0]
    assert confirm(staff, proposal).status_code == 201
    return proposal


def test_leaving_operators_jobs_go_to_someone_else(owner, staff, job, db):
    leaver, booking = job["operator_id"], job["booking_id"]
    refused = edit(owner, leaver, active=False)
    assert error(refused) == (409, "OPERATOR_HAS_JOBS")
    assert booking in refused.json()["error"]["message"]
    assert db.get(Operator, leaver).active
    assert db.get(Booking, booking).status == "SCHEDULED"

    done = edit(owner, leaver, active=False, reschedule_jobs=True).json()
    assert done["rescheduled_booking_ids"] == [booking]
    [proposal] = generate(staff, "recover")["proposals"]
    assert proposal["operator_id"] != leaver
    assert confirm(staff, proposal).status_code == 201
    assert edit(owner, leaver, active=True).json()["operator"]["active"] is True


def test_operator_cannot_be_removed_mid_job(owner, operator, job):
    headers = {"X-Demo-Operator": job["operator_id"]}
    url = f"/api/jobs/{job['booking_id']}/start"
    assert operator.post(url, headers=headers).status_code == 200
    refused = edit(owner, job["operator_id"], active=False, reschedule_jobs=True)
    assert error(refused) == (409, "JOB_IN_PROGRESS")


def test_shorter_shift_moves_only_jobs_outside_it(owner, job):
    who = job["operator_id"]
    assert job["starts_at"] == f"{DAY}T09:00:00+05:30"
    assert edit(owner, who, shift_end="17:00").json()["rescheduled_booking_ids"] == []
    refused = edit(owner, who, shift_end="10:00")
    assert error(refused) == (409, "OPERATOR_HAS_JOBS")
    moved = edit(owner, who, shift_end="10:00", reschedule_jobs=True).json()
    assert moved["rescheduled_booking_ids"] == [job["booking_id"]]


class FakeSupabase:
    """Stands in for the admin API, and checks how it is called."""

    def __init__(self):
        self.users = []
        self.invited = []

    def add(self, email, role=None, **details):
        user = {
            "id": str(uuid4()),
            "email": email,
            "app_metadata": {"role": role} if role else {},
            "email_confirmed_at": "2026-12-01T00:00:00Z",
        }
        self.users.append(user | details)
        return self.users[-1]

    def __call__(self, method, path, params=None, json=None):
        if (method, path) == ("GET", "/admin/users"):
            start = (params["page"] - 1) * params["per_page"]
            return {"users": self.users[start : start + params["per_page"]]}
        if (method, path) == ("POST", "/invite"):
            self.invited.append(json["email"])
            at = "2026-12-19T00:00:00Z"
            return self.add(json["email"], email_confirmed_at=None, invited_at=at)
        user = next(u for u in self.users if path == f"/admin/users/{u['id']}")
        if method == "PUT":
            user["app_metadata"] |= json.get("app_metadata", {})
            if "ban_duration" in json:
                banned = json["ban_duration"] != "none"
                user["banned_until"] = "2126-01-01T00:00:00.5Z" if banned else None
        return user


@pytest.fixture
def supabase(monkeypatch):
    fake = FakeSupabase()
    monkeypatch.setattr(accounts, "_call", fake)
    return fake


@pytest.fixture
def real_owner(anonymous, token):  # noqa: F811
    anonymous.headers.update(token(sub=str(uuid4()), app_metadata={"role": "owner"}))
    return anonymous


def test_owner_invites_blocks_and_restores_staff(real_owner, supabase):
    supabase.add("boss@example.com", "owner")
    supabase.add("mohan@example.com", "operator")
    invited = real_owner.post("/api/staff", json={"email": " Asha@Example.com "})
    assert invited.status_code == 201, invited.text
    asha = invited.json()
    assert (asha["email"], asha["role"]) == ("asha@example.com", "staff")
    assert (asha["active"], asha["last_sign_in_at"]) == (True, None)

    # A repeat after a lost reply sends no second email.
    again = real_owner.post("/api/staff", json={"email": "asha@example.com"})
    assert again.json() == asha and supabase.invited == ["asha@example.com"]
    people = real_owner.get("/api/staff").json()
    assert [p["email"] for p in people] == ["boss@example.com", "asha@example.com"]

    url = f"/api/staff/{asha['user_id']}"
    assert real_owner.patch(url, json={"active": False}).json()["active"] is False
    assert real_owner.patch(url, json={"active": True}).json()["active"] is True


def test_staff_routes_cannot_change_owners_or_operators(real_owner, supabase):
    for role in ("owner", "operator"):
        user = supabase.add(f"{role}@example.com", role)
        url = f"/api/staff/{user['id']}"
        refused = real_owner.patch(url, json={"active": False})
        assert error(refused) == (409, "NOT_STAFF")
        refused = real_owner.post("/api/staff", json={"email": user["email"]})
        assert error(refused) == (409, "ACCOUNT_HAS_ROLE")


def test_existing_accounts_need_a_proven_email(real_owner, supabase):
    def invite(email):
        return real_owner.post("/api/staff", json={"email": email})

    supabase.add("signed-up@example.com")
    assert invite("signed-up@example.com").json()["role"] == "staff"
    supabase.add("unproven@example.com", email_confirmed_at=None)
    assert error(invite("unproven@example.com")) == (409, "EMAIL_NOT_CONFIRMED")
    # An invitation that stopped before the role was set can be finished.
    supabase.add("half@example.com", email_confirmed_at=None, invited_at="2026-12-19")
    assert invite("half@example.com").json()["role"] == "staff"
    assert supabase.invited == []
    assert error(invite("not an email")) == (422, "INVALID_REQUEST")


def test_invited_operator_gets_a_linked_login(real_owner, supabase, db):
    def invite(operator_id, email):
        url = f"/api/operators/{operator_id}/invite"
        return real_owner.post(url, json={"email": email})

    linked = invite("OP1", "mohan@example.com")
    assert linked.status_code == 201, linked.text
    [account] = supabase.users
    assert account["app_metadata"] == {"role": "operator"}
    assert linked.json()["user_id"] == account["id"]
    assert error(invite("OP1", "new@example.com")) == (409, "LOGIN_EXISTS")
    assert error(invite("OP2", "mohan@example.com")) == (409, "LOGIN_IN_USE")
    assert error(invite("OP9", "new@example.com")) == (404, "OPERATOR_NOT_FOUND")
    db.get(Operator, "OP2").active = False
    db.commit()
    assert error(invite("OP2", "new@example.com")) == (409, "OPERATOR_INACTIVE")


def test_demo_owner_cannot_touch_real_accounts(owner, supabase):
    body = {"email": "attacker@example.com"}
    refused = (403, "REAL_LOGIN_REQUIRED")
    assert error(owner.get("/api/staff")) == refused
    assert error(owner.post("/api/staff", json=body)) == refused
    assert error(owner.post("/api/operators/OP1/invite", json=body)) == refused
    url = f"/api/staff/{uuid4()}"
    assert error(owner.patch(url, json={"active": False})) == refused
    assert supabase.users == []


@pytest.mark.parametrize(
    ("status", "expected"),
    [
        (401, (503, "ACCOUNTS_KEY_REJECTED")),
        (404, (404, "ACCOUNT_NOT_FOUND")),
        (429, (429, "TOO_MANY_INVITES")),
        (500, (502, "ACCOUNTS_UNAVAILABLE")),
    ],
)
def test_supabase_problems_are_explained(real_owner, monkeypatch, status, expected):
    import httpx

    sent = []

    def reply(method, url, headers, **_):
        sent.append((url, headers["apikey"]))
        return httpx.Response(status, request=httpx.Request(method, url))

    monkeypatch.setattr(get_settings(), "supabase_service_role_key", "")
    missing = real_owner.get("/api/staff")
    assert error(missing) == (503, "ACCOUNTS_NOT_CONFIGURED")
    monkeypatch.setattr(get_settings(), "supabase_service_role_key", "secret-test-key")
    monkeypatch.setattr(accounts.httpx, "request", reply)
    response = real_owner.get("/api/staff")
    assert error(response) == expected
    assert "secret-test-key" not in response.text
    url = "https://project.example/auth/v1/admin/users"
    assert sent == [(url, "secret-test-key")]
