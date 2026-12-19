from datetime import datetime, time
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base
from models.enums import AttachmentType, MachineType, ResourceStatus, text_enum


class Farmer(Base):
    __tablename__ = "farmers"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    # Not unique: families share phones, so a number only helps find a farmer.
    phone: Mapped[str] = mapped_column(index=True)
    village: Mapped[str]
    fields: Mapped[list["Field"]] = relationship(order_by="Field.id")


class Field(Base):
    __tablename__ = "fields"
    __table_args__ = (CheckConstraint("area_acres > 0", "area_positive"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    farmer_id: Mapped[str] = mapped_column(ForeignKey("farmers.id"), index=True)
    name: Mapped[str]
    village: Mapped[str]
    area_acres: Mapped[Decimal] = mapped_column(Numeric(8, 2))
    # Optional at registration, but the planner needs them to route a machine.
    lat: Mapped[float | None]
    lon: Mapped[float | None]


class Machine(Base):
    __tablename__ = "machines"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    type: Mapped[MachineType] = mapped_column(text_enum(MachineType, "type"))
    # Where the machine is parked overnight.
    home_village: Mapped[str]
    lat: Mapped[float]
    lon: Mapped[float]
    status: Mapped[ResourceStatus] = mapped_column(
        text_enum(ResourceStatus, "status"), default=ResourceStatus.AVAILABLE
    )


class Attachment(Base):
    __tablename__ = "attachments"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    type: Mapped[AttachmentType] = mapped_column(text_enum(AttachmentType, "type"))
    status: Mapped[ResourceStatus] = mapped_column(
        text_enum(ResourceStatus, "status"), default=ResourceStatus.AVAILABLE
    )


class MachineAttachment(Base):
    """A row means this attachment fits this machine."""

    __tablename__ = "machine_attachments"

    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    attachment_id: Mapped[str] = mapped_column(
        ForeignKey("attachments.id"), primary_key=True
    )


class Operator(Base):
    """Shift times are Asia/Kolkata and fall within one day."""

    __tablename__ = "operators"
    __table_args__ = (CheckConstraint("shift_end > shift_start", "shift_order"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    phone: Mapped[str]
    shift_start: Mapped[time]
    shift_end: Mapped[time]
    active: Mapped[bool] = mapped_column(default=True)
    hourly_wage_paise: Mapped[int | None]
    # The Supabase user who signs in as this operator.
    user_id: Mapped[str | None] = mapped_column(unique=True)


class MaintenanceWindow(Base):
    __tablename__ = "maintenance_windows"
    __table_args__ = (CheckConstraint("ends_at > starts_at", "time_order"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str]
