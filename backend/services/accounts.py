"""Sign-in accounts, through Supabase's admin API.

The service role key can do anything in the project, so it stays in this file and
on the server. Only the owner's routes call these functions.
"""

from typing import Any

import httpx

from config import get_settings
from errors import ApiError

PAGE = 1000
# Supabase has no "disabled" switch, only a ban with a length. This is 100 years.
BANNED = "876000h"


def _call(method: str, path: str, **kwargs: Any) -> dict[str, Any]:
    settings = get_settings()
    base, key = settings.supabase_url.rstrip("/"), settings.supabase_service_role_key
    if not base or not key:
        raise ApiError(
            503,
            "ACCOUNTS_NOT_CONFIGURED",
            "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server",
        )
    try:
        response = httpx.request(
            method,
            f"{base}/auth/v1{path}",
            headers={"apikey": key, "Authorization": f"Bearer {key}"},
            timeout=20,
            **kwargs,
        )
        status = response.status_code
        if status in (401, 403):
            raise ApiError(
                503, "ACCOUNTS_KEY_REJECTED", "Supabase refused the server's key"
            )
        if status == 404:
            raise ApiError(404, "ACCOUNT_NOT_FOUND", "No such account")
        if status == 429:
            raise ApiError(
                429, "TOO_MANY_INVITES", "Email limit reached. Try again later"
            )
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise ApiError(
            502, "ACCOUNTS_UNAVAILABLE", "Supabase could not complete this"
        ) from exc


def role_of(account: dict[str, Any]) -> str | None:
    return (account.get("app_metadata") or {}).get("role")


def list_accounts() -> list[dict[str, Any]]:
    accounts: list[dict[str, Any]] = []
    page = 1
    while True:
        query = {"page": page, "per_page": PAGE}
        found = _call("GET", "/admin/users", params=query)["users"]
        accounts += found
        if len(found) < PAGE:
            return accounts
        page += 1


def get_account(account_id: str) -> dict[str, Any]:
    return _call("GET", f"/admin/users/{account_id}")


def set_blocked(account_id: str, blocked: bool) -> dict[str, Any]:
    changes = {"ban_duration": BANNED if blocked else "none"}
    return _call("PUT", f"/admin/users/{account_id}", json=changes)


def give_access(email: str, role: str) -> dict[str, Any]:
    """Invite this person, or give a role to an account that has none yet.

    Safe to repeat if an earlier attempt stopped halfway.
    """
    matches = (a for a in list_accounts() if (a.get("email") or "").lower() == email)
    account = next(matches, None)
    if account is None:
        account = _call("POST", "/invite", json={"email": email})
    elif role_of(account) == role:
        return account
    elif role_of(account):
        raise ApiError(
            409, "ACCOUNT_HAS_ROLE", f"Already signed up as {role_of(account)}"
        )
    elif not account.get("email_confirmed_at") and not account.get("invited_at"):
        # Anyone can sign up with someone else's address, so wait for proof.
        raise ApiError(
            409, "EMAIL_NOT_CONFIRMED", "They must confirm their email address first"
        )
    changes = {"app_metadata": {"role": role}}
    return _call("PUT", f"/admin/users/{account['id']}", json=changes)
