"""improvement_plan_schema

Revision ID: a1b2c3d4e5f6
Revises: 737590568c5c
Create Date: 2024-01-15 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '737590568c5c'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create vehicle_registry table
    op.create_table(
        'vehicle_registry',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('license_plate', sa.String(), nullable=True),
        sa.Column('owner_name', sa.String(), nullable=True),
        sa.Column('phone', sa.String(), nullable=True),
        sa.Column('address', sa.String(), nullable=True),
        sa.Column('vehicle_type', sa.String(), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_vehicle_registry_id'), 'vehicle_registry', ['id'], unique=False)
    op.create_index(op.f('ix_vehicle_registry_license_plate'), 'vehicle_registry', ['license_plate'], unique=True)

    # Add new columns to violations
    op.add_column('violations', sa.Column('license_plate', sa.String(), nullable=True))
    op.add_column('violations', sa.Column('status', sa.String(), nullable=True, server_default='unresolved'))
    op.add_column('violations', sa.Column('notes', sa.String(), nullable=True))
    op.create_index(op.f('ix_violations_license_plate'), 'violations', ['license_plate'], unique=False)
    op.create_index(op.f('ix_violations_status'), 'violations', ['status'], unique=False)

    # Add new columns to fines
    op.add_column('fines', sa.Column('due_date', sa.DateTime(timezone=True), nullable=True))
    op.add_column('fines', sa.Column('dispute_status', sa.String(), nullable=True))
    op.add_column('fines', sa.Column('dispute_reason', sa.String(), nullable=True))

    # Add license_plate to users
    op.add_column('users', sa.Column('license_plate', sa.String(), nullable=True))
    op.create_index(op.f('ix_users_license_plate'), 'users', ['license_plate'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_users_license_plate'), table_name='users')
    op.drop_column('users', 'license_plate')

    op.drop_column('fines', 'dispute_reason')
    op.drop_column('fines', 'dispute_status')
    op.drop_column('fines', 'due_date')

    op.drop_index(op.f('ix_violations_status'), table_name='violations')
    op.drop_index(op.f('ix_violations_license_plate'), table_name='violations')
    op.drop_column('violations', 'notes')
    op.drop_column('violations', 'status')
    op.drop_column('violations', 'license_plate')

    op.drop_index(op.f('ix_vehicle_registry_license_plate'), table_name='vehicle_registry')
    op.drop_index(op.f('ix_vehicle_registry_id'), table_name='vehicle_registry')
    op.drop_table('vehicle_registry')
