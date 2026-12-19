"""Keep browsers out of the field-operation tables."""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

TABLES = ("fuel_fills", "tool_items", "tool_rentals", "field_reports")


def upgrade() -> None:
    # As in 0001: with row security on and no policies, only the server gets in.
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
