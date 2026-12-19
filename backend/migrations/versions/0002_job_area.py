"""Record the area actually worked on each job."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("job_records", sa.Column("area_acres", sa.Numeric(8, 2)))
    op.create_check_constraint(
        op.f("ck_job_records_area_positive"), "job_records", "area_acres > 0"
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_job_records_area_positive"), "job_records", type_="check"
    )
    op.drop_column("job_records", "area_acres")
