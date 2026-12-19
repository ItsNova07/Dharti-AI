"""Operator findings and office entry of actual billing measurements."""
from decimal import Decimal
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import select

from auth import CurrentOperator, OfficeUser
from database import Db
from errors import ApiError
from models import Reservation
from models.enums import BookingStatus, ReservationStatus
from models.field_report import FieldReport
from schemas.common import AwareDatetime, EventId, In
from services.bookings import lock_booking, log_event
from services.field_jobs import Readings, check_finish, confirm_work, record_work

router = APIRouter(tags=["field reports"])


class ReportIn(In):
    client_event_id: EventId
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    stuck_minutes: int = Field(ge=0)
    outcome: Literal["VERIFIED", "NEEDS_REVIEW"]
    notes: str = Field(default="", max_length=10000)
    photo: str = Field(default="", max_length=7_100_000)


class MeasurementsIn(In):
    meter_start: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    meter_end: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    area_acres: Decimal = Field(gt=0, max_digits=8, decimal_places=2)


def describe(report):
    return {key: getattr(report, key) for key in (
        "booking_id", "client_event_id", "operator_id", "starts_at", "ends_at",
        "stuck_minutes", "outcome", "notes", "photo"
    )}


@router.post("/jobs/{job_id}/report")
def submit_report(job_id: str, body: ReportIn, db: Db, operator: CurrentOperator):
    booking = lock_booking(db, job_id)
    slot = db.scalar(select(Reservation).where(
        Reservation.booking_id == job_id, Reservation.status == ReservationStatus.ACTIVE,
        Reservation.operator_id == operator.id))
    if not slot:
        raise ApiError(404, "ASSIGNMENT_NOT_FOUND", "Assignment not found")
    from models import Field
    field = db.get(Field, booking.field_id) if booking.field_id else None
    if field and field.farmer_id != booking.farmer_id:
        raise ApiError(409, "FIELD_MISMATCH", "The registered field belongs to another farmer. Refer to office.")
    existing = db.get(FieldReport, job_id)
    if existing:
        if all(getattr(existing, key) == value for key, value in body.model_dump().items()):
            return {"booking_id": job_id, "status": booking.status}
        raise ApiError(409, "REPORT_EXISTS", "A different report is already recorded")
    if db.scalar(select(FieldReport).where(FieldReport.client_event_id == body.client_event_id)):
        raise ApiError(409, "EVENT_REUSED", "This event belongs to another report")
    minutes = (body.ends_at - body.starts_at).total_seconds() / 60
    if not 0 < minutes <= 1440 or body.stuck_minutes > minutes:
        raise ApiError(422, "INVALID_TIMES", "Check the work period and stuck time")
    # Checked now, so an accepted report can always be completed by the office.
    check_finish(body.ends_at, slot)
    if body.outcome == "NEEDS_REVIEW" and not body.notes.strip():
        raise ApiError(422, "NOTES_REQUIRED", "Describe the issue for office review")
    if body.photo and not body.photo.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
        raise ApiError(422, "INVALID_PHOTO", "Use a JPEG, PNG or WebP photo")
    if booking.status not in (BookingStatus.SCHEDULED, BookingStatus.IN_PROGRESS):
        raise ApiError(409, "INVALID_JOB_STATE", "This job cannot accept a report")
    report = FieldReport(booking_id=job_id, operator_id=operator.id, **body.model_dump())
    db.add(report)
    booking.status = BookingStatus.IN_PROGRESS
    log_event(db, booking, "FIELD_REPORT_RECEIVED", operator)
    db.commit()
    return {"booking_id": job_id, "status": booking.status}


@router.get("/field-reports")
def list_reports(db: Db, _: OfficeUser):
    return [describe(row) for row in db.scalars(select(FieldReport))]


@router.post("/jobs/{job_id}/measurements")
def enter_measurements(job_id: str, body: MeasurementsIn, db: Db, user: OfficeUser):
    booking = lock_booking(db, job_id)
    report = db.get(FieldReport, job_id)
    if not report:
        raise ApiError(404, "REPORT_NOT_FOUND", "Operator report required")
    if report.outcome != "VERIFIED":
        raise ApiError(409, "REVIEW_REQUIRED", "Resolve the reported discrepancy first")
    record = record_work(db, job_id, Readings(
        client_event_id="office-" + report.client_event_id,
        meter_start=body.meter_start, meter_end=body.meter_end,
        area_acres=body.area_acres, stuck_minutes=report.stuck_minutes,
        finished_at=report.ends_at), user)
    db.commit()
    return {"booking_id": record.booking_id, "status": booking.status}


@router.post("/jobs/{job_id}/confirm-work")
def confirm(job_id: str, db: Db, user: OfficeUser):
    confirm_work(db, job_id, user)
    db.commit()
    return {"booking_id": job_id, "status": "COMPLETED"}


class ReviewIn(In):
    reason: str = Field(min_length=1, max_length=10000)


@router.post("/jobs/{job_id}/review-report")
def review_report(job_id: str, body: ReviewIn, db: Db, user: OfficeUser):
    booking = lock_booking(db, job_id)
    report = db.get(FieldReport, job_id)
    if not report or report.outcome != "NEEDS_REVIEW" or booking.status != BookingStatus.IN_PROGRESS:
        raise ApiError(409, "NOT_REVIEWABLE", "No report awaiting review")
    report.outcome = "VERIFIED"
    log_event(db, booking, "FIELD_REPORT_REVIEWED", user, body.reason)
    db.commit()
    return {"booking_id": job_id, "outcome": report.outcome}


class FarmerConfirmationIn(In):
    farmer_id: str
    job_id: str | None = None


@router.post("/farmer-confirmations")
def farmer_confirmation(body: FarmerConfirmationIn, db: Db, user: OfficeUser):
    from models import Booking
    query = select(Booking).where(Booking.farmer_id == body.farmer_id,
                                  Booking.status == BookingStatus.AWAITING_CONFIRMATION)
    if body.job_id:
        query = query.where(Booking.id == body.job_id)
    matches = list(db.scalars(query))
    if len(matches) != 1:
        raise ApiError(409, "OFFICE_REVIEW_REQUIRED", "No unique pending job. Refer to office staff.")
    booking = matches[0]
    confirm_work(db, booking.id, user)
    log_event(db, booking, "SIMULATED_FARMER_CONFIRMATION", user)
    db.commit()
    return {"booking_id": booking.id, "status": booking.status}
