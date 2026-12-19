"""Field-job assignment summaries."""
from datetime import date

from fastapi import APIRouter

import clock
from auth import CurrentOperator
from database import Db
from schemas.billing import JobOut
from services.field_jobs import assigned_jobs

router = APIRouter(tags=["field jobs"])


@router.get("/jobs/today")
def today_jobs(db: Db, operator: CurrentOperator, day: date | None = None) -> list[JobOut]:
    return assigned_jobs(db, operator.id, day or clock.now().astimezone(clock.IST).date())
