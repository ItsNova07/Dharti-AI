from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import and_, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from auth import OfficeUser
from clock import IST, day_bounds
from config import Settings, get_settings
from database import Db
from errors import ApiError
from models import (
    Attachment,
    Booking,
    Machine,
    MachineAttachment,
    MaintenanceWindow,
    Operator,
    Reservation,
)
from models.enums import (
    SERVICE_NEEDS,
    BookingStatus,
    ReservationStatus,
    ResourceStatus,
)
from schemas.schedules import (
    ConfirmSchedule,
    GenerateSchedule,
    ReservationOut,
    ScheduleOut,
)
from services.bookings import (
    lock_booking,
    log_event,
    queue_sms,
    same_machine_services,
)
from services.planner import build_schedule

router = APIRouter(tags=["scheduling"])
Config = Annotated[Settings, Depends(get_settings)]
OUT_OF_SERVICE = (ResourceStatus.MAINTENANCE, ResourceStatus.BREAKDOWN)


def _propose(
    body: GenerateSchedule, db: Session, settings: Settings, *statuses: BookingStatus
) -> ScheduleOut:
    if body.day < clock.now().astimezone(IST).date():
        raise ApiError(422, "DAY_IN_PAST", "Choose today or a later day", ["day"])
    mode = body.mode or ("demo" if settings.demo_mode else "live")
    return ScheduleOut(**build_schedule(db, body.day, mode, statuses))


@router.post("/scheduling/generate")
def generate_schedule(
    body: GenerateSchedule, db: Db, _: OfficeUser, settings: Config
) -> ScheduleOut:
    """Propose slots for one day. Nothing is reserved until staff confirm."""
    return _propose(
        body, db, settings, BookingStatus.QUEUED, BookingStatus.RESCHEDULE_REQUIRED
    )


@router.post("/scheduling/recover")
def recover_schedule(
    body: GenerateSchedule, db: Db, _: OfficeUser, settings: Config
) -> ScheduleOut:
    """Propose replacements only for jobs a breakdown has displaced."""
    return _propose(body, db, settings, BookingStatus.RESCHEDULE_REQUIRED)


@router.get("/schedules")
def list_schedules(db: Db, _: OfficeUser, day: date) -> list[ReservationOut]:
    start, end = day_bounds(day)
    rows = db.scalars(
        select(Reservation)
        .where(
            Reservation.status == ReservationStatus.ACTIVE,
            Reservation.starts_at < end,
            Reservation.ends_at > start,
        )
        .order_by(Reservation.starts_at)
    )
    return [ReservationOut.model_validate(r) for r in rows]


def _conflict(message: str, *fields: str) -> ApiError:
    return ApiError(409, "SCHEDULE_CONFLICT", message, list(fields))


def _lock_resources(
    db: Session, body: ConfirmSchedule
) -> tuple[Machine, Attachment | None, Operator]:
    """Lock in a fixed order so two people cannot deadlock."""
    machine = db.get(Machine, body.machine_id, with_for_update=True)
    if machine is None:
        raise ApiError(422, "UNKNOWN_MACHINE", "No such machine", ["machine_id"])
    attachment = None
    if body.attachment_id:
        attachment = db.get(Attachment, body.attachment_id, with_for_update=True)
        if attachment is None:
            raise ApiError(
                422, "UNKNOWN_ATTACHMENT", "No such attachment", ["attachment_id"]
            )
    operator = db.get(Operator, body.operator_id, with_for_update=True)
    if operator is None:
        raise ApiError(422, "UNKNOWN_OPERATOR", "No such operator", ["operator_id"])
    return machine, attachment, operator


def _check_equipment(
    db: Session, booking: Booking, machine: Machine, attachment: Attachment | None
) -> None:
    machine_type, attachment_type = SERVICE_NEEDS[booking.service]
    if machine.type != machine_type:
        raise ApiError(422, "WRONG_MACHINE", f"Needs a {machine_type}", ["machine_id"])
    if (attachment.type if attachment else None) != attachment_type:
        raise ApiError(
            422,
            "WRONG_ATTACHMENT",
            f"Attachment must be {attachment_type or 'empty'}",
            ["attachment_id"],
        )
    if attachment and not db.get(MachineAttachment, (machine.id, attachment.id)):
        raise ApiError(
            422,
            "INCOMPATIBLE_ATTACHMENT",
            f"{attachment.name} does not fit {machine.name}",
            ["attachment_id"],
        )
    if machine.status in OUT_OF_SERVICE:
        raise _conflict(f"{machine.name} is out of service", "machine_id")
    if attachment and attachment.status in OUT_OF_SERVICE:
        raise _conflict(f"{attachment.name} is out of service", "attachment_id")


