"""The owner's staff and operators."""

from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from auth import OwnerUser, User
from clock import IST
from database import Db
from errors import ApiError
from models import Booking, Operator, Reservation
from models.enums import BookingStatus, ReservationStatus
from schemas.people import (
    EditOperator,
    EditStaff,
    Invite,
    OperatorEdited,
    OperatorIn,
    StaffOut,
    parse_time,
)
from schemas.resources import OperatorOut
from services import accounts
from services.bookings import lock_booking, log_event

router = APIRouter(tags=["people"])
OFFICE_ROLES = ("owner", "staff")


def signed_in_owner(user: OwnerUser) -> User:
    """Demo mode lets anyone claim to be the owner, so it cannot touch real accounts."""
    try:
        UUID(user.id)
    except ValueError as exc:
        raise ApiError(
            403, "REAL_LOGIN_REQUIRED", "Sign in with the owner's real account"
        ) from exc
    return user


RealOwner = Annotated[User, Depends(signed_in_owner)]


@router.post("/operators", status_code=201)
def add_operator(body: OperatorIn, db: Db, _: OwnerUser) -> OperatorOut:
    operator = Operator(id=f"OP-{uuid4().hex[:12]}", active=True, **body.model_dump())
    db.add(operator)
    db.commit()
    return OperatorOut.model_validate(operator)


def _open_jobs(db: Session, operator_id: str) -> list[tuple[str, Reservation]]:
    """Confirmed jobs that this operator has not finished, by booking ID."""
    rows = db.execute(
        select(Booking.id, Reservation)
        .join(Reservation, Reservation.booking_id == Booking.id)
        .where(
            Reservation.operator_id == operator_id,
            Reservation.status == ReservationStatus.ACTIVE,
            Booking.status.in_((BookingStatus.SCHEDULED, BookingStatus.IN_PROGRESS)),
        )
        .order_by(Booking.id)
    )
    return [(booking_id, slot) for booking_id, slot in rows]


def _fits_shift(slot: Reservation, operator: Operator) -> bool:
    first, last = slot.blocked_from.astimezone(IST), slot.ends_at.astimezone(IST)
    return operator.shift_start <= first.time() and last.time() <= operator.shift_end


@router.patch("/operators/{operator_id}")
def edit_operator(
    operator_id: str, body: EditOperator, db: Db, user: OwnerUser
) -> OperatorEdited:
    """Change an operator's details, or set `active` to false when they leave."""
    # Bookings are locked before the operator, as when a schedule is confirmed.
    locked = {
        booking_id: lock_booking(db, booking_id)
        for booking_id, _ in _open_jobs(db, operator_id)
    }
    operator = db.get(Operator, operator_id, with_for_update=True)
    if operator is None:
        raise ApiError(404, "OPERATOR_NOT_FOUND", f"No operator {operator_id}")
    jobs = _open_jobs(db, operator_id)
    if not {booking_id for booking_id, _ in jobs} <= set(locked):
        raise ApiError(409, "JOBS_CHANGED", "Their jobs just changed. Try again")

    changes = body.model_dump(exclude_unset=True, exclude={"reschedule_jobs"})
    shift_changed = any(
        name in changes and changes[name] != getattr(operator, name)
        for name in ("shift_start", "shift_end")
    )
    leaving = operator.active and changes.get("active") is False
    for name, value in changes.items():
        setattr(operator, name, value)
    if operator.shift_end <= operator.shift_start:
        raise ApiError(
            422,
            "INVALID_SHIFT",
            "The shift must end after it starts, on the same day",
            ["shift_start", "shift_end"],
        )

    working = [b for b, _ in jobs if locked[b].status == BookingStatus.IN_PROGRESS]
    if leaving and working:
        raise ApiError(
            409, "JOB_IN_PROGRESS", f"They are still working on {', '.join(working)}"
        )
    displaced = [
        booking_id
        for booking_id, slot in jobs
        if locked[booking_id].status == BookingStatus.SCHEDULED
        and (
            leaving
            or (
                shift_changed
                and slot.ends_at > clock.now()
                and not _fits_shift(slot, operator)
            )
        )
    ]
    if displaced and not body.reschedule_jobs:
        raise ApiError(
            409,
            "OPERATOR_HAS_JOBS",
            f"This needs new slots for {', '.join(displaced)}. "
            "Send reschedule_jobs to go ahead",
            ["reschedule_jobs"],
        )
    for booking_id in displaced:
        # The old slot is released when its replacement is confirmed.
        locked[booking_id].status = BookingStatus.RESCHEDULE_REQUIRED
        log_event(
            db,
            locked[booking_id],
            "OPERATOR_RESCHEDULE_REQUIRED",
            user,
            f"{operator.name} is no longer available",
            {"operator_id": operator.id},
        )
    db.commit()
    return OperatorEdited(
        operator=OperatorOut.model_validate(operator), rescheduled_booking_ids=displaced
    )


@router.post("/operators/{operator_id}/invite", status_code=201)
def invite_operator(
    operator_id: str, body: Invite, db: Db, _: RealOwner
) -> OperatorOut:
    """Email an invitation, and link the new login to this operator."""
    operator = db.get(Operator, operator_id)
    if operator is None:
        raise ApiError(404, "OPERATOR_NOT_FOUND", f"No operator {operator_id}")
    if not operator.active:
        raise ApiError(409, "OPERATOR_INACTIVE", f"{operator.name} is not active")
    if operator.user_id:
        raise ApiError(409, "LOGIN_EXISTS", f"{operator.name} already has a login")
    account = accounts.give_access(body.email, "operator")
    operator.user_id = account["id"]
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(
            409, "LOGIN_IN_USE", "That login belongs to another operator", ["email"]
        ) from exc
    return OperatorOut.model_validate(operator)


def _staff(account: dict[str, Any]) -> StaffOut:
    banned_until = parse_time(account.get("banned_until"))
    return StaffOut(
        user_id=account["id"],
        email=account.get("email"),
        role=accounts.role_of(account),
        active=banned_until is None or banned_until <= clock.now(),
        last_sign_in_at=parse_time(account.get("last_sign_in_at")),
    )


@router.get("/staff")
def list_staff(_: RealOwner) -> list[StaffOut]:
    """Everyone with an office login, including owners."""
    people = [a for a in accounts.list_accounts() if accounts.role_of(a) in OFFICE_ROLES]
    return sorted((_staff(a) for a in people), key=lambda s: (s.role, s.email or ""))


@router.post("/staff", status_code=201)
def invite_staff(body: Invite, _: RealOwner) -> StaffOut:
    """Email an invitation to join as staff."""
    return _staff(accounts.give_access(body.email, "staff"))


@router.patch("/staff/{user_id}")
def edit_staff(user_id: UUID, body: EditStaff, _: RealOwner) -> StaffOut:
    """Block or restore a staff login. Owners cannot be changed here."""
    if accounts.role_of(accounts.get_account(str(user_id))) != "staff":
        raise ApiError(409, "NOT_STAFF", "Only staff logins can be changed here")
    return _staff(accounts.set_blocked(str(user_id), not body.active))
