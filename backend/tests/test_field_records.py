"""Local persistence tests for Member 4 records."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from errors import ApiError
from models import Farmer, Machine
from models.enums import MachineType, ResourceStatus
from models.field_operations import FuelFill, ToolItem, ToolRental
from services.field_records import checkout_tool, record_fuel, return_tool


@pytest.fixture
def session():
    engine = create_engine("sqlite://")
    for table in (Farmer.__table__, Machine.__table__, FuelFill.__table__,
                  ToolItem.__table__, ToolRental.__table__):
        table.create(engine)
    with Session(engine, expire_on_commit=False) as db:
        db.add(Farmer(id="F1", name="Ramesh", phone="0000000000", village="Rampur"))
        db.add(Machine(id="T1", name="Tractor", type=MachineType.TRACTOR,
                       home_village="Rampur", lat=1, lon=1, status=ResourceStatus.AVAILABLE))
        db.add(ToolItem(id="T2", name="Sprayer", condition="GOOD",
                        daily_rate_paise=30000, deposit_paise=100000))
        db.flush()
        yield db
    engine.dispose()


def test_fuel_retry(session):
    at = datetime(2027, 1, 7, tzinfo=timezone.utc)
    data = dict(event_id="fuel-0001", machine_id="T1", litres=Decimal("20"),
                cost_paise=180000, filled_at=at)
    first = record_fuel(session, **data)
    assert record_fuel(session, **data).id == first.id
    with pytest.raises(ApiError):
        record_fuel(session, **(data | {"cost_paise": 170000}))


def test_tool_checkout_and_late_return(session):
    at = datetime(2027, 1, 7, tzinfo=timezone.utc)
    rental = checkout_tool(session, "T2", "F1", at, at + timedelta(days=2), "GOOD")
    with pytest.raises(ApiError):
        checkout_tool(session, "T2", "F1", at, at + timedelta(days=1), "GOOD")
    result = return_tool(session, rental.id, at + timedelta(days=5), "DAMAGED", 40000, 60000)
    assert result.late_days == 3
    assert result.refund_paise == 60000
    assert result.balance_due_paise == 90000
    assert session.get(ToolItem, "T2").condition == "DAMAGED"


def test_postgres_field_records(db):
    from services.field_records import schedule_service
    at = datetime(2027, 2, 1, 8, tzinfo=timezone.utc)
    fill = record_fuel(db, event_id="pg-fuel-001", machine_id="T1",
                       litres=Decimal("20"), cost_paise=180000, filled_at=at)
    db.add(ToolItem(id="TOOL1", name="Sprayer", condition="GOOD",
                    daily_rate_paise=30000, deposit_paise=100000))
    db.flush()
    rental = checkout_tool(db, "TOOL1", "F001", at, at + timedelta(days=2), "GOOD")
    returned = return_tool(db, rental.id, at + timedelta(days=3), "GOOD", 0)
    window = schedule_service(db, "T1", at, at + timedelta(hours=2), "Routine service")
    db.commit()
    assert fill.cost_paise == 180000
    assert returned.late_days == 1
    assert returned.refund_paise == 100000
    assert window.machine_id == "T1"
