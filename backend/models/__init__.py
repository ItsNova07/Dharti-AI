from models.billing import CallbackTask, Invoice, JobRecord, Payment, SimulatedSms
from models.bookings import Booking, BookingEvent, Reservation
from models.resources import (
    Attachment,
    Farmer,
    Field,
    Machine,
    MachineAttachment,
    MaintenanceWindow,
    Operator,
)

__all__ = [
    "Attachment",
    "Booking",
    "BookingEvent",
    "CallbackTask",
    "Farmer",
    "Field",
    "Invoice",
    "JobRecord",
    "Machine",
    "MachineAttachment",
    "MaintenanceWindow",
    "Operator",
    "Payment",
    "Reservation",
    "SimulatedSms",
]

# Register field-operation tables with the shared migration metadata.
from models.field_operations import FuelFill, ToolItem, ToolRental  # noqa: E402, F401
from models.field_report import FieldReport  # noqa: E402, F401
