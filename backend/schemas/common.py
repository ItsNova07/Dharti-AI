from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
)

from clock import IST


def normalise_phone(value: str) -> str:
    """Keep the last ten digits so +91, 0 and spaces all match."""
    digits = "".join(c for c in value if c.isdecimal())
    if len(digits) < 10:
        raise ValueError("Enter a ten-digit phone number")
    return "".join(str(int(d)) for d in digits[-10:])


Phone = Annotated[str, AfterValidator(normalise_phone)]
Text = Annotated[str, Field(min_length=1, max_length=200)]
Acres = Annotated[
    Decimal,
    Field(gt=0, le=10_000, max_digits=8, decimal_places=2),
    # A number in JSON, but still exact when saved to the database.
    PlainSerializer(float, return_type=float, when_used="json"),
]
EventId = Annotated[str, Field(min_length=8, max_length=100)]

IstTime = Annotated[datetime, PlainSerializer(lambda t: t.astimezone(IST).isoformat())]
Number = Annotated[Decimal, PlainSerializer(float, return_type=float)]


class In(BaseModel):
    """Rejects unknown names, so a misspelt field fails loudly."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


__all__ = [
    "Acres",
    "AwareDatetime",
    "EventId",
    "In",
    "IstTime",
    "Number",
    "Out",
    "Phone",
    "Text",
]
