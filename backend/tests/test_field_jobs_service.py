from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

from errors import ApiError
from models.enums import BookingStatus
from services.field_jobs import Readings, confirm_work, record_work


def sample(**overrides):
    values = dict(client_event_id="event-0001", meter_start=Decimal("812"),
                  meter_end=Decimal("816"), area_acres=Decimal("5"),
                  stuck_minutes=30, finished_at=datetime(2027, 1, 7, 8, tzinfo=timezone.utc))
    return Readings(**(values | overrides))


class FieldJobServiceTests(TestCase):
    def test_invalid_readings(self):
        for changes in ({"meter_end": Decimal("811")}, {"area_acres": Decimal("0")},
                        {"stuck_minutes": 241}, {"meter_start": Decimal("NaN")},
                        {"area_acres": Decimal("0.001")}):
            with self.subTest(changes=changes), self.assertRaises(ApiError):
                sample(**changes).validate()

    @patch("services.field_jobs.log_event")
    @patch("services.field_jobs.lock_booking")
    def test_record_then_confirm(self, lock, log):
        db = MagicMock()
        booking = SimpleNamespace(status=BookingStatus.SCHEDULED)
        lock.return_value = booking
        db.get.return_value = None
        reservation = SimpleNamespace(operator_id="OP1", starts_at=datetime(2027, 1, 7, 7, tzinfo=timezone.utc))
        db.scalar.side_effect = [None, reservation]
        record = record_work(db, "B1", sample(), SimpleNamespace(id="actor"))
        self.assertEqual(record.operator_id, "OP1")
        self.assertEqual(booking.status, BookingStatus.AWAITING_CONFIRMATION)
        db.get.return_value = record
        confirm_work(db, "B1", SimpleNamespace(id="actor"))
        self.assertEqual(booking.status, BookingStatus.COMPLETED)

    @patch("services.field_jobs.lock_booking")
    def test_retry_returns_same_record(self, lock):
        db = MagicMock()
        body = sample()
        existing = SimpleNamespace(**body.__dict__)
        db.get.return_value = existing
        self.assertIs(record_work(db, "B1", body, None), existing)
        db.add.assert_not_called()

    @patch("services.field_jobs.lock_booking")
    def test_changed_retry_is_rejected(self, lock):
        db = MagicMock()
        db.get.return_value = SimpleNamespace(**sample().__dict__)
        with self.assertRaises(ApiError) as error:
            record_work(db, "B1", sample(stuck_minutes=20), None)
        self.assertEqual(error.exception.status, 409)


class AssignedJobsTests(TestCase):
    def test_empty_day(self):
        from datetime import date
        from services.field_jobs import assigned_jobs
        db = MagicMock()
        db.execute.return_value = []
        self.assertEqual(assigned_jobs(db, "OP1", date(2027, 1, 7)), [])
        db.execute.assert_called_once()
