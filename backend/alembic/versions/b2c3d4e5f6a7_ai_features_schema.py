"""ai_features_schema

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2024-01-20 10:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'b2c3d4e5f6a7'
down_revision: Union[str, Sequence[str], None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Feature 1: risk_score on vehicle_registry
    op.add_column('vehicle_registry', sa.Column('risk_score', sa.Float(), nullable=True, server_default='0.0'))

    # Feature 2: AI dispute columns on fines
    op.add_column('fines', sa.Column('ai_recommendation', sa.String(), nullable=True))
    op.add_column('fines', sa.Column('ai_reasoning', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('fines', 'ai_reasoning')
    op.drop_column('fines', 'ai_recommendation')
    op.drop_column('vehicle_registry', 'risk_score')
