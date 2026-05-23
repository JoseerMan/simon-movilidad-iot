"""
Schemas Pydantic para vehículos.
Usados en los endpoints /vehicles/*.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class VehicleBase(BaseModel):
    """Campos comunes de vehículo para creación y actualización."""

    plate: str = Field(..., max_length=20, description="Placa del vehículo")
    name: str = Field(..., max_length=100, description="Nombre o alias")
    fuel_capacity_liters: float = Field(
        default=60.0, gt=0, description="Capacidad total del tanque en litros"
    )


class VehicleCreate(VehicleBase):
    """Schema de creación — incluye device_id (solo admin puede crear)."""

    device_id: str = Field(..., max_length=50, description="ID del dispositivo IoT")


class VehicleResponse(VehicleBase):
    """
    Schema de respuesta.
    device_id puede estar enmascarado según el rol del solicitante
    (aplicar mask_device_id() en el router antes de serializar).
    """

    id: uuid.UUID
    device_id: str
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
