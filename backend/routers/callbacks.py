from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from auth import OfficeUser, SignedIn
from database import Db
from errors import ApiError
from models import CallbackTask, Farmer, SimulatedSms
from models.enums import CallbackStatus
from schemas.bookings import CallbackIn, CallbackOut
from schemas.resources import SmsOut

router = APIRouter(tags=["callbacks"])


def _describe(db: Db, task: CallbackTask) -> CallbackOut:
    out = CallbackOut.model_validate(task)
    out.farmer_ids = list(
        db.scalars(
            select(Farmer.id).where(Farmer.phone == task.phone).order_by(Farmer.id)
        )
    )
    return out


@router.post("/callbacks", status_code=201)
def create_callback(body: CallbackIn, db: Db, _: SignedIn) -> CallbackOut:
    """Save a missed call. Repeating the same event returns the same task."""
    db.execute(
        insert(CallbackTask)
        .values(phone=body.phone, client_event_id=body.client_event_id)
        .on_conflict_do_nothing(index_elements=["client_event_id"])
    )
    db.commit()
    task = db.scalar(
        select(CallbackTask).where(CallbackTask.client_event_id == body.client_event_id)
    )
    if task.phone != body.phone:
        raise ApiError(409, "EVENT_REUSED", "This event ID was used for another call")
    return _describe(db, task)


@router.get("/callbacks")
def list_callbacks(
    db: Db, _: OfficeUser, status: CallbackStatus = CallbackStatus.OPEN
) -> list[CallbackOut]:
    tasks = db.scalars(
        select(CallbackTask)
        .where(CallbackTask.status == status)
        .order_by(CallbackTask.created_at)
    )
    return [_describe(db, task) for task in tasks.all()]


@router.post("/callbacks/{callback_id}/done")
def finish_callback(callback_id: str, db: Db, user: OfficeUser) -> CallbackOut:
    task = db.get(CallbackTask, callback_id, with_for_update=True)
    if task is None:
        raise ApiError(404, "CALLBACK_NOT_FOUND", f"No callback {callback_id}")
    if task.status == CallbackStatus.OPEN:
        task.status = CallbackStatus.DONE
        task.closed_by = user.id
        db.commit()
    return _describe(db, task)


@router.get("/sms")
def list_sms(db: Db, _: OfficeUser, phone: str | None = None) -> list[SmsOut]:
    """Simulated messages, newest first, for the farmer phone simulator."""
    query = select(SimulatedSms).order_by(SimulatedSms.created_at.desc()).limit(200)
    if phone:
        query = query.where(SimulatedSms.phone == phone)
    return [SmsOut.model_validate(s) for s in db.scalars(query)]
