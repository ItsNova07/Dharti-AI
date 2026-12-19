"""Turn member3.py's free-text draft into the shared BookingDraft.

Anything uncertain is listed in `missing_fields`, so staff must confirm it.
"""

from datetime import date, datetime, time
from decimal import Decimal

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

import clock
from clock import IST
from models import Farmer, Field
from models.enums import Service
from schemas.bookings import DETAIL_FIELDS, BookingDraft, VoiceDraftOut
from schemas.common import normalise_phone

# "Tractor" alone is deliberately absent: it could be rotavator or seed drill work.
SERVICE_WORDS: dict[Service, tuple[str, ...]] = {
    Service.TRACTOR_ROTAVATOR: ("rotavator", "rotovator", "रोटावेटर", "रोटोवेटर"),
    Service.SEED_DRILL: ("seed drill", "seeddrill", "सीड ड्रिल", "सीडड्रिल"),
    Service.HARVESTER: ("harvester", "combine", "हार्वेस्टर", "कंबाइन"),
}
# Used when the farmer gives a day but no clear time. Staff confirm this suggestion.
SUGGESTED_TIME = time(9)


def _service(equipment: str | None) -> Service | None:
    text = (equipment or "").casefold()
    found = [s for s, words in SERVICE_WORDS.items() if any(w in text for w in words)]
    return found[0] if len(found) == 1 else None


def _farmer(db: Session, phone: str | None, name: str | None) -> Farmer | None:
    """A shared phone needs a matching name. A name alone is never enough."""
    try:
        number = normalise_phone(phone or "")
    except ValueError:
        return None
    matches = db.scalars(select(Farmer).where(Farmer.phone == number)).all()
    if len(matches) > 1:
        wanted = (name or "").casefold()
        matches = [f for f in matches if f.name.casefold() == wanted]
    return matches[0] if len(matches) == 1 else None


def _field(db: Session, farmer: Farmer | None, village: str | None) -> Field | None:
    """Match by village, or fall back to a farmer's only field.

    The AI may write a village in Hindi while our records use English letters.
    """
    if farmer is None:
        return None
    fields = db.scalars(select(Field).where(Field.farmer_id == farmer.id)).all()
    if village and len(fields) > 1:
        fields = [f for f in fields if f.village.casefold() == village.casefold()]
    return fields[0] if len(fields) == 1 else None


def to_booking_draft(db: Session, result: dict) -> VoiceDraftOut:
    heard = result["booking"]
    farmer = _farmer(db, heard.phone, heard.farmer)
    field = _field(db, farmer, heard.village)
    start = None
    time_is_certain = False
    if heard.service_date:
        day = date.fromisoformat(heard.service_date)
        spoken = time.fromisoformat(heard.service_time) if heard.service_time else None
        start = datetime.combine(day, spoken or SUGGESTED_TIME, IST)
        # A time that has already passed today was probably misheard.
        time_is_certain = spoken is not None and start > clock.now()
    details = {
        "farmer_id": farmer.id if farmer else None,
        "field_id": field.id if field else None,
        "village": field.village if field else heard.village,
        "service": _service(heard.equipment),
        "area_acres": round(Decimal(str(heard.acres)), 2) if heard.acres else None,
        "requested_start": start,
    }
    try:
        BookingDraft(**details)
    except ValidationError as exc:
        # An absurd value, such as a million acres, is dropped for staff to fill in.
        for problem in exc.errors():
            details[problem["loc"][0]] = None
    missing = [name for name in DETAIL_FIELDS if details[name] is None]
    if start and not time_is_certain:
        missing.append("requested_start")
    if field and heard.village and field.village.casefold() != heard.village.casefold():
        # Same place in another script, or a different place: staff decide.
        missing += ["field_id", "village"]
    return VoiceDraftOut(
        draft=BookingDraft(**details, missing_fields=missing),
        transcript=result["transcript"],
        heard=heard.model_dump(),
    )
