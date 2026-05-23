"""crear tabla vehicles

Revision ID: 0001_create_vehicles
Revises: 
Create Date: 2024-01-01 00:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_create_vehicles"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Crea la tabla vehicles con todos sus campos y restricciones."""
    op.create_table(
        "vehicles",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "device_id",
            sa.String(50),
            nullable=False,
            comment="ID del dispositivo IoT — se enmascara para rol 'user'",
        ),
        sa.Column("plate", sa.String(20), nullable=False, comment="Placa del vehículo"),
        sa.Column("name", sa.String(100), nullable=False, comment="Nombre o alias del vehículo"),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
            comment="Si el vehículo está operativo",
        ),
        sa.Column(
            "fuel_capacity_liters",
            sa.Float(),
            nullable=False,
            server_default=sa.text("60.0"),
            comment="Capacidad total del tanque en litros",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("device_id"),
        sa.UniqueConstraint("plate"),
    )
    op.create_index(op.f("ix_vehicles_device_id"), "vehicles", ["device_id"], unique=True)


def downgrade() -> None:
    """Elimina la tabla vehicles y sus índices."""
    op.drop_index(op.f("ix_vehicles_device_id"), table_name="vehicles")
    op.drop_table("vehicles")
