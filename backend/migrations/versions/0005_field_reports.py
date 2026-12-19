"""Store operator findings separately from office billing readings."""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "field_reports",
        sa.Column("booking_id", sa.String(), sa.ForeignKey("bookings.id"), primary_key=True),
        sa.Column("client_event_id", sa.String(), nullable=False, unique=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id"), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("stuck_minutes", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("photo", sa.Text(), nullable=False),
    )


def downgrade():
    op.drop_table("field_reports")
