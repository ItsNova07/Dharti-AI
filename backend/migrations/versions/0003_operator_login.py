"""Link a Supabase sign-in to an operator."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("operators", sa.Column("user_id", sa.String()))
    op.create_unique_constraint(op.f("uq_operators_user_id"), "operators", ["user_id"])


def downgrade() -> None:
    op.drop_constraint(op.f("uq_operators_user_id"), "operators", type_="unique")
    op.drop_column("operators", "user_id")
