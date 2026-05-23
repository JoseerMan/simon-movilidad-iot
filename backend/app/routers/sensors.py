"""
Router de ingesta de sensores.

Persiste lectura → calcula autonomía → emite WS (vehicle_update + fuel_alert si aplica).

La alerta de combustible sigue este camino hasta la pantalla:
    POST /sensors/ingest → fuel_predictor → alert_service → ws_manager.broadcast
    → useWebSocket (frontend/mobile) → IndexedDB/AsyncStorage → AlertBanner / push notification
"""

import logging
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.sensor_data import SensorData
from app.schemas.sensor import (
    FuelPredictionResponse,
    SensorIngestRequest,
    SensorIngestResponse,
    SensorLatestResponse,
)
from app.services.alert_service import (
    build_vehicle_update_payload,
    evaluate_and_build_alert,
)
from app.services.fuel_predictor import predict_fuel_autonomy
from app.services.ws_manager import manager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sensors", tags=["sensors"])


@router.get(
    "/latest",
    response_model=list[SensorLatestResponse],
    summary="Última lectura de sensor por vehículo",
)
async def get_latest_per_vehicle(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> list[SensorLatestResponse]:
    """
    Retorna la lectura más reciente de sensor_data para cada vehículo.
    Usado por el dashboard para inicializar el mapa con las últimas posiciones conocidas.
    """
    sub = (
        select(
            SensorData.vehicle_id,
            func.max(SensorData.recorded_at).label("max_recorded_at"),
        )
        .group_by(SensorData.vehicle_id)
        .subquery()
    )
    stmt = select(SensorData).join(
        sub,
        (SensorData.vehicle_id == sub.c.vehicle_id)
        & (SensorData.recorded_at == sub.c.max_recorded_at),
    )
    result = await db.execute(stmt)
    rows = result.scalars().all()
    return [SensorLatestResponse.model_validate(r) for r in rows]


@router.post(
    "/ingest",
    response_model=SensorIngestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ingestar lectura de sensores IoT",
)
async def ingest_sensor_data(
    body: SensorIngestRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> SensorIngestResponse:
    """
    Persiste la lectura, calcula autonomía y emite eventos WS.
    Lanza 400 si los datos de combustible son inválidos.
    """
    vehicle_id_str = str(body.vehicle_id)

    recorded_at = body.recorded_at
    if recorded_at.tzinfo is None:
        recorded_at = recorded_at.replace(tzinfo=timezone.utc)

    # persistir en DB
    sensor_record = SensorData(
        vehicle_id=body.vehicle_id,
        latitude=body.latitude,
        longitude=body.longitude,
        speed_kmh=body.speed_kmh,
        fuel_level_liters=body.fuel_level_liters,
        temperature_celsius=body.temperature_celsius,
        recorded_at=recorded_at,
    )
    db.add(sensor_record)
    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"vehicle_id '{body.vehicle_id}' no existe en la base de datos",
        )
    sensor_id = sensor_record.id

    # calcular autonomía de combustible
    try:
        prediction = predict_fuel_autonomy(
            fuel_level_liters=body.fuel_level_liters,
            consumption_rate_lph=body.consumption_rate_lph,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Datos de combustible inválidos: {exc}",
        )

    # emitir alerta si la autonomía está por debajo del umbral
    alert_emitted = False
    alert_payload = evaluate_and_build_alert(vehicle_id_str, prediction)
    if alert_payload:
        await manager.broadcast(alert_payload)
        alert_emitted = True
        logger.info(
            "Alerta WS emitida | vehicle=%s level=%s autonomy=%.2fh",
            vehicle_id_str,
            prediction.alert_level.value,
            prediction.autonomy_hours,
        )

    # broadcast principal: un único evento con posición + sensores completos.
    # Antes se emitían location_update y sensor_update por separado; el cliente
    # leía IndexedDB con el primero aún sin persistir y obtenía ceros en los sensores.
    await manager.broadcast(
        build_vehicle_update_payload(
            vehicle_id_str,
            lat=body.latitude,
            lng=body.longitude,
            speed_kmh=body.speed_kmh,
            temperature_celsius=body.temperature_celsius,
            fuel_level_liters=body.fuel_level_liters,
            autonomy_hours=prediction.autonomy_hours,
            alert_level=prediction.alert_level.value,
        )
    )

    logger.info(
        "Lectura ingestada | vehicle=%s fuel=%.1fL speed=%.1fkm/h alert=%s",
        vehicle_id_str,
        body.fuel_level_liters,
        body.speed_kmh,
        alert_emitted,
    )

    return SensorIngestResponse(
        sensor_data_id=sensor_id,
        vehicle_id=body.vehicle_id,
        recorded_at=recorded_at,
        prediction=FuelPredictionResponse(
            autonomy_hours=prediction.autonomy_hours,
            alert_level=prediction.alert_level.value,
            fuel_level_liters=prediction.fuel_level_liters,
            consumption_rate_lph=prediction.consumption_rate_lph,
        ),
        alert_emitted=alert_emitted,
    )
