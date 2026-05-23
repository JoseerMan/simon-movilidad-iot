"""
Modelo ORM del vehículo.
Representa la tabla `vehicles` en PostgreSQL.
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Vehicle(Base):
    """
    Entidad vehículo de la flota.

    Campos:
    - id: UUID primario generado por la DB.
    - device_id: identificador del dispositivo IoT (ej. DEV-A3X7-XC54).
    - plate: placa del vehículo.
    - name: nombre o alias del vehículo.
    - is_active: si el vehículo está operativo.
    - fuel_capacity_liters: capacidad total del tanque.
    - created_at / updated_at: timestamps automáticos.
    """

    __tablename__ = "vehicles"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    device_id: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
        comment="ID del dispositivo IoT — se enmascara para rol 'user'",
    )
    plate: Mapped[str] = mapped_column(
        String(20),
        unique=True,
        nullable=False,
        comment="Placa del vehículo",
    )
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        comment="Nombre o alias del vehículo",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
        comment="Si el vehículo está operativo",
    )
    fuel_capacity_liters: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=60.0,
        comment="Capacidad total del tanque en litros",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<Vehicle plate={self.plate} device_id={self.device_id}>"
