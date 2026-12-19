from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from auth import OfficeUser, User
from config import Settings, get_settings
from database import Db
from errors import ApiError
from models import Booking, Farmer, Invoice, JobRecord, Payment, Reservation
from models.enums import BillingUnit, BookingStatus, ReservationStatus
from schemas.billing import (
    DueOut,
    InvoiceIn,
    InvoiceOut,
    JobOut,
    KhataEntry,
    KhataOut,
    PaymentIn,
    PaymentOut,
    PaymentResult,
    PriceOut,
)
from services.billing import (
    RATES,
    SERVICE_NAMES_HI,
    describe_invoice,
    dues_query,
    rupees,
    to_paise,
)
from services.bookings import lock_booking, log_event, queue_sms

router = APIRouter(tags=["billing"])


@router.get("/prices")
def price_list() -> list[PriceOut]:
    """The fixed price list. Open to everyone, without signing in."""
    return [
        PriceOut(
            service=service,
            name_hi=SERVICE_NAMES_HI[service],
            unit=unit,
            rate_paise=rate,
        )
        for service, (unit, rate) in RATES.items()
    ]


def _approved_exclusion(
    body: InvoiceIn, job: JobRecord, user: User, staff_limit: int
) -> int:
    """Return the minutes to exclude, or say which approval is missing."""
    excluded = body.approved_excluded_minutes
    if excluded is None:
        if job.stuck_minutes:
            raise ApiError(
                422,
                "EXCLUSION_DECISION_REQUIRED",
                f"Operator reported {job.stuck_minutes} stuck minutes. "
                "Say how many to exclude.",
                ["approved_excluded_minutes"],
            )
        excluded = 0
    if excluded > job.stuck_minutes:
        raise ApiError(
            422,
            "EXCLUSION_TOO_LARGE",
            f"Only {job.stuck_minutes} stuck minutes were recorded",
            ["approved_excluded_minutes"],
        )
    if body.discount_paise and not body.discount_reason:
        raise ApiError(
            422, "DISCOUNT_REASON_REQUIRED", "Give a reason", ["discount_reason"]
        )
    if body.discount_paise > staff_limit and user.role != "owner":
        raise ApiError(403, "OWNER_REQUIRED", "Only the owner can approve this discount")
    return excluded


@router.post("/jobs/{job_id}/invoice", status_code=201)
def issue_invoice(
    job_id: str,
    body: InvoiceIn,
    db: Db,
    user: OfficeUser,
    settings: Annotated[Settings, Depends(get_settings)],
    response: Response,
) -> InvoiceOut:
    """Issue the one invoice for a confirmed job. A job ID is its booking ID."""
    booking = lock_booking(db, job_id)
    existing = db.scalar(select(Invoice).where(Invoice.booking_id == booking.id))
    if existing:
        if (existing.discount_paise, existing.excluded_minutes) != (
            body.discount_paise,
            body.approved_excluded_minutes or 0,
        ):
            raise ApiError(
                409, "INVOICE_EXISTS", f"Already billed on invoice {existing.id}"
            )
        response.status_code = 200
        return describe_invoice(db, existing)
    if booking.status != BookingStatus.COMPLETED:
        raise ApiError(409, "NOT_CONFIRMED", f"Job is {booking.status}, not COMPLETED")
    job = db.get(JobRecord, booking.id)
    if job is None:
        raise ApiError(409, "NO_JOB_RECORD", "The operator's readings are missing")

    excluded = _approved_exclusion(
        body, job, user, settings.manager_discount_limit_paise
    )
    unit, rate = RATES[booking.service]
    if unit == BillingUnit.HOUR:
        minutes = (job.meter_end - job.meter_start) * 60 - excluded
        if minutes <= 0:
            raise ApiError(422, "NOTHING_TO_BILL", "Excluded time covers all the work")
        quantity, gross = minutes / 60, to_paise(minutes * rate / Decimal(60))
    else:
        # The booked area is only a request, so bill what the operator covered.
        if job.area_acres is None:
            raise ApiError(
                409, "AREA_NOT_RECORDED", "The operator has not recorded the area worked"
            )
        quantity, gross = job.area_acres, to_paise(job.area_acres * rate)
    if body.discount_paise > gross:
        raise ApiError(
            422, "DISCOUNT_TOO_LARGE", "Discount exceeds the bill", ["discount_paise"]
        )

    invoice = Invoice(
        booking_id=booking.id,
        farmer_id=booking.farmer_id,
        unit=unit,
        quantity=round(quantity, 4),
        rate_paise=rate,
        excluded_minutes=excluded,
        gross_paise=gross,
        discount_paise=body.discount_paise,
        discount_reason=body.discount_reason,
        total_paise=gross - body.discount_paise,
        issued_by=user.id,
    )
    db.add(invoice)
    db.flush()
    log_event(
        db,
        booking,
        "INVOICED",
        user,
        body.discount_reason,
        {
            "invoice_id": invoice.id,
            "discount_paise": body.discount_paise,
            "excluded_minutes": excluded,
            "approver_role": user.role,
        },
    )
    message = f"कृषोरा: बुकिंग {booking.id} का बिल {rupees(invoice.total_paise)} है।"
    if invoice.discount_paise:
        message += f" आपकी बचत: {rupees(invoice.discount_paise)}।"
    queue_sms(db, booking, message)
    db.commit()
    return describe_invoice(db, invoice)


