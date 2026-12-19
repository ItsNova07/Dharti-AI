from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from models import Farmer, Invoice, Payment
from models.enums import BillingUnit, Service
from schemas.billing import InvoiceOut, PaymentOut

# From the brief, in paise.
RATES: dict[Service, tuple[BillingUnit, int]] = {
    Service.TRACTOR_ROTAVATOR: (BillingUnit.HOUR, 100_000),
    Service.SEED_DRILL: (BillingUnit.ACRE, 90_000),
    Service.HARVESTER: (BillingUnit.ACRE, 200_000),
}


def to_paise(amount: Decimal) -> int:
    return int(amount.quantize(Decimal(1), ROUND_HALF_UP))


def describe_invoice(db: Session, invoice: Invoice) -> InvoiceOut:
    payments = db.scalars(
        select(Payment)
        .where(Payment.invoice_id == invoice.id)
        .order_by(Payment.received_at, Payment.id)
    ).all()
    paid = sum(p.amount_paise for p in payments)
    owed = invoice.total_paise - paid
    values = {c.key: getattr(invoice, c.key) for c in Invoice.__table__.columns}
    return InvoiceOut(
        **values,
        paid_paise=paid,
        outstanding_paise=owed,
        payment_status="PAID" if owed == 0 else "PARTIAL" if paid else "UNPAID",
        payments=[PaymentOut.model_validate(p) for p in payments],
    )


def dues_query():
    """Farmers who owe money, largest first. Columns: Farmer, outstanding."""
    billed = (
        select(Invoice.farmer_id, func.sum(Invoice.total_paise).label("total"))
        .group_by(Invoice.farmer_id)
        .subquery()
    )
    paid = (
        select(Invoice.farmer_id, func.sum(Payment.amount_paise).label("total"))
        .join(Payment, Payment.invoice_id == Invoice.id)
        .group_by(Invoice.farmer_id)
        .subquery()
    )
    owed = (billed.c.total - func.coalesce(paid.c.total, 0)).label("outstanding")
    return (
        select(Farmer, owed)
        .join(billed, billed.c.farmer_id == Farmer.id)
        .outerjoin(paid, paid.c.farmer_id == Farmer.id)
        .where(owed > 0)
        .order_by(owed.desc(), Farmer.id)
    )
