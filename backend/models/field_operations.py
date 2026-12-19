"""Member 4 records for fuel and tool hire."""
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class FuelFill(Base):
    __tablename__ = "fuel_fills"
    __table_args__ = (
        CheckConstraint("litres > 0 AND cost_paise >= 0", "fuel_amounts"),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    client_event_id: Mapped[str] = mapped_column(unique=True)
    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), index=True)
    booking_id: Mapped[str | None] = mapped_column(ForeignKey("bookings.id"))
    litres: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    cost_paise: Mapped[int]
    filled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str] = mapped_column(default="")


class ToolItem(Base):
    __tablename__ = "tool_items"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str]
    condition: Mapped[str] = mapped_column(default="GOOD")
    daily_rate_paise: Mapped[int] = mapped_column(default=30000)
    deposit_paise: Mapped[int] = mapped_column(default=100000)


class ToolRental(Base):
    __tablename__ = "tool_rentals"
    __table_args__ = (
        CheckConstraint("due_at > checked_out_at", "rental_dates"),
        CheckConstraint("deposit_paise >= 0 AND daily_rate_paise >= 0", "rental_rates"),
        Index("uq_tool_open_rental", "tool_id", unique=True,
              postgresql_where=text("returned_at IS NULL"),
              sqlite_where=text("returned_at IS NULL")),
    )
    id: Mapped[str] = mapped_column(String, primary_key=True)
    tool_id: Mapped[str] = mapped_column(ForeignKey("tool_items.id"))
    farmer_id: Mapped[str] = mapped_column(ForeignKey("farmers.id"))
    checked_out_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    checkout_condition: Mapped[str]
    return_condition: Mapped[str | None]
    daily_rate_paise: Mapped[int]
    deposit_paise: Mapped[int]
    late_days: Mapped[int | None]
    damage_paise: Mapped[int | None]
    refund_paise: Mapped[int | None]
    balance_due_paise: Mapped[int | None]
