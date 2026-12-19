from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from auth import LinkedOperator, OfficeUser, OwnerUser, SignedIn
from database import Db
from errors import ApiError
from models import Attachment, Machine, Operator
from schemas.resources import (
    AttachmentOut,
    MachineOut,
    MeOut,
    OperatorLogin,
    OperatorOut,
)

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


@router.put("/operators/{operator_id}/login")
def link_login(
    operator_id: str, body: OperatorLogin, db: Db, _: OwnerUser
) -> OperatorOut:
    """Choose which Supabase user signs in as this operator."""
    operator = db.get(Operator, operator_id, with_for_update=True)
    if operator is None:
        raise ApiError(404, "OPERATOR_NOT_FOUND", f"No operator {operator_id}")
    operator.user_id = str(body.user_id) if body.user_id else None
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(
            409, "LOGIN_IN_USE", "That login belongs to another operator", ["user_id"]
        ) from exc
    return OperatorOut.model_validate(operator)


@router.get("/me", tags=["sign-in"])
def who_am_i(user: SignedIn, operator: LinkedOperator) -> MeOut:
    """Who is signed in, so an app can open the right screens."""
    return MeOut(
        user_id=user.id,
        role=user.role,
        operator=OperatorOut.model_validate(operator) if operator else None,
    )
