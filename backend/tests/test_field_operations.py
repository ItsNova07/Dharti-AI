from datetime import datetime, timezone
from decimal import Decimal
import unittest

from services.field_operations import (
    FieldOperationError, FuelEntry, affected_booking_ids, service_due, settle_tool_return,
)


class FieldOperationsTests(unittest.TestCase):
    def test_fuel_cost_in_paise(self):
        entry = FuelEntry("T1", Decimal("20"), Decimal("90"), datetime.now(timezone.utc))
        self.assertEqual(entry.cost_paise, 180000)
        with self.assertRaises(FieldOperationError):
            FuelEntry("T1", Decimal("-1"), Decimal("90"), entry.filled_at).cost_paise

    def test_service_threshold(self):
        self.assertFalse(service_due(Decimal("99"), Decimal("100")))
        self.assertTrue(service_due(Decimal("100"), Decimal("100")))

    def test_tool_return(self):
        result = settle_tool_return(rented_days=2, late_days=3, damage_paise=40000,
                                    rental_paid_paise=60000)
        self.assertEqual(result.late_paise, 90000)
        self.assertEqual(result.deposit_refund_paise, 60000)
        self.assertEqual(result.balance_due_paise, 90000)

    def test_damage_exceeding_deposit(self):
        result = settle_tool_return(rented_days=1, late_days=0, damage_paise=120000)
        self.assertEqual(result.deposit_refund_paise, 0)
        self.assertEqual(result.balance_due_paise, 50000)

    def test_breakdown_only_affects_scheduled_active_work(self):
        rows = [
            {"booking_id": "B1", "machine_id": "T1", "reservation_status": "ACTIVE", "booking_status": "SCHEDULED"},
            {"booking_id": "B2", "machine_id": "T1", "reservation_status": "ACTIVE", "booking_status": "COMPLETED"},
        ]
        self.assertEqual(affected_booking_ids(rows, "T1"), ["B1"])


if __name__ == "__main__":
    unittest.main()
