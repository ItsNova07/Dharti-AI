"""Field-job assignment summaries with registered field coordinates."""
from datetime import date

from fastapi import APIRouter
import clock
from auth import CurrentOperator
from database import Db
from models import Attachment, Booking, Farmer, Field, Machine
from schemas.billing import JobOut
from services.field_jobs import assigned_jobs

router = APIRouter(tags=["field jobs"])


class FieldJobOut(JobOut):
    field_id: str | None = None
    field_name: str | None = None
    field_lat: float | None = None
    field_lon: float | None = None
    farmer_name: str | None = None
    machine_name: str | None = None
    attachment_name: str | None = None
    report_submitted: bool = False


@router.get("/jobs/today")
def today_jobs(db: Db, operator: CurrentOperator, day: date | None = None) -> list[FieldJobOut]:
    jobs = assigned_jobs(db, operator.id, day or clock.now().astimezone(clock.IST).date())
    from models.field_report import FieldReport
    result = []
    for job in jobs:
        booking = db.get(Booking, job.job_id)
        field = db.get(Field, booking.field_id) if booking.field_id else None
        farmer = db.get(Farmer, booking.farmer_id)
        machine = db.get(Machine, job.machine_id)
        attachment = db.get(Attachment, job.attachment_id) if job.attachment_id else None
        result.append(FieldJobOut(**job.model_dump(), field_id=field.id if field else None,
            field_name=field.name if field else None, field_lat=field.lat if field else None,
            field_lon=field.lon if field else None, farmer_name=farmer.name if farmer else None,
            machine_name=machine.name if machine else None,
            attachment_name=attachment.name if attachment else None,
            report_submitted=db.get(FieldReport, job.job_id) is not None))
    return result


@router.post("/jobs/{job_id}/start")
def start_job(job_id: str, db: Db, operator: CurrentOperator):
    from sqlalchemy import select
    from errors import ApiError
    from models import Reservation
    from models.enums import BookingStatus, ReservationStatus
    from services.bookings import lock_booking, log_event
    booking = lock_booking(db, job_id)
    slot = db.scalar(select(Reservation).where(Reservation.booking_id == job_id,
        Reservation.operator_id == operator.id, Reservation.status == ReservationStatus.ACTIVE))
    if not slot:
        raise ApiError(404, "ASSIGNMENT_NOT_FOUND", "Assignment not found")
    if booking.status == BookingStatus.IN_PROGRESS:
        return {"booking_id": job_id, "status": booking.status}
    if booking.status != BookingStatus.SCHEDULED:
        raise ApiError(409, "INVALID_JOB_STATE", "Job cannot be started")
    booking.status = BookingStatus.IN_PROGRESS
    log_event(db, booking, "WORK_STARTED", operator)
    db.commit()
    return {"booking_id": job_id, "status": booking.status}
