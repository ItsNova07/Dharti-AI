"""Field-job lifecycle. The caller owns the transaction and supplies the actor."""
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from clock import IST, day_bounds
from errors import ApiError
from models import JobRecord, Reservation
from models.enums import BookingStatus, ReservationStatus
from services.bookings import lock_booking, log_event


@dataclass(frozen=True)
class Readings:
    client_event_id: str
    meter_start: Decimal
    meter_end: Decimal
    area_acres: Decimal
    stuck_minutes: int
    finished_at: datetime

    def validate(self) -> None:
        numbers = (self.meter_start, self.meter_end, self.area_acres)
        if not all(n.is_finite() for n in numbers):
            raise ApiError(422, "INVALID_READINGS", "Readings must be finite")
        if self.meter_start < 0 or self.meter_end <= self.meter_start or self.area_acres <= 0:
            raise ApiError(422, "INVALID_READINGS", "Check meter readings and worked area")
        if (self.meter_end >= Decimal("100000000") or self.area_acres >= Decimal("1000000")
                or any(n != n.quantize(Decimal("0.01")) for n in numbers)):
            raise ApiError(422, "INVALID_READINGS", "Use at most two decimal places within the recorded range")
        if type(self.stuck_minutes) is not int or self.stuck_minutes < 0 or self.stuck_minutes > (self.meter_end - self.meter_start) * 60:
            raise ApiError(422, "INVALID_STUCK_TIME", "Stuck time exceeds the recorded work period")
        if not 8 <= len(self.client_event_id) <= 100 or self.finished_at.utcoffset() is None:
            raise ApiError(422, "INVALID_READINGS", "Provide an event ID and an offset-aware finish time")


def check_finish(finished_at: datetime, slot: Reservation) -> None:
    """Work may start and finish early, but not before the day it was booked for."""
    day, _ = day_bounds(slot.starts_at.astimezone(IST).date())
    if finished_at < day:
        raise ApiError(422, "INVALID_FINISH_TIME",
                       "Work finished before the booked day. Ask the office to move the booking")


def _matches(record: JobRecord, body: Readings) -> bool:
    return (
        record.client_event_id == body.client_event_id
        and record.meter_start == body.meter_start
        and record.meter_end == body.meter_end
        and record.area_acres == body.area_acres
        and record.stuck_minutes == body.stuck_minutes
        and record.finished_at == body.finished_at
    )


def record_work(db: Session, booking_id: str, body: Readings, actor: Any) -> JobRecord:
    body.validate()
    booking = lock_booking(db, booking_id)
    existing = db.get(JobRecord, booking_id)
    if existing:
        if _matches(existing, body):
            return existing
        raise ApiError(409, "JOB_ALREADY_RECORDED", "Different readings are already recorded")
    used = db.scalar(select(JobRecord).where(JobRecord.client_event_id == body.client_event_id))
    if used:
        raise ApiError(409, "EVENT_ID_REUSED", "This event belongs to another job")
    if booking.status not in (BookingStatus.SCHEDULED, BookingStatus.IN_PROGRESS):
        raise ApiError(409, "INVALID_JOB_STATE", f"Cannot record work in {booking.status}")
    reservation = db.scalar(select(Reservation).where(
        Reservation.booking_id == booking_id, Reservation.status == ReservationStatus.ACTIVE
    ))
    if reservation is None:
        raise ApiError(409, "NO_RESERVATION", "The job has no active reservation")
    check_finish(body.finished_at, reservation)
    if booking.status == BookingStatus.SCHEDULED:
        booking.status = BookingStatus.IN_PROGRESS
        log_event(db, booking, "WORK_STARTED", actor)
    record = JobRecord(
        booking_id=booking_id, client_event_id=body.client_event_id,
        operator_id=reservation.operator_id, meter_start=body.meter_start,
        meter_end=body.meter_end, area_acres=body.area_acres,
        stuck_minutes=body.stuck_minutes, finished_at=body.finished_at,
    )
    db.add(record)
    booking.status = BookingStatus.AWAITING_CONFIRMATION
    log_event(db, booking, "WORK_RECORDED", actor, details={"client_event_id": body.client_event_id})
    db.flush()
    return record


def confirm_work(db: Session, booking_id: str, actor: Any) -> None:
    """Complete a recorded job after the caller has established confirmation."""
    booking = lock_booking(db, booking_id)
    if booking.status == BookingStatus.COMPLETED:
        return
    if booking.status != BookingStatus.AWAITING_CONFIRMATION or db.get(JobRecord, booking_id) is None:
        raise ApiError(409, "NOT_AWAITING_CONFIRMATION", "Recorded work is required")
    booking.status = BookingStatus.COMPLETED
    log_event(db, booking, "WORK_CONFIRMED", actor)
    db.flush()


def assigned_jobs(db: Session, operator_id: str, day) -> list:
    """Build the day's field-work summaries from the shared booking records."""
    from datetime import datetime, time, timedelta

    from clock import IST
    from models import Booking, Invoice
    from schemas.billing import JobOut

    start = datetime.combine(day, time.min, tzinfo=IST)
    end = start + timedelta(days=1)
    rows = db.execute(
        select(Booking, Reservation, JobRecord, Invoice.excluded_minutes)
        .join(Reservation, Reservation.booking_id == Booking.id)
        .outerjoin(JobRecord, JobRecord.booking_id == Booking.id)
        .outerjoin(Invoice, Invoice.booking_id == Booking.id)
        .where(
            Reservation.operator_id == operator_id,
            Reservation.status == ReservationStatus.ACTIVE,
            Reservation.starts_at >= start,
            Reservation.starts_at < end,
            Booking.status.not_in([BookingStatus.CANCELLED, BookingStatus.RESCHEDULE_REQUIRED]),
        )
        .order_by(Reservation.starts_at, Booking.id)
    )
    jobs = []
    for booking, slot, record, excluded in rows:
        readings = {} if record is None else {
            "meter_start": record.meter_start,
            "meter_end": record.meter_end,
            "stuck_minutes": record.stuck_minutes,
            "worked_acres": record.area_acres,
            "finished_at": record.finished_at,
        }
        jobs.append(JobOut(
            job_id=booking.id, farmer_id=booking.farmer_id, village=booking.village,
            service=booking.service, booked_acres=booking.area_acres,
            status=booking.status, machine_id=slot.machine_id,
            attachment_id=slot.attachment_id, operator_id=slot.operator_id,
            starts_at=slot.starts_at, ends_at=slot.ends_at, scheduled_at=slot.created_at,
            excluded_minutes=excluded, **readings,
        ))
    return jobs
