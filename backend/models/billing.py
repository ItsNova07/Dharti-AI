from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from database import Base
from models.enums import BillingUnit, CallbackStatus, PaymentMethod, text_enum


def _id(prefix: str):
    return lambda: f"{prefix}-{uuid4().hex[:12]}"


class CallbackTask(Base):
    """A missed call asking staff to ring back. It never touches a job."""

    __tablename__ = "callback_tasks"

    id: Mapped[str] = mapped_column(primary_key=True, default=_id("CB"))
    client_event_id: Mapped[str] = mapped_column(unique=True)
    phone: Mapped[str]
    status: Mapped[CallbackStatus] = mapped_column(
        text_enum(CallbackStatus, "status"), default=CallbackStatus.OPEN
    )
    closed_by: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class JobRecord(Base):
    """What the operator recorded. Written by Member 4, read by billing.

    A job is a booking in the field, so both share one ID.
    """

    __tablename__ = "job_records"
    __table_args__ = (
        CheckConstraint("meter_end > meter_start", "meter_order"),
        CheckConstraint("stuck_minutes >= 0", "stuck_not_negative"),
        CheckConstraint("area_acres > 0", "area_positive"),
    )

    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), primary_key=True)
    client_event_id: Mapped[str] = mapped_column(unique=True)
    operator_id: Mapped[str] = mapped_column(ForeignKey("operators.id"), index=True)
    meter_start: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    meter_end: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    stuck_minutes: Mapped[int] = mapped_column(default=0)
    # The area actually worked. Work charged by the acre cannot be billed without it.
    area_acres: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    finished_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Invoice(Base):
    __tablename__ = "invoices"
    __table_args__ = (
        CheckConstraint(
            "discount_paise >= 0 AND total_paise >= 0 "
            "AND total_paise = gross_paise - discount_paise",
            "amounts",
        ),
    )

    id: Mapped[str] = mapped_column(primary_key=True, default=_id("INV"))
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), unique=True)
    farmer_id: Mapped[str] = mapped_column(ForeignKey("farmers.id"), index=True)
    unit: Mapped[BillingUnit] = mapped_column(text_enum(BillingUnit, "unit"))
    quantity: Mapped[Decimal] = mapped_column(Numeric(10, 4))
    rate_paise: Mapped[int]
    excluded_minutes: Mapped[int]
    gross_paise: Mapped[int]
    discount_paise: Mapped[int]
    discount_reason: Mapped[str | None]
    total_paise: Mapped[int]
    # Also the approver of the discount and of any excluded time.
    issued_by: Mapped[str]
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (CheckConstraint("amount_paise > 0", "amount_positive"),)

    id: Mapped[str] = mapped_column(primary_key=True, default=_id("PAY"))
    client_event_id: Mapped[str] = mapped_column(unique=True)
    invoice_id: Mapped[str] = mapped_column(ForeignKey("invoices.id"), index=True)
    amount_paise: Mapped[int]
    method: Mapped[PaymentMethod] = mapped_column(text_enum(PaymentMethod, "method"))
    received_by: Mapped[str]
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class SimulatedSms(Base):
    """Messages for the farmer phone simulator. Nothing is really sent."""

    __tablename__ = "simulated_sms"

    id: Mapped[str] = mapped_column(primary_key=True, default=_id("SMS"))
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    phone: Mapped[str] = mapped_column(index=True)
    body: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
