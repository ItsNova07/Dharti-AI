from uuid import uuid4

import pytest

from auth import current_operator
from models import Operator
from tests.test_bookings import error, token  # noqa: F401


def link(client, operator_id, user_id):
    return client.put(f"/api/operators/{operator_id}/login", json={"user_id": user_id})


@pytest.fixture
def signed_in(anonymous, token):  # noqa: F811
    """GET /me as a real operator account."""

    def get(user_id):
        headers = token(sub=user_id, app_metadata={"role": "operator"})
        return anonymous.get("/api/me", headers=headers).json()

    return get


def test_linked_login_finds_its_own_operator(owner, signed_in):
    mohan, vijay = str(uuid4()), str(uuid4())
    assert signed_in(mohan)["operator"] is None
    assert link(owner, "OP1", mohan).json()["user_id"] == mohan
    link(owner, "OP2", vijay)
    assert signed_in(mohan)["operator"]["id"] == "OP1"
    assert signed_in(vijay)["operator"]["id"] == "OP2"
    link(owner, "OP1", None)
    assert signed_in(mohan)["operator"] is None


def test_one_login_cannot_be_two_operators(owner):
    user = str(uuid4())
    assert link(owner, "OP1", user).status_code == 200
    assert link(owner, "OP1", user).status_code == 200
    assert error(link(owner, "OP2", user)) == (409, "LOGIN_IN_USE")


def test_only_the_owner_links_logins(staff, operator, owner):
    for client in (staff, operator):
        assert error(link(client, "OP1", str(uuid4()))) == (403, "FORBIDDEN")
    assert error(link(owner, "OP9", str(uuid4()))) == (404, "OPERATOR_NOT_FOUND")
    # Otherwise a real operator could be tied to the demo login.
    assert error(link(owner, "OP1", "demo-operator")) == (422, "INVALID_REQUEST")


def test_demo_operator_is_op1_unless_named(operator, staff):
    assert operator.get("/api/me").json()["operator"]["id"] == "OP1"
    other = operator.get("/api/me", headers={"X-Demo-Operator": "OP2"}).json()
    assert other["operator"]["id"] == "OP2"
    me = staff.get("/api/me").json()
    assert (me["role"], me["operator"]) == ("staff", None)


def test_demo_operator_header_cannot_change_a_real_login(anonymous, owner, token):  # noqa: F811
    user = str(uuid4())
    link(owner, "OP1", user)
    headers = token(sub=user, app_metadata={"role": "operator"})
    me = anonymous.get("/api/me", headers=headers | {"X-Demo-Operator": "OP2"}).json()
    assert me["operator"]["id"] == "OP1"


def test_operator_routes_refuse_unlinked_and_inactive(db):
    from errors import ApiError

    with pytest.raises(ApiError) as unlinked:
        current_operator(None, None)
    assert unlinked.value.code == "OPERATOR_NOT_LINKED"
    mohan = db.get(Operator, "OP1")
    assert current_operator(None, mohan) is mohan
    mohan.active = False
    with pytest.raises(ApiError) as inactive:
        current_operator(None, mohan)
    assert inactive.value.code == "OPERATOR_INACTIVE"
