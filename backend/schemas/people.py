from datetime import datetime, time
from typing import Annotated

from pydantic import AfterValidator, Field, model_validator

from schemas.common import In, IstTime, Out, Phone, Text
from schemas.resources import OperatorOut


def _india_time(value: time) -> time:
    if value.tzinfo is not None:
        raise ValueError("Send the time in India without an offset, such as 08:00")
    return value


def _email(value: str) -> str:
    name, _, domain = value.partition("@")
    if not name or "." not in domain.strip(".") or "@" in domain or " " in value:
        raise ValueError("Enter a valid email address")
    return value.lower()


ShiftTime = Annotated[time, AfterValidator(_india_time)]
Wage = Annotated[int, Field(ge=0, le=10_000_000)]
Email = Annotated[str, Field(max_length=254), AfterValidator(_email)]


class OperatorIn(In):
    name: Text
    phone: Phone
    shift_start: ShiftTime
    shift_end: ShiftTime
    # Null until it is agreed. Payroll then shows the hours without an amount.
    hourly_wage_paise: Wage | None = None

    @model_validator(mode="after")
    def check_shift(self):
        if self.shift_end <= self.shift_start:
            raise ValueError("The shift must end after it starts, on the same day")
        return self


class EditOperator(In):
    """Send only changed fields. Only the wage can be cleared with null."""

    name: Text = Field(default=None)
    phone: Phone = Field(default=None)
    shift_start: ShiftTime = Field(default=None)
    shift_end: ShiftTime = Field(default=None)
    hourly_wage_paise: Wage | None = None
    active: bool = Field(default=None)
    # Needed when the change leaves confirmed jobs without this operator.
    reschedule_jobs: bool = False


class OperatorEdited(Out):
    operator: OperatorOut
    # Now RESCHEDULE_REQUIRED. Plan them again with POST /scheduling/recover.
    rescheduled_booking_ids: list[str]


class Invite(In):
    email: Email


class EditStaff(In):
    active: bool


class StaffOut(Out):
    user_id: str
    email: str | None
    role: str
    active: bool
    # Null until they first sign in, for example while an invitation is open.
    last_sign_in_at: IstTime | None


def parse_time(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None
