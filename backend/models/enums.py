from enum import StrEnum

from sqlalchemy import Enum


class Service(StrEnum):
    TRACTOR_ROTAVATOR = "TRACTOR_ROTAVATOR"
    SEED_DRILL = "SEED_DRILL"
    HARVESTER = "HARVESTER"


class BookingStatus(StrEnum):
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    QUEUED = "QUEUED"
    SCHEDULED = "SCHEDULED"
    IN_PROGRESS = "IN_PROGRESS"
    AWAITING_CONFIRMATION = "AWAITING_CONFIRMATION"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    RESCHEDULE_REQUIRED = "RESCHEDULE_REQUIRED"


class MachineType(StrEnum):
    TRACTOR = "TRACTOR"
    HARVESTER = "HARVESTER"


class AttachmentType(StrEnum):
    ROTAVATOR = "ROTAVATOR"
    SEED_DRILL = "SEED_DRILL"


class ResourceStatus(StrEnum):
    AVAILABLE = "AVAILABLE"
    IN_USE = "IN_USE"
    MAINTENANCE = "MAINTENANCE"
    BREAKDOWN = "BREAKDOWN"


class CallbackStatus(StrEnum):
    OPEN = "OPEN"
    DONE = "DONE"


class BillingUnit(StrEnum):
    HOUR = "HOUR"
    ACRE = "ACRE"


class PaymentMethod(StrEnum):
    CASH = "CASH"
    UPI = "UPI"
    BANK = "BANK"


class ReservationStatus(StrEnum):
    ACTIVE = "ACTIVE"
    CANCELLED = "CANCELLED"


# What each service needs. The scheduler and the confirm endpoint share this.
SERVICE_NEEDS: dict[Service, tuple[MachineType, AttachmentType | None]] = {
    Service.TRACTOR_ROTAVATOR: (MachineType.TRACTOR, AttachmentType.ROTAVATOR),
    Service.SEED_DRILL: (MachineType.TRACTOR, AttachmentType.SEED_DRILL),
    Service.HARVESTER: (MachineType.HARVESTER, None),
}


# ASSUMPTION: the brief gives no work rates. The team must confirm these.
MINUTES_PER_ACRE: dict[Service, int] = {
    Service.TRACTOR_ROTAVATOR: 45,
    Service.SEED_DRILL: 40,
    Service.HARVESTER: 30,
}


def text_enum(enum: type[StrEnum], name: str) -> Enum:
    """Text plus a CHECK, which is easier to extend than a PostgreSQL enum."""
    return Enum(enum, name=name, native_enum=False, create_constraint=True, length=40)
