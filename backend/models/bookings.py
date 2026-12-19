from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    column,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from database import Base
from models.enums import BookingStatus, ReservationStatus, Service, text_enum


class Booking(Base):
    """Details are nullable because an AI draft may not know them yet."""

    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("area_acres > 0", "area_positive"),
        Index("ix_bookings_status_created_at", "status", "created_at"),
    )

    id: Mapped[str] = mapped_column(
        primary_key=True, default=lambda: f"BK-{uuid4().hex[:12]}"
    )
    farmer_id: Mapped[str | None] = mapped_column(ForeignKey("farmers.id"), index=True)
    field_id: Mapped[str | None] = mapped_column(ForeignKey("fields.id"))
    village: Mapped[str | None]
    service: Mapped[Service | None] = mapped_column(text_enum(Service, "service"))
    area_acres: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    requested_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[BookingStatus] = mapped_column(
        text_enum(BookingStatus, "status"), default=BookingStatus.PENDING_VERIFICATION
    )
    missing_fields: Mapped[list[str]] = mapped_column(JSONB, default=list)
    created_by: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
    verified_by: Mapped[str | None]
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BookingEvent(Base):
    """Append-only history: who did what to a booking, when and why."""

    __tablename__ = "booking_events"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"), index=True)
    action: Mapped[str]
    actor: Mapped[str]
    reason: Mapped[str | None]
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


def _no_overlap(resource: str) -> ExcludeConstraint:
    return ExcludeConstraint(
        (column(resource), "="),
        (text("tstzrange(blocked_from, ends_at)"), "&&"),
        where=text("status = 'ACTIVE'"),
        using="gist",
        name=f"no_overlap_{resource}",
    )


class Reservation(Base):
    """Work runs starts_at..ends_at. Travel beforehand starts at blocked_from."""

    __tablename__ = "reservations"
    __table_args__ = (
        CheckConstraint(
            "blocked_from <= starts_at AND starts_at < ends_at", "time_order"
        ),
        _no_overlap("machine_id"),
        _no_overlap("attachment_id"),
        _no_overlap("operator_id"),
        Index(
            "uq_reservations_active_booking",
            "booking_id",
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
        ),
    )

    id: Mapped[str] = mapped_column(
        primary_key=True, default=lambda: f"RS-{uuid4().hex[:12]}"
    )
    booking_id: Mapped[str] = mapped_column(ForeignKey("bookings.id"))
    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"))
    attachment_id: Mapped[str | None] = mapped_column(ForeignKey("attachments.id"))
    operator_id: Mapped[str] = mapped_column(ForeignKey("operators.id"))
    blocked_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[ReservationStatus] = mapped_column(
        text_enum(ReservationStatus, "status"), default=ReservationStatus.ACTIVE
    )
    confirmed_by: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
