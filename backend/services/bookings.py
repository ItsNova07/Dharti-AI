from typing import Any

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from auth import User
from errors import ApiError
from models import Booking, BookingEvent, Farmer, Field, SimulatedSms
from models.enums import SERVICE_NEEDS, BookingStatus, Service


def lock_booking(db: Session, booking_id: str) -> Booking:
    """Load a booking and hold its row until the transaction ends."""
    booking = db.scalar(
        select(Booking)
        .where(Booking.id == booking_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if booking is None:
        raise ApiError(404, "BOOKING_NOT_FOUND", f"No booking {booking_id}")
    return booking


def check_references(db: Session, farmer_id: str | None, field_id: str | None) -> None:
    if farmer_id and db.get(Farmer, farmer_id) is None:
        raise ApiError(422, "UNKNOWN_FARMER", f"No farmer {farmer_id}", ["farmer_id"])
    if field_id:
        field = db.get(Field, field_id)
        if field is None or (farmer_id and field.farmer_id != farmer_id):
            raise ApiError(
                422, "UNKNOWN_FIELD", "That field is not this farmer's", ["field_id"]
            )


def same_machine_services(service: Service) -> list[Service]:
    """Services that compete for the same kind of machine."""
    machine_type = SERVICE_NEEDS[service][0]
    return [s for s, needs in SERVICE_NEEDS.items() if needs[0] == machine_type]


def queue_number(db: Session, booking: Booking) -> int:
    """Place among waiting requests for the same kind of machine, from 1."""
    ahead = db.scalar(
        select(func.count(Booking.id)).where(
            Booking.status.in_(
                (BookingStatus.QUEUED, BookingStatus.RESCHEDULE_REQUIRED)
            ),
            Booking.service.in_(same_machine_services(booking.service)),
            tuple_(Booking.created_at, Booking.id)
            < tuple_(booking.created_at, booking.id),
        )
    )
    return ahead + 1


def log_event(
    db: Session,
    booking: Booking,
    action: str,
    actor: User,
    reason: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        BookingEvent(
            booking_id=booking.id,
            action=action,
            actor=actor.id,
            reason=reason,
            details=details or {},
        )
    )


def queue_sms(db: Session, booking: Booking, body: str) -> None:
    """Write to the simulator's inbox. No real message is ever sent."""
    farmer = db.get(Farmer, booking.farmer_id)
    db.add(SimulatedSms(booking_id=booking.id, phone=farmer.phone, body=body))
