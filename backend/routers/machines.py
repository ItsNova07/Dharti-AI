from fastapi import APIRouter
from sqlalchemy import select

from auth import OfficeUser
from database import Db
from models import Attachment, Machine, Operator
from schemas.resources import AttachmentOut, MachineOut, OperatorOut

router = APIRouter(tags=["machines"])


@router.get("/machines")
def list_machines(db: Db, _: OfficeUser) -> list[MachineOut]:
    rows = db.scalars(select(Machine).order_by(Machine.id))
    return [MachineOut.model_validate(m) for m in rows]


@router.get("/attachments")
def list_attachments(db: Db, _: OfficeUser) -> list[AttachmentOut]:
    rows = db.scalars(select(Attachment).order_by(Attachment.id))
    return [AttachmentOut.model_validate(a) for a in rows]


@router.get("/operators")
def list_operators(db: Db, _: OfficeUser) -> list[OperatorOut]:
    rows = db.scalars(select(Operator).order_by(Operator.id))
    return [OperatorOut.model_validate(o) for o in rows]
