"""Load a small synthetic village so the app has something to show.

Run `python dev_seed.py`. Safe to repeat. Replace with Member 3's data/seed.py
when it exists. Every name and number here is invented.
"""

from datetime import time

from sqlalchemy.orm import Session

from database import get_engine
from models import Attachment, Farmer, Field, Machine, MachineAttachment, Operator
from models.enums import AttachmentType, MachineType

RAMPUR = {"lat": 26.87, "lon": 80.96}
SITAPUR = {"lat": 26.90, "lon": 80.99}
YARD = {"home_village": "Rampur", "lat": 26.85, "lon": 80.95}


def sample_rows() -> list[list]:
    """Grouped so that each group only refers to groups before it."""
    return [
        [
            Farmer(id="F001", name="Ramesh", phone="9000000001", village="Rampur"),
            Farmer(id="F002", name="Sunita", phone="9000000002", village="Sitapur"),
            Machine(id="T1", name="Tractor 1", type=MachineType.TRACTOR, **YARD),
            Machine(id="T2", name="Tractor 2", type=MachineType.TRACTOR, **YARD),
            Machine(id="H1", name="Harvester 1", type=MachineType.HARVESTER, **YARD),
            Attachment(id="A1", name="Rotavator 1", type=AttachmentType.ROTAVATOR),
            Attachment(id="A2", name="Seed drill 1", type=AttachmentType.SEED_DRILL),
            Operator(
                id="OP1",
                name="Mohan",
                phone="9000000011",
                shift_start=time(8),
                shift_end=time(18),
                hourly_wage_paise=15_000,
            ),
            Operator(
                id="OP2",
                name="Vijay",
                phone="9000000012",
                shift_start=time(8),
                shift_end=time(18),
                hourly_wage_paise=15_000,
            ),
        ],
        [
            Field(
                id="FL001",
                farmer_id="F001",
                name="North field",
                village="Rampur",
                area_acres=5,
                **RAMPUR,
            ),
            Field(
                id="FL002",
                farmer_id="F002",
                name="Canal field",
                village="Sitapur",
                area_acres=3,
                **SITAPUR,
            ),
            *(
                MachineAttachment(machine_id=m, attachment_id=a)
                for m in ("T1", "T2")
                for a in ("A1", "A2")
            ),
        ],
    ]


def seed(db: Session) -> None:
    for group in sample_rows():
        for row in group:
            db.merge(row)
        db.flush()
    db.commit()


if __name__ == "__main__":
    with Session(get_engine()) as session:
        seed(session)
    print("Sample farmers, fields, machines and operators are ready.")
