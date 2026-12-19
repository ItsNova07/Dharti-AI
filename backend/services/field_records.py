"""Persistent fuel, breakdown, service-window and tool-hire operations.

The caller owns the transaction. No changes are committed by these helpers.
"""
from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

import clock
from clock import IST, day_bounds
from errors import ApiError
from models import Booking, Machine, MaintenanceWindow, Reservation
from models.enums import BookingStatus, ReservationStatus, ResourceStatus
from models.field_operations import FuelFill, ToolItem, ToolRental
from services.bookings import lock_booking, log_event
from services.field_operations import FieldOperationError, settle_tool_return


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:12]}"


def require_machine(db: Session, machine_id: str) -> Machine:
    machine = db.get(Machine, machine_id, with_for_update=True)
    if machine is None:
        raise ApiError(404, "MACHINE_NOT_FOUND", "Machine not found")
    return machine


def require_fuel_assignment(db: Session, operator_id: str, machine_id: str,
                            booking_id: str | None = None) -> None:
    """The operator must have been given this machine, for this job if one is named.

    Old slots count, because fuel may be entered after a job has been moved.
    """
    query = select(Reservation.id).where(
        Reservation.operator_id == operator_id, Reservation.machine_id == machine_id)
    if booking_id:
        query = query.where(Reservation.booking_id == booking_id)
    if db.scalar(query.limit(1)) is None:
        raise ApiError(403, "NOT_YOUR_MACHINE", "You can only add fuel for your own machine and jobs")


def require_breakdown_assignment(db: Session, operator_id: str, machine_id: str) -> None:
    """The operator must hold the machine for unfinished work, or for a job since today began."""
    today, _ = day_bounds(clock.now().astimezone(IST).date())
    unfinished = (BookingStatus.SCHEDULED, BookingStatus.IN_PROGRESS,
                  BookingStatus.RESCHEDULE_REQUIRED)
    held = db.scalar(select(Reservation.id)
        .join(Booking, Booking.id == Reservation.booking_id)
        .where(Reservation.operator_id == operator_id, Reservation.machine_id == machine_id,
               Reservation.status == ReservationStatus.ACTIVE,
               or_(Booking.status.in_(unfinished), Reservation.ends_at >= today))
        .limit(1))
    if held is None:
        raise ApiError(403, "NOT_YOUR_MACHINE",
                       "You can only report a machine assigned to you. Tell the office instead")


def record_fuel(db: Session, *, event_id: str, machine_id: str, litres: Decimal,
                cost_paise: int, filled_at: datetime, booking_id: str | None = None,
                notes: str = "") -> FuelFill:
    if (not litres.is_finite() or litres <= 0 or litres >= Decimal("100000000")
            or litres != litres.quantize(Decimal(".01")) or cost_paise < 0
            or filled_at.utcoffset() is None or not 8 <= len(event_id) <= 100):
        raise ApiError(422, "INVALID_FUEL", "Check fuel quantity, cost, time and event ID")
    require_machine(db, machine_id)
    existing = db.scalar(select(FuelFill).where(FuelFill.client_event_id == event_id))
    if existing:
        if (existing.machine_id, existing.booking_id, existing.litres, existing.cost_paise,
            existing.filled_at, existing.notes) != (machine_id, booking_id, litres, cost_paise, filled_at, notes):
            raise ApiError(409, "EVENT_REUSED", "Fuel event already used for different data")
        return existing
    if booking_id and db.get(Booking, booking_id) is None:
        raise ApiError(404, "BOOKING_NOT_FOUND", "Booking not found")
    row = FuelFill(id=new_id("FUEL"), client_event_id=event_id, machine_id=machine_id,
                   booking_id=booking_id, litres=litres, cost_paise=cost_paise,
                   filled_at=filled_at, notes=notes)
    db.add(row)
    db.flush()
    return row


def report_breakdown(db: Session, machine_id: str, reason: str, actor) -> list[str]:
    if not reason.strip():
        raise ApiError(422, "REASON_REQUIRED", "Describe the breakdown")
    machine = require_machine(db, machine_id)
    machine.status = ResourceStatus.BREAKDOWN
    ids = db.scalars(select(Booking.id).join(Reservation, Reservation.booking_id == Booking.id)
        .where(Reservation.machine_id == machine_id, Reservation.status == ReservationStatus.ACTIVE,
               Booking.status == BookingStatus.SCHEDULED)).all()
    for booking_id in sorted(ids):
        booking = lock_booking(db, booking_id)
        if booking.status == BookingStatus.SCHEDULED:
            booking.status = BookingStatus.RESCHEDULE_REQUIRED
            log_event(db, booking, "BREAKDOWN_RESCHEDULE_REQUIRED", actor, reason,
                      {"machine_id": machine_id})
    db.flush()
    return sorted(ids)


