"""Feed member3.py's planner from the database and add what it does not cover.

Its model is one machine with one continuous free window. Before calling it, we
pair each machine with an attachment and an operator for the rest of the day, so
no rotavator or driver can be promised twice. Nothing here writes to the database.

A machine gets one service per call. After staff confirm those slots,
generating again can pair it with a different attachment.
"""

import math
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

import clock
import member3
from clock import IST, day_bounds
from models import (
    Attachment,
    Booking,
    Field,
    Machine,
    MachineAttachment,
    MaintenanceWindow,
    Operator,
    Reservation,
)
from models.enums import (
    MINUTES_PER_ACRE,
    SERVICE_NEEDS,
    BookingStatus,
    ReservationStatus,
    ResourceStatus,
    Service,
)

# Limits set by member3.Plan.
MAX_JOBS = 30
MAX_MACHINES = 10
USABLE = (ResourceStatus.AVAILABLE, ResourceStatus.IN_USE)


@dataclass(frozen=True)
class Unit:
    service: Service
    machine: Machine
    attachment: Attachment | None
    operator: Operator
    lat: float
    lon: float
    available: int
    until: int


class DayState:
    """Everything that can work on one day, and when it becomes free."""

    def __init__(self, db: Session, day: date, replanning: list[str]):
        self.start, self.end = day_bounds(day)
        self.machines = db.scalars(
            select(Machine).where(Machine.status.in_(USABLE)).order_by(Machine.id)
        ).all()
        self.attachments = db.scalars(
            select(Attachment)
            .where(Attachment.status.in_(USABLE))
            .order_by(Attachment.id)
        ).all()
        self.operators = db.scalars(
            select(Operator).where(Operator.active).order_by(Operator.id)
        ).all()
        self.fits = {
            (m, a)
            for m, a in db.execute(
                select(MachineAttachment.machine_id, MachineAttachment.attachment_id)
            )
        }
        self.maintenance = db.scalars(
            select(MaintenanceWindow)
            .where(
                MaintenanceWindow.starts_at < self.end,
                MaintenanceWindow.ends_at > self.start,
            )
            .order_by(MaintenanceWindow.starts_at)
        ).all()
        self.free_at: dict[str, int] = {}
        self.location: dict[str, tuple[float, float]] = {}
        taken = db.execute(
            select(Reservation, Field)
            .join(Booking, Booking.id == Reservation.booking_id)
            .join(Field, Field.id == Booking.field_id)
            .where(
                Reservation.status == ReservationStatus.ACTIVE,
                Reservation.booking_id.not_in(replanning),
                Reservation.blocked_from < self.end,
                Reservation.ends_at > self.start,
            )
            .order_by(Reservation.ends_at)
        )
        # Gaps before an existing job are left unused: the planner takes one window.
        for reservation, field in taken:
            finish = self.minute(reservation.ends_at)
            for resource in (
                reservation.machine_id,
                reservation.attachment_id,
                reservation.operator_id,
            ):
                if resource:
                    self.free_at[resource] = finish
            if field.lat is not None and field.lon is not None:
                self.location[reservation.machine_id] = (field.lat, field.lon)

    def minute(self, moment: datetime) -> int:
        """Minutes from midnight IST, rounded up and kept within the day."""
        minutes = math.ceil((moment - self.start).total_seconds() / 60)
        return min(max(minutes, 0), 1440)

    def window(
        self, machine: Machine, attachment: Attachment | None, operator: Operator
    ) -> tuple[int, int]:
        shift_start, shift_end = (
            t.hour * 60 + t.minute for t in (operator.shift_start, operator.shift_end)
        )
        available = max(
            shift_start,
            self.minute(clock.now()),
            self.free_at.get(machine.id, 0),
            self.free_at.get(operator.id, 0),
            self.free_at.get(attachment.id, 0) if attachment else 0,
        )
        until = shift_end
        for service in self.maintenance:
            if service.machine_id != machine.id:
                continue
            begins, ends = self.minute(service.starts_at), self.minute(service.ends_at)
            if begins > available:
                until = min(until, begins)
                break
            available = max(available, ends)
        return available, until

    def pair_units(self, demand: Counter[Service]) -> list[Unit]:
        """Give each service one unit in queue order, then share out what is left."""
        units: list[Unit] = []
        used: set[str] = set()
        made: Counter[Service] = Counter()
        progress = True
        while progress:
            progress = False
            for service, wanted in demand.items():
                if made[service] >= wanted or len(units) >= MAX_MACHINES:
                    continue
                options = self._options(service, used)
                if not options:
                    continue
                # Earliest start, then longest window, then a stable ID order.
                unit = min(
                    options,
                    key=lambda u: (u.available, -u.until, u.machine.id, u.operator.id),
                )
                units.append(unit)
                used |= {unit.machine.id, unit.operator.id}
                if unit.attachment:
                    used.add(unit.attachment.id)
                made[service] += 1
                progress = True
        return units

    def _options(self, service: Service, used: set[str]) -> list[Unit]:
        machine_type, attachment_type = SERVICE_NEEDS[service]
        options = []
        for machine in self.machines:
            if machine.type != machine_type or machine.id in used:
                continue
            attachments: list[Attachment | None] = [None]
            if attachment_type:
                attachments = [
                    a
                    for a in self.attachments
                    if a.type == attachment_type
                    and a.id not in used
                    and (machine.id, a.id) in self.fits
                ]
            lat, lon = self.location.get(machine.id, (machine.lat, machine.lon))
            for attachment in attachments:
                for operator in self.operators:
                    if operator.id in used:
                        continue
                    available, until = self.window(machine, attachment, operator)
                    if available < until:
                        options.append(
                            Unit(
                                service,
                                machine,
                                attachment,
                                operator,
                                lat,
                                lon,
                                available,
                                until,
                            )
                        )
        return options


