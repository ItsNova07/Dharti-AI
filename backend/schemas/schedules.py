from datetime import date
from typing import Literal

from pydantic import Field

from models.enums import ReservationStatus
from schemas.common import AwareDatetime, In, IstTime, Out, Text


class GenerateSchedule(In):
    day: date
    # "live" sends field coordinates to Open-Meteo and OSRM. Default follows DEMO_MODE.
    mode: Literal["live", "demo"] | None = None


class ScheduleProposal(In):
    booking_id: Text
    machine_id: Text
    attachment_id: Text | None = None
    operator_id: Text
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    travel_minutes: int = Field(ge=0, le=1440)
    queue_position: int | None = None
    reason: str | None = None


class ConfirmSchedule(ScheduleProposal):
    """Send a proposal back as received."""

    # Required when an earlier request for the same machine type is still waiting.
    priority_reason: Text | None = None


class ProposalOut(Out):
    booking_id: str
    machine_id: str
    attachment_id: str | None
    operator_id: str
    starts_at: IstTime
    ends_at: IstTime
    travel_minutes: int
    queue_position: int
    reason: str


class DeferredOut(Out):
    booking_id: str
    queue_position: int
    reason: str


class ScheduleOut(Out):
    day: date
    mode: str
    solver: str | None
    proposals: list[ProposalOut]
    deferred: list[DeferredOut]


class ReservationOut(Out):
    id: str
    booking_id: str
    machine_id: str
    attachment_id: str | None
    operator_id: str
    blocked_from: IstTime
    starts_at: IstTime
    ends_at: IstTime
    status: ReservationStatus
    confirmed_by: str
