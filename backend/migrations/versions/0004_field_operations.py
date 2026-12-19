"""Add fuel fills and tool-hire records."""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "fuel_fills",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("client_event_id", sa.String(), nullable=False, unique=True),
        sa.Column("machine_id", sa.String(), sa.ForeignKey("machines.id"), nullable=False),
        sa.Column("booking_id", sa.String(), sa.ForeignKey("bookings.id")),
        sa.Column("litres", sa.Numeric(10, 2), nullable=False),
        sa.Column("cost_paise", sa.Integer(), nullable=False),
        sa.Column("filled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("notes", sa.String(), nullable=False),
        sa.CheckConstraint("litres > 0 AND cost_paise >= 0", name="fuel_amounts"),
    )
    op.create_index("ix_fuel_fills_machine_id", "fuel_fills", ["machine_id"])
    op.create_table(
        "tool_items",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("condition", sa.String(), nullable=False),
        sa.Column("daily_rate_paise", sa.Integer(), nullable=False),
        sa.Column("deposit_paise", sa.Integer(), nullable=False),
    )
    op.create_table(
        "tool_rentals",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("tool_id", sa.String(), sa.ForeignKey("tool_items.id"), nullable=False),
        sa.Column("farmer_id", sa.String(), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("checked_out_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("returned_at", sa.DateTime(timezone=True)),
        sa.Column("checkout_condition", sa.String(), nullable=False),
        sa.Column("return_condition", sa.String()),
        sa.Column("daily_rate_paise", sa.Integer(), nullable=False),
        sa.Column("deposit_paise", sa.Integer(), nullable=False),
        sa.Column("late_days", sa.Integer()),
        sa.Column("damage_paise", sa.Integer()),
        sa.Column("refund_paise", sa.Integer()),
        sa.Column("balance_due_paise", sa.Integer()),
        sa.CheckConstraint("due_at > checked_out_at", name="rental_dates"),
        sa.CheckConstraint("deposit_paise >= 0 AND daily_rate_paise >= 0", name="rental_rates"),
    )
    op.create_index("uq_tool_open_rental", "tool_rentals", ["tool_id"], unique=True,
                    postgresql_where=sa.text("returned_at IS NULL"))


def downgrade():
    op.drop_table("tool_rentals")
    op.drop_table("tool_items")
    op.drop_table("fuel_fills")
