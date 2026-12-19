"""Who is calling, and are they allowed to?

Real sign-in: a Supabase access token whose `app_metadata.role` is one of ROLES.
`app_metadata` is used because users can edit their own `user_metadata`.
Demo mode: an `X-Demo-Role` header instead of a token.
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, Header

from config import Settings, get_settings
from errors import ApiError

ROLES = ("owner", "manager", "staff", "operator")


@dataclass(frozen=True)
class User:
    id: str
    role: str


@lru_cache
def _jwks(supabase_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{supabase_url}/auth/v1/.well-known/jwks.json")


def _user_from_token(token: str, settings: Settings) -> User:
    base = settings.supabase_url.rstrip("/")
    if not base:
        raise ApiError(503, "AUTH_NOT_CONFIGURED", "SUPABASE_URL is not set")
    try:
        claims = jwt.decode(
            token,
            _jwks(base).get_signing_key_from_jwt(token).key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
            issuer=f"{base}/auth/v1",
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWKClientConnectionError as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Cannot reach Supabase Auth") from exc
    except jwt.PyJWTError as exc:
        raise ApiError(401, "INVALID_TOKEN", "Sign in again") from exc
    role = (claims.get("app_metadata") or {}).get("role")
    if role not in ROLES:
        raise ApiError(403, "NO_ROLE", "This account has no Krishora role")
    return User(claims["sub"], role)


def current_user(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
    x_demo_role: Annotated[str | None, Header()] = None,
) -> User:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() == "bearer" and token:
        return _user_from_token(token, settings)
    if settings.demo_mode and x_demo_role in ROLES:
        return User(f"demo-{x_demo_role}", x_demo_role)
    raise ApiError(401, "NOT_SIGNED_IN", "Sign in to continue")


def require_role(*allowed: str):
    def check(user: Annotated[User, Depends(current_user)]) -> User:
        if user.role not in allowed:
            raise ApiError(403, "FORBIDDEN", f"Requires role: {', '.join(allowed)}")
        return user

    return check


SignedIn = Annotated[User, Depends(current_user)]
OfficeUser = Annotated[User, Depends(require_role("owner", "manager", "staff"))]
ManagerUser = Annotated[User, Depends(require_role("owner", "manager"))]