def _check_times(db: Session, body: ConfirmSchedule, operator: Operator) -> None:
    if body.ends_at <= body.starts_at:
        raise ApiError(422, "INVALID_TIMES", "Work must end after it starts")
    if body.starts_at < clock.now():
        raise _conflict("That start time has passed", "starts_at")
    leaves = body.starts_at - timedelta(minutes=body.travel_minutes)
    first, last = leaves.astimezone(IST), body.ends_at.astimezone(IST)
    if (
        not operator.active
        or first.date() != last.date()
        or first.time() < operator.shift_start
        or last.time() > operator.shift_end
    ):
        raise _conflict(f"Outside {operator.name}'s shift", "operator_id")
    maintenance = select(MaintenanceWindow.id).where(
        MaintenanceWindow.machine_id == body.machine_id,
        MaintenanceWindow.starts_at < body.ends_at,
        MaintenanceWindow.ends_at > leaves,
    )
    if db.scalar(maintenance.limit(1)):
        raise _conflict("Machine has maintenance at that time", "machine_id")


def _skipped_requests(
    db: Session, booking: Booking, body: ConfirmSchedule
) -> list[str]:
    """Earlier requests still waiting for this kind of machine at this time."""
    query = (
        select(Booking.id)
        .where(
            Booking.status == BookingStatus.QUEUED,
            Booking.service.in_(same_machine_services(booking.service)),
            Booking.created_at < booking.created_at,
            Booking.requested_start <= body.starts_at,
        )
        .order_by(Booking.created_at)
    )
    return list(db.scalars(query))


@router.post("/schedules/confirm", status_code=201)
def confirm_schedule(body: ConfirmSchedule, db: Db, user: OfficeUser) -> ReservationOut:
    """Recheck a proposal and reserve it. 409 means refresh and generate again."""
    booking = lock_booking(db, body.booking_id)
    displaced = booking.status == BookingStatus.RESCHEDULE_REQUIRED
    if booking.status != BookingStatus.QUEUED and not displaced:
        raise _conflict(f"Booking is already {booking.status}", "booking_id")
    if body.starts_at < booking.requested_start:
        raise ApiError(422, "TOO_EARLY", "Starts before the farmer asked", ["starts_at"])
    machine, attachment, operator = _lock_resources(db, body)
    _check_equipment(db, booking, machine, attachment)
    _check_times(db, body, operator)

    # A displaced booking already had its turn, so it skips nobody.
    skipped = [] if displaced else _skipped_requests(db, booking, body)
    if skipped and not body.priority_reason:
        raise ApiError(
            422,
            "PRIORITY_REASON_REQUIRED",
            f"Earlier requests are still waiting: {', '.join(skipped)}",
            ["priority_reason"],
        )

    leaves = body.starts_at - timedelta(minutes=body.travel_minutes)
    # Displaced bookings still hold old slots they can no longer use. Release this
    # booking's own, and any other that is in the way.
    same_resource = [
        Reservation.machine_id == machine.id,
        Reservation.operator_id == operator.id,
    ]
    if attachment:
        same_resource.append(Reservation.attachment_id == attachment.id)
    in_the_way = and_(
        Reservation.status == ReservationStatus.ACTIVE,
        Reservation.booking_id.in_(
            select(Booking.id).where(
                Booking.status == BookingStatus.RESCHEDULE_REQUIRED
            )
        ),
        or_(*same_resource),
        Reservation.blocked_from < body.ends_at,
        Reservation.ends_at > leaves,
    )
    db.execute(
        update(Reservation)
        .where(or_(Reservation.booking_id == booking.id, in_the_way))
        .values(status=ReservationStatus.CANCELLED)
        .execution_options(synchronize_session=False)
    )
    reservation = Reservation(
        booking_id=booking.id,
        machine_id=machine.id,
        attachment_id=attachment.id if attachment else None,
        operator_id=operator.id,
        blocked_from=leaves,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        confirmed_by=user.id,
    )
    db.add(reservation)
    try:
        db.flush()
    except IntegrityError as exc:
        # The database's no-overlap constraints have the final say.
        name = exc.orig.diag.constraint_name or ""
        db.rollback()
        if not name.startswith("no_overlap_"):
            raise
        resource = name.removeprefix("no_overlap_")
        raise _conflict(
            f"{resource} is already booked at that time", resource
        ) from exc

    booking.status = BookingStatus.SCHEDULED
    log_event(
        db,
        booking,
        "RESCHEDULED" if displaced else "SCHEDULED",
        user,
        body.priority_reason,
        {"reservation_id": reservation.id, "skipped_requests": skipped},
    )
    when = body.starts_at.astimezone(IST).strftime("%d/%m/%Y, %H:%M")
    queue_sms(
        db,
        booking,
        f"कृषोरा: आपकी बुकिंग {booking.id} पक्की है। मशीन: {machine.name}। "
        f"समय: {when}। ऑपरेटर: {operator.name}।",
    )
    db.commit()
    return ReservationOut.model_validate(reservation)
