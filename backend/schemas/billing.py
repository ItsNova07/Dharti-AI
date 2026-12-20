from datetime import date
from typing import Literal

from pydantic import Field

from models.enums import BillingUnit, BookingStatus, PaymentMethod, Service
from schemas.common import EventId, In, IstTime, Number, Out, Text

PaymentStatus = Literal["UNPAID", "PARTIAL", "PAID"]


class PriceOut(Out):
    service: Service
    name_hi: str
    unit: BillingUnit
    rate_paise: int


class InvoiceIn(In):
    # Required when the operator recorded stuck time. Send 0 to bill all of it.
    approved_excluded_minutes: int | None = Field(default=None, ge=0)
    discount_paise: int = Field(default=0, ge=0)
    discount_reason: Text | None = None


class PaymentIn(In):
    invoice_id: Text
    amount_paise: int = Field(gt=0, le=2_000_000_000)
    method: PaymentMethod
    client_event_id: EventId


class PaymentOut(Out):
    id: str
    invoice_id: str
    amount_paise: int
    method: PaymentMethod
    received_by: str
    received_at: IstTime


class InvoiceOut(Out):
    id: str
    booking_id: str
    farmer_id: str
    unit: BillingUnit
    quantity: Number
    rate_paise: int
    excluded_minutes: int
    gross_paise: int
    discount_paise: int
    discount_reason: str | None
    # "You saved ₹400.00", or null without a discount.
    savings_message: str | None
    total_paise: int
    paid_paise: int
    outstanding_paise: int
    payment_status: PaymentStatus
    issued_by: str
    issued_at: IstTime
    payments: list[PaymentOut]


class JobOut(Out):
    """A scheduled booking, with the operator's readings once they arrive."""

    job_id: str
    farmer_id: str
    village: str
    service: Service
    booked_acres: Number
    status: BookingStatus
    machine_id: str
    attachment_id: str | None
    operator_id: str
    starts_at: IstTime
    ends_at: IstTime
    scheduled_at: IstTime
    meter_start: Number | None = None
    meter_end: Number | None = None
    stuck_minutes: int = 0
    # Null until the job is billed.
    excluded_minutes: int | None = None
    worked_acres: Number | None = None
    finished_at: IstTime | None = None


class PaymentResult(Out):
    payment: PaymentOut
    invoice: InvoiceOut


class KhataEntry(Out):
    at: IstTime
    kind: Literal["INVOICE", "PAYMENT"]
    reference_id: str
    # Positive adds to what the farmer owes. Negative is money received.
    amount_paise: int
    balance_paise: int


class KhataOut(Out):
    farmer_id: str
    name: str
    village: str
    balance_paise: int
    entries: list[KhataEntry]


class DueOut(Out):
    farmer_id: str
    name: str
    phone: str
    village: str
    outstanding_paise: int


class PayrollRow(Out):
    operator_id: str
    name: str
    jobs: int
    minutes: int
    hourly_wage_paise: int | None
    # Null until the operator has a wage, so nobody is silently paid zero.
    amount_paise: int | None


class PayrollOut(Out):
    first_day: date
    last_day: date
    rows: list[PayrollRow]


class VillageDue(Out):
    village: str
    outstanding_paise: int


class DashboardOut(Out):
    scheduled_today: int
    period: str
    first_day: date
    last_day: date
    bookings_received: int
    jobs_completed: int
    acres_completed: Number
    machine_minutes: int
    billed_paise: int
    discount_paise: int
    collected_paise: int
    # The rest is as of now, not limited to the period.
    outstanding_paise: int
    village_dues: list[VillageDue]
    bookings_by_status: dict[str, int]
