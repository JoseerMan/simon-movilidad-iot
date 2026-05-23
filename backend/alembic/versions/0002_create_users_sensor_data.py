"""
Crear tablas users y sensor_data

Revision ID: 0002_create_users_sensor_data
Revises: 0001_create_vehicles
Create Date: 2024-01-02 00:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_create_users_sensor_data"
down_revision: Union[str, None] = "0001_create_vehicles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Crea las tablas users y sensor_data."""

    # --- Tabla users ---
    op.create_table(
        "users",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "email",
            sa.String(255),
            nullable=False,
            comment="Correo electrónico — identificador de login",
        ),
        sa.Column(
            "hashed_password",
            sa.String(255),
            nullable=False,
            comment="Contraseña hasheada, nunca texto plano",
        ),
        sa.Column(
            "role",
            sa.String(20),
            nullable=False,
            server_default="user",
            comment="Rol: admin | user",
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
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
        sa.UniqueConstraint("email"),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    # --- Tabla sensor_data ---
    op.create_table(
        "sensor_data",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column(
            "vehicle_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
            comment="FK al vehículo que generó la lectura",
        ),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("speed_kmh", sa.Float(), nullable=False, server_default="0"),
        sa.Column("fuel_level_liters", sa.Float(), nullable=False),
        sa.Column("temperature_celsius", sa.Float(), nullable=False, server_default="0"),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            comment="Timestamp del dispositivo IoT",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_sensor_data_vehicle_id"), "sensor_data", ["vehicle_id"], unique=False
    )

    # --- Usuarios de prueba ---
    # Contraseñas hasheadas con PBKDF2-HMAC-SHA256 (security.py hash_password).
    # admin@simon.co  → Admin1234!
    # user@simon.co   → User1234!
    # Salts fijos para que el seed sea reproducible tras docker compose down -v.
    # Generados con: hashlib.pbkdf2_hmac('sha256', pw.encode(), salt.encode(), 260_000)
    op.execute(
        """
        INSERT INTO users (email, hashed_password, role, is_active)
        VALUES
        (
            'admin@simon.co',
            'simon_seed_admin_v1_00000000000000000000000000000000$d452fd1c1ca4ecf91f3e08a9628b057ad3ca7ecda95fcf54651c15785a148544',
            'admin',
            true
        ),
        (
            'user@simon.co',
            'simon_seed_user_v1_000000000000000000000000000000000$fc52d5e847f355509ebd3a644054f97353840b7b788c04e1d4c53a9750912fc1',
            'user',
            true
        )
        ON CONFLICT (email) DO UPDATE SET
            hashed_password = EXCLUDED.hashed_password,
            role = EXCLUDED.role;
        """
    )


def downgrade() -> None:
    """Elimina las tablas sensor_data y users en orden correcto."""
    op.drop_index(op.f("ix_sensor_data_vehicle_id"), table_name="sensor_data")
    op.drop_table("sensor_data")
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")
