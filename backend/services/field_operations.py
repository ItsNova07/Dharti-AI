"""Business calculations for field operations. Persistence is handled by route owners."""
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP


class FieldOperationError(ValueError):
    """An invalid field operation."""


def positive(value: Decimal, label: str) -> Decimal:
    if not value.is_finite() or value <= 0:
        raise FieldOperationError(f"{label} must be positive")
    return value


def paise(value: Decimal) -> int:
    if not value.is_finite() or value < 0:
        raise FieldOperationError("Amount must be non-negative")
    return int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass(frozen=True)
class FuelEntry:
    machine_id: str
    litres: Decimal
    price_per_litre: Decimal
    filled_at: datetime
    booking_id: str | None = None
    notes: str = ""

    @property
    def cost_paise(self) -> int:
        positive(self.litres, "Litres")
        positive(self.price_per_litre, "Price per litre")
        return paise(self.litres * self.price_per_litre)


def service_due(meter_hours: Decimal, next_service_hours: Decimal) -> bool:
    if not all(n.is_finite() and n >= 0 for n in (meter_hours, next_service_hours)):
        raise FieldOperationError("Meter hours must be non-negative")
    return meter_hours >= next_service_hours


@dataclass(frozen=True)
class ToolSettlement:
    rental_paise: int
    late_paise: int
    damage_paise: int
    deposit_refund_paise: int
    balance_due_paise: int


def settle_tool_return(
    *, rented_days: int, late_days: int, daily_rate_paise: int = 30000,
    late_rate_paise: int = 30000, deposit_paise: int = 100000,
    damage_paise: int = 0, rental_paid_paise: int = 0,
) -> ToolSettlement:
    """Apply damage to the deposit and calculate any unpaid hire and damage."""
    values = (rented_days, late_days, daily_rate_paise, late_rate_paise,
              deposit_paise, damage_paise, rental_paid_paise)
    if any(type(value) is not int or value < 0 for value in values) or rented_days == 0:
        raise FieldOperationError("Days and amounts must be non-negative integers; hire must be at least one day")
    rental = rented_days * daily_rate_paise
    late = late_days * late_rate_paise
    if rental_paid_paise > rental + late:
        raise FieldOperationError("Hire payment exceeds hire charges")
    refund = max(0, deposit_paise - damage_paise)
    due = rental + late - rental_paid_paise + max(0, damage_paise - deposit_paise)
    return ToolSettlement(rental, late, damage_paise, refund, due)


def affected_booking_ids(reservations: list[dict], machine_id: str) -> list[str]:
    """Identify future scheduled work to review after a machine breakdown."""
    return sorted({
        item["booking_id"] for item in reservations
        if item["machine_id"] == machine_id
        and item["reservation_status"] == "ACTIVE"
        and item["booking_status"] == "SCHEDULED"
    })
