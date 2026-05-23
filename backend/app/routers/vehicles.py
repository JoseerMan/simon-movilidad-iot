"""
Router de vehículos.
Endpoints: GET /vehicles, POST /vehicles, GET /vehicles/{id}

Reglas:
- device_id enmascarado para rol 'user' (regla de oro #5 de CLAUDE.md).
- Creación solo para admin.
- No leer directamente de DB fuera de este router hasta tener services/vehicles.
"""

import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_admin
from app.core.privacy import mask_device_id
from app.models.vehicle import Vehicle
from app.schemas.vehicle import VehicleCreate, VehicleResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/vehicles", tags=["vehicles"])


def _apply_privacy(vehicle: Vehicle, role: str) -> VehicleResponse:
    """Construye VehicleResponse aplicando enmascarado según el rol."""
    data = VehicleResponse.model_validate(vehicle)
    data.device_id = mask_device_id(vehicle.device_id, role)
    return data


@router.get("", response_model=list[VehicleResponse])
async def list_vehicles(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> list[VehicleResponse]:
    """
    Lista todos los vehículos activos.
    - admin: device_id sin enmascarar.
    - user: device_id enmascarado.
    """
    result = await db.execute(select(Vehicle).where(Vehicle.is_active == True))  # noqa: E712
    vehicles = result.scalars().all()
    role = current_user["role"]
    return [_apply_privacy(v, role) for v in vehicles]


@router.get("/{vehicle_id}", response_model=VehicleResponse)
async def get_vehicle(
    vehicle_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> VehicleResponse:
    """Obtiene un vehículo por ID con privacidad aplicada según el rol."""
    result = await db.execute(select(Vehicle).where(Vehicle.id == vehicle_id))
    vehicle: Vehicle | None = result.scalar_one_or_none()

    if vehicle is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Vehículo {vehicle_id} no encontrado",
        )

    return _apply_privacy(vehicle, current_user["role"])


@router.post("", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
async def create_vehicle(
    body: VehicleCreate,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(require_admin),
) -> VehicleResponse:
    """
    Crea un nuevo vehículo. Solo admin.
    Devuelve device_id sin enmascarar (el creador es admin).
    """
    vehicle = Vehicle(
        device_id=body.device_id,
        plate=body.plate,
        name=body.name,
        fuel_capacity_liters=body.fuel_capacity_liters,
    )
    db.add(vehicle)
    await db.flush()   # genera el UUID sin cerrar la transacción
    await db.refresh(vehicle)

    logger.info(f"Vehículo creado: {vehicle.plate} (device_id={vehicle.device_id})")
    return _apply_privacy(vehicle, role="admin")
