from typing import Any, Literal

from pydantic import Field

from models.enums import BookingStatus, CallbackStatus, Service
from schemas.common import (
    Acres,
    AwareDatetime,
    EventId,
    In,
    IstTime,
    Number,
    Out,
    Phone,
    Text,
)

DETAIL_FIELDS = (
    "farmer_id",
    "field_id",
    "village",
    "service",
    "area_acres",
    "requested_start",
)
DetailName = Literal[
    "farmer_id", "field_id", "village", "service", "area_acres", "requested_start"
]


class BookingDetails(In):
    farmer_id: Text | None = None
    field_id: Text | None = None
    village: Text | None = None
    service: Service | None = None
    area_acres: Acres | None = None
    requested_start: AwareDatetime | None = None


class BookingDraft(BookingDetails):
    """The shape shared by the AI, the admin form and POST /bookings.

    `missing_fields` lists details that are absent or too ambiguous to trust.
    """

    status: Literal["PENDING_VERIFICATION"] = "PENDING_VERIFICATION"
    missing_fields: list[DetailName] = Field(default_factory=list)


class CreateBooking(BookingDraft):
    source: Literal["WALK_IN", "MISSED_CALL", "VOICE_NOTE"] = "WALK_IN"


class VerifyBooking(BookingDetails):
    """Send only corrected or confirmed fields. Sending one clears its flag."""


class EditBooking(BookingDetails):
    """Send only changed fields. Null clears a detail, so it counts as missing."""


class CancelBooking(In):
    reason: Text


class BookingOut(Out):
    source: str = "WALK_IN"
    id: str
    farmer_id: str | None
    field_id: str | None
    village: str | None
    service: Service | None
    area_acres: Number | None
    requested_start: IstTime | None
    status: BookingStatus
    missing_fields: list[str]
    created_by: str
    created_at: IstTime
    verified_by: str | None
    verified_at: IstTime | None


class BookingEventOut(Out):
    action: str
    actor: str
    reason: str | None
    details: dict[str, Any]
    created_at: IstTime


class VoiceDraftOut(Out):
    draft: BookingDraft
    transcript: str
    # What the AI heard, so staff can compare it with the matched IDs.
    heard: dict[str, Any]


class TextBooking(In):
    text: str = Field(min_length=1, max_length=4000)


class CallbackIn(In):
    phone: Phone
    client_event_id: EventId


class CallbackOut(Out):
    id: str
    phone: str
    status: CallbackStatus
    closed_by: str | None
    created_at: IstTime
    # Every farmer on this number. Families share phones, so staff choose.
    farmer_ids: list[str] = Field(default_factory=list)
