"""
Schemas Pydantic para el endpoint POST /sensors/ingest.
"""

import uuid
from datetime import datetime, timezone

from pydantic import BaseModel, Field


class SensorIngestRequest(BaseModel):
    """Payload de ingesta de una lectura de sensor IoT."""

    vehicle_id: uuid.UUID = Field(
        ..., description="UUID del vehículo que reporta la lectura"
    )
    latitude: float = Field(..., ge=-90.0, le=90.0, description="Latitud GPS")
    longitude: float = Field(..., ge=-180.0, le=180.0, description="Longitud GPS")
    speed_kmh: float = Field(default=0.0, ge=0.0, description="Velocidad en km/h")
    fuel_level_liters: float = Field(
        ..., ge=0.0, description="Nivel de combustible en litros"
    )
    consumption_rate_lph: float = Field(
        ..., gt=0.0, description="Tasa de consumo estimada en litros/hora (usado por el predictor, no almacenado)"
    )
    temperature_celsius: float = Field(
        default=0.0, description="Temperatura del motor en °C"
    )
    recorded_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        description="Timestamp del dispositivo IoT; si se omite se usa UTC now()",
    )


class FuelPredictionResponse(BaseModel):
    """Resultado del predictor de autonomía devuelto al caller."""

    autonomy_hours: float
    alert_level: str          # "ok" | "warning" | "critical"
    fuel_level_liters: float
    consumption_rate_lph: float


class SensorIngestResponse(BaseModel):
    """Respuesta del endpoint POST /sensors/ingest."""

    sensor_data_id: uuid.UUID
    vehicle_id: uuid.UUID
    recorded_at: datetime
    prediction: FuelPredictionResponse
    alert_emitted: bool


class SensorLatestResponse(BaseModel):
    """Última lectura de sensor disponible para un vehículo."""

    vehicle_id: uuid.UUID
    latitude: float
    longitude: float
    speed_kmh: float
    fuel_level_liters: float
    temperature_celsius: float
    recorded_at: datetime

    model_config = {"from_attributes": True}