def build_schedule(
    db: Session,
    day: date,
    mode: Literal["live", "demo"],
    statuses: tuple[BookingStatus, ...],
) -> dict:
    day_start, day_end = day_bounds(day)
    queue = db.execute(
        select(Booking, Field)
        .join(Field, Field.id == Booking.field_id)
        .where(Booking.status.in_(statuses), Booking.requested_start < day_end)
        .order_by(Booking.created_at, Booking.id)
    ).all()

    state = DayState(db, day, [booking.id for booking, _ in queue])
    position = {booking.id: i for i, (booking, _) in enumerate(queue, 1)}
    deferred: dict[str, str] = {}
    ready: list[tuple[Booking, Field, int]] = []
    for booking, field in queue:
        minutes = math.ceil(booking.area_acres * MINUTES_PER_ACRE[booking.service])
        if field.lat is None or field.lon is None:
            deferred[booking.id] = "field has no map location"
        elif minutes > 1440:
            deferred[booking.id] = "too large for one day, split the booking"
        elif len(ready) == MAX_JOBS:
            deferred[booking.id] = "day's planning list is full"
        else:
            ready.append((booking, field, minutes))

    units = {
        u.machine.id: u
        for u in state.pair_units(Counter(booking.service for booking, _, _ in ready))
    }
    today = clock.now().astimezone(IST).date()
    plan = member3.Plan(
        day=day,
        mode=mode,
        machines=[
            member3.Machine(
                id=u.machine.id,
                equipment=u.service,
                lat=u.lat,
                lon=u.lon,
                available=u.available,
                until=u.until,
            )
            for u in units.values()
        ],
        jobs=[
            member3.Job(
                id=booking.id,
                equipment=booking.service,
                lat=field.lat,
                lon=field.lon,
                minutes=minutes,
                # Queue rank separates requests that arrived on the same day.
                waited_days=min(
                    3650,
                    max(0, (today - booking.created_at.astimezone(IST).date()).days)
                    + len(ready)
                    - rank,
                ),
                earliest=state.minute(booking.requested_start),
            )
            for rank, (booking, field, minutes) in enumerate(ready, 1)
        ],
    )
    result = member3.schedule(plan)

    proposals = []
    for row in result["scheduled"]:
        unit = units[row["machine"]]
        place = position[row["job"]]
        proposals.append(
            {
                "booking_id": row["job"],
                "machine_id": unit.machine.id,
                "attachment_id": unit.attachment.id if unit.attachment else None,
                "operator_id": unit.operator.id,
                "starts_at": day_start + timedelta(minutes=row["start"]),
                "ends_at": day_start + timedelta(minutes=row["finish"]),
                "travel_minutes": row["travel_minutes"],
                "queue_position": place,
                "reason": (
                    f"Number {place} in the queue. {unit.machine.name} is free and "
                    f"{row['travel_minutes']} minutes away."
                    + (
                        " The weather could not be checked."
                        if row["job"] in result["weather_unchecked"]
                        else ""
                    )
                ),
            }
        )
    # Queue order, so staff confirming from the top never skips anyone.
    proposals.sort(key=lambda p: p["queue_position"])
    deferred |= result["deferred"]
    return {
        "day": day,
        "mode": mode,
        "solver": result["solver"],
        "proposals": proposals,
        "deferred": sorted(
            (
                {"booking_id": b, "queue_position": position[b], "reason": why}
                for b, why in deferred.items()
            ),
            key=lambda d: d["queue_position"],
        ),
    }
