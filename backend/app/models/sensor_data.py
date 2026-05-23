"""
Modelo ORM de datos de sensores.
Representa la tabla `sensor_data` en PostgreSQL.
Cada fila es una lectura puntual de un dispositivo IoT.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class SensorData(Base):
    """
    Lectura puntual de sensores de un vehículo.

    Campos:
    - id: UUID primario.
    - vehicle_id: FK a vehicles.id.
    - latitude / longitude: coordenadas GPS.
    - speed_kmh: velocidad en km/h.
    - fuel_level_liters: nivel de combustible en litros.
    - temperature_celsius: temperatura del motor.
    - recorded_at: timestamp del momento de la lectura (enviado por el dispositivo).
    - created_at: timestamp de inserción en la DB.
    """

    __tablename__ = "sensor_data"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("vehicles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="FK al vehículo que generó la lectura",
    )
    latitude: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        comment="Latitud GPS",
    )
    longitude: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        comment="Longitud GPS",
    )
    speed_kmh: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
        comment="Velocidad en km/h",
    )
    fuel_level_liters: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        comment="Nivel de combustible en litros",
    )
    temperature_celsius: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
        comment="Temperatura del motor en °C",
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        comment="Timestamp del dispositivo IoT al momento de la lectura",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        comment="Timestamp de inserción en la DB",
    )

    # Relación ORM (lazy por defecto, no genera JOIN automático)
    vehicle: Mapped["Vehicle"] = relationship("Vehicle", lazy="noload")  # type: ignore[name-defined]

    def __repr__(self) -> str:
        return f"<SensorData vehicle_id={self.vehicle_id} recorded_at={self.recorded_at}>"