@router.get("/jobs")
def list_jobs(db: Db, _: OfficeUser) -> list[JobOut]:
    """Every booking with a confirmed slot, latest slot first."""
    rows = db.execute(
        select(Booking, Reservation, JobRecord, Invoice.excluded_minutes)
        .join(Reservation, Reservation.booking_id == Booking.id)
        .outerjoin(JobRecord, JobRecord.booking_id == Booking.id)
        .outerjoin(Invoice, Invoice.booking_id == Booking.id)
        .where(
            Reservation.status == ReservationStatus.ACTIVE,
            Booking.status != BookingStatus.RESCHEDULE_REQUIRED,
        )
        .order_by(Reservation.starts_at.desc(), Booking.id)
    )
    jobs = []
    for booking, slot, record, excluded in rows:
        readings = {}
        if record:
            readings = {
                "meter_start": record.meter_start,
                "meter_end": record.meter_end,
                "stuck_minutes": record.stuck_minutes,
                "worked_acres": record.area_acres,
                "finished_at": record.finished_at,
            }
        jobs.append(
            JobOut(
                job_id=booking.id,
                farmer_id=booking.farmer_id,
                village=booking.village,
                service=booking.service,
                booked_acres=booking.area_acres,
                status=booking.status,
                machine_id=slot.machine_id,
                attachment_id=slot.attachment_id,
                operator_id=slot.operator_id,
                starts_at=slot.starts_at,
                ends_at=slot.ends_at,
                scheduled_at=slot.created_at,
                excluded_minutes=excluded,
                **readings,
            )
        )
    return jobs


@router.get("/invoices")
def list_invoices(db: Db, _: OfficeUser) -> list[InvoiceOut]:
    """Newest first."""
    rows = db.scalars(select(Invoice).order_by(Invoice.issued_at.desc(), Invoice.id))
    return [describe_invoice(db, invoice) for invoice in rows.all()]


@router.get("/invoices/{invoice_id}")
def get_invoice(invoice_id: str, db: Db, _: OfficeUser) -> InvoiceOut:
    invoice = db.get(Invoice, invoice_id)
    if invoice is None:
        raise ApiError(404, "INVOICE_NOT_FOUND", f"No invoice {invoice_id}")
    return describe_invoice(db, invoice)


def _event_reused() -> ApiError:
    return ApiError(
        409, "EVENT_REUSED", "This event ID was used for another payment"
    )


@router.post("/payments", status_code=201)
def record_payment(
    body: PaymentIn, db: Db, user: OfficeUser, response: Response
) -> PaymentResult:
    """Record money already received. Retrying the same event never adds it twice."""
    # Locking the invoice makes simultaneous payments take turns, so none overpays.
    invoice = db.get(Invoice, body.invoice_id, with_for_update=True)
    if invoice is None:
        raise ApiError(422, "UNKNOWN_INVOICE", "No such invoice", ["invoice_id"])
    earlier = db.scalar(
        select(Payment).where(Payment.client_event_id == body.client_event_id)
    )
    if earlier:
        if (earlier.invoice_id, earlier.amount_paise, earlier.method) != (
            body.invoice_id,
            body.amount_paise,
            body.method,
        ):
            raise _event_reused()
        response.status_code = 200
        return PaymentResult(
            payment=PaymentOut.model_validate(earlier),
            invoice=describe_invoice(db, invoice),
        )
    owed = describe_invoice(db, invoice).outstanding_paise
    if body.amount_paise > owed:
        raise ApiError(
            409, "OVERPAYMENT", f"Only {owed} paise is outstanding", ["amount_paise"]
        )
    payment = Payment(**body.model_dump(), received_by=user.id)
    db.add(payment)
    try:
        db.commit()
    except IntegrityError as exc:
        # Another invoice used this event ID at the same moment.
        db.rollback()
        raise _event_reused() from exc
    return PaymentResult(
        payment=PaymentOut.model_validate(payment),
        invoice=describe_invoice(db, invoice),
    )


@router.get("/khata")
def list_dues(db: Db, _: OfficeUser, village: str | None = None) -> list[DueOut]:
    """Farmers who still owe money, largest balance first."""
    query = dues_query()
    if village:
        query = query.where(Farmer.village == village)
    return [
        DueOut(
            farmer_id=farmer.id,
            name=farmer.name,
            phone=farmer.phone,
            village=farmer.village,
            outstanding_paise=owed,
        )
        for farmer, owed in db.execute(query)
    ]


@router.get("/khata/{farmer_id}")
def farmer_khata(farmer_id: str, db: Db, _: OfficeUser) -> KhataOut:
    farmer = db.get(Farmer, farmer_id)
    if farmer is None:
        raise ApiError(404, "FARMER_NOT_FOUND", f"No farmer {farmer_id}")
    invoices = db.scalars(select(Invoice).where(Invoice.farmer_id == farmer_id))
    payments = db.scalars(
        select(Payment).join(Invoice).where(Invoice.farmer_id == farmer_id)
    )
    lines = [(i.issued_at, "INVOICE", i.id, i.total_paise) for i in invoices]
    lines += [(p.received_at, "PAYMENT", p.id, -p.amount_paise) for p in payments]
    balance, entries = 0, []
    for at, kind, reference, amount in sorted(lines):
        balance += amount
        entries.append(
            KhataEntry(
                at=at,
                kind=kind,
                reference_id=reference,
                amount_paise=amount,
                balance_paise=balance,
            )
        )
    return KhataOut(
        farmer_id=farmer.id,
        name=farmer.name,
        village=farmer.village,
        balance_paise=balance,
        entries=entries,
    )
