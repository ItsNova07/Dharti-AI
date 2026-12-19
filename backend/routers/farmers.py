from uuid import uuid4

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from auth import OfficeUser
from database import Db
from errors import ApiError
from models import Farmer, Field
from schemas.common import normalise_phone
from schemas.resources import FarmerIn, FarmerOut, FieldIn, FieldOut

router = APIRouter(prefix="/farmers", tags=["farmers"])


@router.get("")
def list_farmers(
    db: Db, _: OfficeUser, phone: str | None = None, village: str | None = None
) -> list[FarmerOut]:
    query = select(Farmer).options(selectinload(Farmer.fields)).order_by(Farmer.name)
    if phone:
        try:
            query = query.where(Farmer.phone == normalise_phone(phone))
        except ValueError as exc:
            raise ApiError(422, "INVALID_REQUEST", str(exc), ["phone"]) from exc
    if village:
        query = query.where(Farmer.village == village)
    return [FarmerOut.model_validate(f) for f in db.scalars(query)]


@router.post("", status_code=201)
def create_farmer(body: FarmerIn, db: Db, _: OfficeUser) -> FarmerOut:
    farmer = Farmer(id=f"F-{uuid4().hex[:12]}", **body.model_dump(), fields=[])
    db.add(farmer)
    db.commit()
    return FarmerOut.model_validate(farmer)


@router.post("/{farmer_id}/fields", status_code=201)
def create_field(farmer_id: str, body: FieldIn, db: Db, _: OfficeUser) -> FieldOut:
    if db.get(Farmer, farmer_id) is None:
        raise ApiError(404, "FARMER_NOT_FOUND", f"No farmer {farmer_id}")
    field = Field(id=f"FL-{uuid4().hex[:12]}", farmer_id=farmer_id, **body.model_dump())
    db.add(field)
    db.commit()
    return FieldOut.model_validate(field)
