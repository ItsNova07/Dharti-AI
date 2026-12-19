"""Fuel, maintenance and tool-hire business endpoints."""
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, UploadFile
from pydantic import Field
from sqlalchemy import select

from auth import CurrentOperator, OfficeUser
from database import Db
from models import MaintenanceWindow
from models.field_operations import FuelFill, ToolItem, ToolRental
from schemas.common import AwareDatetime, EventId, In, Text
from services.field_records import (
    checkout_tool, record_fuel, report_breakdown, require_breakdown_assignment,
    require_fuel_assignment, return_tool, schedule_service,
)

router = APIRouter(tags=["field operations"])


class FuelIn(In):
    event_id: EventId
    machine_id: Text
    booking_id: str | None = None
    litres: Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
    cost_paise: Annotated[int, Field(ge=0)]
    filled_at: AwareDatetime
    notes: str = ""


class BreakdownIn(In):
    machine_id: Text
    reason: Text


class ServiceIn(In):
    machine_id: Text
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    reason: Text


class CheckoutIn(In):
    tool_id: Text
    farmer_id: Text
    checked_out_at: AwareDatetime
    due_at: AwareDatetime
    condition: Text


class ReturnIn(In):
    returned_at: AwareDatetime
    condition: Text
    damage_paise: Annotated[int, Field(ge=0)] = 0
    rental_paid_paise: Annotated[int, Field(ge=0)] = 0


def columns(row):
    return {column.key: getattr(row, column.key) for column in row.__table__.columns}


@router.post("/diesel", status_code=201)
def add_fuel(body: FuelIn, db: Db, operator: CurrentOperator) -> dict:
    require_fuel_assignment(db, operator.id, body.machine_id, body.booking_id)
    values = body.model_dump()
    values["event_id"] = values.pop("event_id")
    row = record_fuel(db, **values)
    db.commit()
    return columns(row)


@router.get("/diesel")
def fuel_history(db: Db, _: OfficeUser, machine_id: str | None = None) -> list[dict]:
    query = select(FuelFill).order_by(FuelFill.filled_at.desc())
    if machine_id:
        query = query.where(FuelFill.machine_id == machine_id)
    return [columns(row) for row in db.scalars(query)]


@router.post("/breakdowns", status_code=201)
def breakdown(body: BreakdownIn, db: Db, operator: CurrentOperator) -> dict:
    require_breakdown_assignment(db, operator.id, body.machine_id)
    affected = report_breakdown(db, body.machine_id, body.reason, operator)
    db.commit()
    return {"machine_id": body.machine_id, "affected_booking_ids": affected}


@router.post("/maintenance", status_code=201)
def add_service(body: ServiceIn, db: Db, _: OfficeUser) -> dict:
    row = schedule_service(db, **body.model_dump())
    db.commit()
    return columns(row)


@router.get("/maintenance")
def service_history(db: Db, _: OfficeUser) -> list[dict]:
    return [columns(row) for row in db.scalars(
        select(MaintenanceWindow).order_by(MaintenanceWindow.starts_at.desc()))]


@router.get("/tools")
def list_tools(db: Db, _: OfficeUser) -> list[dict]:
    return [columns(row) for row in db.scalars(select(ToolItem).order_by(ToolItem.id))]


@router.get("/tool-rentals")
def rentals(db: Db, _: OfficeUser) -> list[dict]:
    return [columns(row) for row in db.scalars(
        select(ToolRental).order_by(ToolRental.checked_out_at.desc()))]


@router.post("/tool-rentals", status_code=201)
def checkout(body: CheckoutIn, db: Db, _: OfficeUser) -> dict:
    row = checkout_tool(db, body.tool_id, body.farmer_id, body.checked_out_at, body.due_at, body.condition)
    db.commit()
    return columns(row)


@router.post("/tool-rentals/{rental_id}/return")
def tool_return(rental_id: str, body: ReturnIn, db: Db, _: OfficeUser) -> dict:
    row = return_tool(db, rental_id, body.returned_at, body.condition,
                      body.damage_paise, body.rental_paid_paise)
    db.commit()
    return columns(row)


class ToolIn(In):
    id: Text
    name: Text
    daily_rate_paise: Annotated[int, Field(ge=0)]
    deposit_paise: Annotated[int, Field(ge=0)]


@router.post("/tools", status_code=201)
def add_tool(body: ToolIn, db: Db, _: OfficeUser) -> dict:
    from errors import ApiError
    if db.get(ToolItem, body.id):
        raise ApiError(409, "TOOL_EXISTS", "Tool ID already exists")
    row = ToolItem(**body.model_dump(), condition="GOOD")
    db.add(row)
    db.commit()
    return columns(row)


@router.post("/machines/{machine_id}/return-to-service")
def return_to_service(machine_id: str, db: Db, _: OfficeUser):
    from errors import ApiError
    from models.enums import ResourceStatus
    from services.field_records import require_machine
    machine = require_machine(db, machine_id)
    if machine.status not in (ResourceStatus.BREAKDOWN, ResourceStatus.MAINTENANCE):
        raise ApiError(409, "NOT_UNAVAILABLE", "Machine is not awaiting service")
    machine.status = ResourceStatus.AVAILABLE
    db.commit()
    return {"machine_id": machine.id, "status": machine.status}


@router.post("/field-vision/{kind}")
def read_field_photo(kind: Literal["meter", "receipt"], photo: UploadFile, _: CurrentOperator):
    from member3 import inspect_photo
    return inspect_photo(kind, photo)


class FuelAnalysisIn(In):
    litres: Annotated[float, Field(ge=0)]
    hours: Annotated[float, Field(gt=0)]
    previous_litres_per_hour: list[Annotated[float, Field(gt=0)]] = Field(min_length=5)


@router.post("/fuel-analysis")
def analyze_field_fuel(body: FuelAnalysisIn, _: CurrentOperator):
    from member3 import Fuel, fuel
    return fuel(Fuel(**body.model_dump()))
