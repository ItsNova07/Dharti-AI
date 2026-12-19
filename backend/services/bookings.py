from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import User
from errors import ApiError
from models import Booking, BookingEvent, Farmer, Field, SimulatedSms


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