def schedule_service(db: Session, machine_id: str, starts_at: datetime,
                     ends_at: datetime, reason: str) -> MaintenanceWindow:
    require_machine(db, machine_id)
    if starts_at.utcoffset() is None or ends_at.utcoffset() is None or ends_at <= starts_at or not reason.strip():
        raise ApiError(422, "INVALID_SERVICE_WINDOW", "Provide a valid service period and reason")
    overlap = db.scalar(select(MaintenanceWindow).where(
        MaintenanceWindow.machine_id == machine_id,
        MaintenanceWindow.starts_at < ends_at, MaintenanceWindow.ends_at > starts_at))
    if overlap:
        raise ApiError(409, "SERVICE_OVERLAP", "A service window already covers this period")
    reserved = db.scalar(select(Reservation).where(
        Reservation.machine_id == machine_id, Reservation.status == ReservationStatus.ACTIVE,
        Reservation.blocked_from < ends_at, Reservation.ends_at > starts_at))
    if reserved:
        raise ApiError(409, "RESERVATION_OVERLAP", "Reschedule the existing reservation first")
    window = MaintenanceWindow(id=new_id("MW"), machine_id=machine_id, starts_at=starts_at,
                               ends_at=ends_at, reason=reason)
    db.add(window)
    db.flush()
    return window


def checkout_tool(db: Session, tool_id: str, farmer_id: str, at: datetime,
                  due_at: datetime, condition: str) -> ToolRental:
    from models import Farmer
    tool = db.get(ToolItem, tool_id, with_for_update=True)
    if tool is None or db.get(Farmer, farmer_id) is None:
        raise ApiError(404, "TOOL_OR_FARMER_NOT_FOUND", "Tool or farmer not found")
    if at.utcoffset() is None or due_at.utcoffset() is None or due_at <= at or not condition.strip():
        raise ApiError(422, "INVALID_CHECKOUT", "Provide dates and condition")
    if db.scalar(select(ToolRental).where(ToolRental.tool_id == tool_id, ToolRental.returned_at.is_(None))):
        raise ApiError(409, "TOOL_RENTED", "Tool is already checked out")
    if tool.condition != "GOOD":
        raise ApiError(409, "TOOL_UNAVAILABLE", "Tool needs servicing")
    rental = ToolRental(id=new_id("TR"), tool_id=tool_id, farmer_id=farmer_id, checked_out_at=at,
                        due_at=due_at, checkout_condition=condition,
                        daily_rate_paise=tool.daily_rate_paise, deposit_paise=tool.deposit_paise)
    db.add(rental)
    db.flush()
    return rental


def return_tool(db: Session, rental_id: str, at: datetime, condition: str,
                damage_paise: int, rental_paid_paise: int = 0) -> ToolRental:
    rental = db.get(ToolRental, rental_id, with_for_update=True)
    if rental is None:
        raise ApiError(404, "RENTAL_NOT_FOUND", "Rental not found")
    if rental.returned_at:
        raise ApiError(409, "ALREADY_RETURNED", "Tool has already been returned")
    if at.utcoffset() is None or at < rental.checked_out_at or not condition.strip():
        raise ApiError(422, "INVALID_RETURN", "Check return time and condition")
    from math import ceil
    days = max(1, ceil((rental.due_at - rental.checked_out_at).total_seconds() / 86400))
    late = max(0, ceil((at - rental.due_at).total_seconds() / 86400))
    try:
        result = settle_tool_return(rented_days=days, late_days=late,
            daily_rate_paise=rental.daily_rate_paise, late_rate_paise=rental.daily_rate_paise,
            deposit_paise=rental.deposit_paise, damage_paise=damage_paise, rental_paid_paise=rental_paid_paise)
    except FieldOperationError as exc:
        raise ApiError(422, "INVALID_RETURN", str(exc)) from exc
    rental.returned_at, rental.return_condition = at, condition
    rental.late_days, rental.damage_paise = late, damage_paise
    rental.refund_paise, rental.balance_due_paise = result.deposit_refund_paise, result.balance_due_paise
    if condition != "GOOD":
        tool = db.get(ToolItem, rental.tool_id, with_for_update=True)
        tool.condition = condition
    db.flush()
    return rental
