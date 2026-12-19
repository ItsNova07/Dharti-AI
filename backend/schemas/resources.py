from datetime import time
from uuid import UUID

from pydantic import Field

from models.enums import AttachmentType, MachineType, ResourceStatus
from schemas.common import Acres, In, IstTime, Number, Out, Phone, Text


class FieldIn(In):
    name: Text
    village: Text
    area_acres: Acres
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)


class FarmerIn(In):
    name: Text
    phone: Phone
    village: Text


class FieldOut(Out):
    id: str
    farmer_id: str
    name: str
    village: str
    area_acres: Number
    lat: float | None
    lon: float | None


class FarmerOut(Out):
    id: str
    name: str
    phone: str
    village: str
    fields: list[FieldOut]


class MachineOut(Out):
    id: str
    name: str
    type: MachineType
    home_village: str
    status: ResourceStatus


class AttachmentOut(Out):
    id: str
    name: str
    type: AttachmentType
    status: ResourceStatus


class OperatorOut(Out):
    id: str
    name: str
    phone: str
    shift_start: time
    shift_end: time
    active: bool
    hourly_wage_paise: int | None
    # Null until the owner links a sign-in.
    user_id: str | None


class OperatorLogin(In):
    # The user's ID in Supabase. Null removes the link.
    user_id: UUID | None


class MeOut(Out):
    user_id: str
    role: str
    # Null for office users, and for operators whose login is not linked.
    operator: OperatorOut | None


class SmsOut(Out):
    id: str
    booking_id: str
    phone: str
    body: str
    created_at: IstTime
