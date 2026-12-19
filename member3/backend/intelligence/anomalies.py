from statistics import median
from typing import Annotated

from pydantic import Field
from .scheduler import Input


class Reading(Input):
    litres: float = Field(ge=0)
    hours: float = Field(gt=0)
    history: list[Annotated[float, Field(gt=0)]] = Field(min_length=5)


def alert(reading: Reading):
    rate = reading.litres / reading.hours
    baseline = median(reading.history)
    return dict(rate=rate, baseline=baseline, review=rate > baseline * 1.3)
