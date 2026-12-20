from fastapi import APIRouter, UploadFile
from sqlalchemy import select, update

import clock
import member3
from auth import OfficeUser
from database import Db
from errors import ApiError
from models import Booking, BookingEvent, Reservation
from models.enums import BookingStatus, ReservationStatus
from schemas.bookings import (
    DETAIL_FIELDS,
    CreateBooking,
    BookingEventOut,
    BookingOut,
    CancelBooking,
    EditBooking,
    TextBooking,
    VerifyBooking,
    VoiceDraftOut,
)
from services.billing import SERVICE_NAMES_HI, estimate_paise, rupees
from services.bookings import (
    check_references,
    lock_booking,
    log_event,
    queue_number,
    queue_sms,
)
from services.drafts import to_booking_draft

router = APIRouter(tags=["bookings"])


@router.post("/ai/voice-booking")
def voice_booking(audio: UploadFile, db: Db, _: OfficeUser) -> VoiceDraftOut:
    """Draft a booking from Hindi audio. Nothing is saved until POST /bookings."""
    return to_booking_draft(db, member3.voice(audio))


@router.post("/ai/text-booking")
def text_booking(body: TextBooking, db: Db, _: OfficeUser) -> VoiceDraftOut:
    return to_booking_draft(db, member3.draft(member3.Message(text=body.text)))


def booking_out(db: Db, booking: Booking) -> BookingOut:
    source = db.scalar(select(BookingEvent.details["source"].astext).where(
        BookingEvent.booking_id == booking.id, BookingEvent.action == "DRAFTED"
    ))
    return BookingOut.model_validate(booking).model_copy(update={"source": source or "WALK_IN"})


@router.post("/bookings", status_code=201)
def create_booking(body: CreateBooking, db: Db, user: OfficeUser) -> BookingOut:
    check_references(db, body.farmer_id, body.field_id)
    details = body.model_dump(include=set(DETAIL_FIELDS))
    missing = [
        name
        for name in DETAIL_FIELDS
        if details[name] is None or name in body.missing_fields
    ]
    booking = Booking(**details, missing_fields=missing, created_by=user.id)
    db.add(booking)
    db.flush()
    log_event(db, booking, "DRAFTED", user, details={"source": body.source})
    db.commit()
    return BookingOut.model_validate(booking).model_copy(update={"source": body.source})


@router.get("/bookings")
def list_bookings(
    db: Db, _: OfficeUser, status: BookingStatus | None = None
) -> list[BookingOut]:
    """Oldest request first, which is also queue order."""
    query = select(Booking).order_by(Booking.created_at, Booking.id)
    if status:
        query = query.where(Booking.status == status)
    query = query.add_columns(BookingEvent.details["source"].astext).outerjoin(
        BookingEvent,
        (BookingEvent.booking_id == Booking.id) & (BookingEvent.action == "DRAFTED"),
    )
    return [
        BookingOut.model_validate(booking).model_copy(update={"source": source or "WALK_IN"})
        for booking, source in db.execute(query)
    ]


@router.get("/bookings/{booking_id}")
def get_booking(booking_id: str, db: Db, _: OfficeUser) -> BookingOut:
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise ApiError(404, "BOOKING_NOT_FOUND", f"No booking {booking_id}")
    return booking_out(db, booking)


@router.get("/bookings/{booking_id}/events")
def booking_history(booking_id: str, db: Db, _: OfficeUser) -> list[BookingEventOut]:
    rows = db.scalars(
        select(BookingEvent)
        .where(BookingEvent.booking_id == booking_id)
        .order_by(BookingEvent.id)
    )
    return [BookingEventOut.model_validate(e) for e in rows]


@router.patch("/bookings/{booking_id}")
def edit_booking(
    booking_id: str, body: EditBooking, db: Db, user: OfficeUser
) -> BookingOut:
    """Save changes to a draft without verifying it."""
    booking = lock_booking(db, booking_id)
    if booking.status != BookingStatus.PENDING_VERIFICATION:
        raise ApiError(
            409, "ALREADY_VERIFIED", f"Booking is {booking.status}, not a draft"
        )
    changes = body.model_dump(exclude_unset=True)
    details = {name: getattr(booking, name) for name in DETAIL_FIELDS} | changes
    check_references(db, details["farmer_id"], details["field_id"])
    for name, value in changes.items():
        setattr(booking, name, value)
    booking.missing_fields = [
        name
        for name in DETAIL_FIELDS
        if details[name] is None
        or (name in booking.missing_fields and name not in changes)
    ]
    log_event(
        db,
        booking,
        "EDITED",
        user,
        details={"changes": body.model_dump(mode="json", exclude_unset=True)},
    )
    db.commit()
    return booking_out(db, booking)


@router.post("/bookings/{booking_id}/verify")
def verify_booking(
    booking_id: str, body: VerifyBooking, db: Db, user: OfficeUser
) -> BookingOut:
    booking = lock_booking(db, booking_id)
    if booking.status != BookingStatus.PENDING_VERIFICATION:
        raise ApiError(
            409, "ALREADY_VERIFIED", f"Booking is {booking.status}, not a draft"
        )
    corrections = body.model_dump(exclude_unset=True)
    details = {name: getattr(booking, name) for name in DETAIL_FIELDS} | corrections
    unresolved = [
        name
        for name in DETAIL_FIELDS
        if details[name] is None
        or (name in booking.missing_fields and name not in corrections)
    ]
    if unresolved:
        raise ApiError(
            422,
            "DETAILS_MISSING",
            f"Confirm these first: {', '.join(unresolved)}",
            unresolved,
        )
    check_references(db, details["farmer_id"], details["field_id"])
    for name, value in corrections.items():
        setattr(booking, name, value)
    booking.missing_fields = []
    booking.status = BookingStatus.QUEUED
    booking.verified_by = user.id
    booking.verified_at = clock.now()
    log_event(
        db,
        booking,
        "VERIFIED",
        user,
        details={"corrections": body.model_dump(mode="json", exclude_unset=True)},
    )
    queue_sms(
        db,
        booking,
        f"कृषोरा: आपकी बुकिंग {booking.id} दर्ज हो गई है। "
        f"सेवा: {SERVICE_NAMES_HI[booking.service]}, {booking.area_acres} एकड़। "
        f"कतार नंबर: {queue_number(db, booking)}। "
        f"अनुमानित कीमत: {rupees(estimate_paise(booking.service, booking.area_acres))}।",
    )
    db.commit()
    return booking_out(db, booking)


@router.post("/bookings/{booking_id}/cancel")
def cancel_booking(
    booking_id: str, body: CancelBooking, db: Db, user: OfficeUser
) -> BookingOut:
    """Cancel before work starts, and free the machine, attachment and operator."""
    booking = lock_booking(db, booking_id)
    if booking.status not in (
        BookingStatus.PENDING_VERIFICATION,
        BookingStatus.QUEUED,
        BookingStatus.SCHEDULED,
        BookingStatus.RESCHEDULE_REQUIRED,
    ):
        raise ApiError(409, "CANNOT_CANCEL", f"Booking is already {booking.status}")
    db.execute(
        update(Reservation)
        .where(Reservation.booking_id == booking.id)
        .values(status=ReservationStatus.CANCELLED)
    )
    booking.status = BookingStatus.CANCELLED
    log_event(db, booking, "CANCELLED", user, body.reason)
    db.commit()
    return booking_out(db, booking)
