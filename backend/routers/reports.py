from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter
from sqlalchemy import func, select

import clock
from auth import OfficeUser
from clock import IST, day_bounds
from database import Db
from errors import ApiError
from models import Booking, Invoice, JobRecord, Operator, Payment, Reservation
from models.enums import BookingStatus, ReservationStatus
from schemas.billing import DashboardOut, PayrollOut, PayrollRow, VillageDue
from services.billing import dues_query, to_paise

router = APIRouter(tags=["reports"])
Period = Literal["day", "week", "season"]


def period_days(period: Period, day: date) -> tuple[date, date]:
    """Weeks start on Monday. Seasons: Kharif Jun-Oct, Rabi Nov-Mar, Zaid Apr-May."""
    if period == "day":
        return day, day
    if period == "week":
        monday = day - timedelta(days=day.weekday())
        return monday, monday + timedelta(days=6)
    if 6 <= day.month <= 10:
        return date(day.year, 6, 1), date(day.year, 10, 31)
    if day.month in (4, 5):
        return date(day.year, 4, 1), date(day.year, 5, 31)
    year = day.year if day.month >= 11 else day.year - 1
    return date(year, 11, 1), date(year + 1, 3, 31)


@router.get("/reports/dashboard")
def dashboard(
    db: Db, _: OfficeUser, period: Period = "day", day: date | None = None
) -> DashboardOut:
    first, last = period_days(period, day or clock.now().astimezone(IST).date())
    start, end = day_bounds(first, last)

    received = db.scalar(
        select(func.count(Booking.id)).where(
            Booking.created_at >= start, Booking.created_at < end
        )
    )
    jobs, acres, hours = db.execute(
        select(
            func.count(JobRecord.booking_id),
            func.coalesce(
                func.sum(func.coalesce(JobRecord.area_acres, Booking.area_acres)), 0
            ),
            func.coalesce(func.sum(JobRecord.meter_end - JobRecord.meter_start), 0),
        )
        .join(Booking, Booking.id == JobRecord.booking_id)
        .where(
            Booking.status == BookingStatus.COMPLETED,
            JobRecord.finished_at >= start,
            JobRecord.finished_at < end,
        )
    ).one()
    billed, discount = db.execute(
        select(
            func.coalesce(func.sum(Invoice.total_paise), 0),
            func.coalesce(func.sum(Invoice.discount_paise), 0),
        ).where(Invoice.issued_at >= start, Invoice.issued_at < end)
    ).one()
    collected = db.scalar(
        select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(
            Payment.received_at >= start, Payment.received_at < end
        )
    )
    by_village: dict[str, int] = defaultdict(int)
    for farmer, owed in db.execute(dues_query()):
        by_village[farmer.village] += int(owed)
    by_status = dict(
        db.execute(
            select(Booking.status, func.count(Booking.id)).group_by(Booking.status)
        ).all()
    )
    today = clock.now().astimezone(IST).date()
    midnight, tomorrow = day_bounds(today)
    scheduled_today = db.scalar(
        select(func.count(Reservation.id))
        .join(Booking, Booking.id == Reservation.booking_id)
        .where(
            Booking.status == BookingStatus.SCHEDULED,
            Reservation.status == ReservationStatus.ACTIVE,
            Reservation.starts_at >= midnight,
            Reservation.starts_at < tomorrow,
        )
    )
    return DashboardOut(
        scheduled_today=scheduled_today,
        period=period,
        first_day=first,
        last_day=last,
        bookings_received=received,
        jobs_completed=jobs,
        acres_completed=acres,
        machine_minutes=round(hours * 60),
        billed_paise=billed,
        discount_paise=discount,
        collected_paise=collected,
        outstanding_paise=sum(by_village.values()),
        village_dues=[
            VillageDue(village=village, outstanding_paise=owed)
            for village, owed in sorted(by_village.items(), key=lambda kv: -kv[1])
        ],
        bookings_by_status={s.value: by_status.get(s, 0) for s in BookingStatus},
    )


@router.get("/payroll")
def payroll(db: Db, _: OfficeUser, first_day: date, last_day: date) -> PayrollOut:
    """Wages for completed jobs, by meter hours. Stuck time is still paid."""
    if last_day < first_day:
        raise ApiError(422, "INVALID_DATES", "last_day is before first_day")
    start, end = day_bounds(first_day, last_day)
    worked = db.execute(
        select(
            Operator,
            func.count(JobRecord.booking_id),
            func.sum(JobRecord.meter_end - JobRecord.meter_start),
        )
        .join(JobRecord, JobRecord.operator_id == Operator.id)
        .join(Booking, Booking.id == JobRecord.booking_id)
        .where(
            Booking.status == BookingStatus.COMPLETED,
            JobRecord.finished_at >= start,
            JobRecord.finished_at < end,
        )
        .group_by(Operator.id)
        .order_by(Operator.id)
    )
    rows = []
    for operator, jobs, hours in worked:
        wage = operator.hourly_wage_paise
        rows.append(
            PayrollRow(
                operator_id=operator.id,
                name=operator.name,
                jobs=jobs,
                minutes=round(hours * 60),
                hourly_wage_paise=wage,
                amount_paise=None if wage is None else to_paise(Decimal(hours) * wage),
            )
        )
    return PayrollOut(first_day=first_day, last_day=last_day, rows=rows)
