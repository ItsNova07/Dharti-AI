from datetime import UTC, date, datetime, time, timedelta, timezone

# India has no daylight saving, so a fixed offset is exact.
IST = timezone(timedelta(hours=5, minutes=30))


def now() -> datetime:
    """The only clock in the backend, so tests can replace it."""
    return datetime.now(UTC)


def day_bounds(first: date, last: date | None = None) -> tuple[datetime, datetime]:
    """Midnight IST at the start of `first` to midnight after `last`."""
    end = (last or first) + timedelta(days=1)
    return datetime.combine(first, time(), IST), datetime.combine(end, time(), IST)
