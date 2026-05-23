"""
Servicio de construcción y evaluación de alertas de flota.

La alerta nace aquí y viaja así hasta la pantalla del admin:
    fuel_predictor → evaluate_and_build_alert → ws_manager.broadcast
    → useWebSocket (frontend) → writeAlert (IndexedDB) → AlertBanner

Solo el admin la ve: esa decisión se toma en AlertBanner.tsx, que
comprueba getCurrentUser().role antes de renderizar cualquier cosa.

Regla de oro #8: un servicio por archivo — no hay lógica de predicción aquí.
"""

import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from app.services.fuel_predictor import AlertLevel, FuelPrediction

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Tipos de alerta (alineados con AGENTS.md — WebSocket events)
# ---------------------------------------------------------------------------

ALERT_TYPE_FUEL = "fuel_alert"
ALERT_TYPE_SENSOR = "sensor_alert"


# ---------------------------------------------------------------------------
# Construcción de payloads de alerta
# ---------------------------------------------------------------------------

def build_fuel_alert_payload(
    vehicle_id: str,
    prediction: FuelPrediction,
) -> dict[str, Any]:
    """Construye el payload fuel_alert para WS. Lanza ValueError si prediction.needs_alert es False."""
    if not prediction.needs_alert:
        raise ValueError(
            f"Se intentó construir alerta para vehículo {vehicle_id} "
            f"pero la predicción no requiere alerta (autonomy={prediction.autonomy_hours:.2f}h)"
        )

    payload: dict[str, Any] = {
        "type": ALERT_TYPE_FUEL,
        "alert_id": str(uuid.uuid4()),
        "vehicle_id": vehicle_id,
        "level": round(prediction.fuel_level_liters, 2),
        "autonomy_hours": prediction.autonomy_hours,
        "alert_level": prediction.alert_level.value,
        "consumption_rate_lph": prediction.consumption_rate_lph,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

    logger.warning(
        "Alerta de combustible generada | vehículo=%s nivel=%s autonomía=%.2fh",
        vehicle_id,
        prediction.alert_level.value.upper(),
        prediction.autonomy_hours,
    )

    return payload


def build_sensor_alert_payload(
    vehicle_id: str,
    speed_kmh: float,
    temperature_celsius: float,
    fuel_level_liters: float = 0.0,
    autonomy_hours: float = 0.0,
    alert_level: str = "ok",
) -> dict[str, Any]:
    """Construye el payload sensor_update para difusión WS."""
    return {
        "type": "sensor_update",
        "vehicle_id": vehicle_id,
        "speed": round(speed_kmh, 1),
        "temperature": round(temperature_celsius, 1),
        "fuel_level": round(fuel_level_liters, 2),
        "autonomy_hours": round(autonomy_hours, 2),
        "alert_level": alert_level,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def build_vehicle_update_payload(
    vehicle_id: str,
    lat: float,
    lng: float,
    speed_kmh: float,
    temperature_celsius: float,
    fuel_level_liters: float,
    autonomy_hours: float = 0.0,
    alert_level: str = "ok",
) -> dict[str, Any]:
    """
    Payload vehicle_update unificado (reemplaza location_update + sensor_update).

    Antes se emitían dos eventos casi simultáneos; el cliente leía IndexedDB
    con el primero aún sin persistir y obtenía ceros. Un solo broadcast
    elimina esa ventana de race condition.
    """
    return {
        "type": "vehicle_update",
        "vehicle_id": vehicle_id,
        "lat": lat,
        "lng": lng,
        "speed": round(speed_kmh, 1),
        "temperature": round(temperature_celsius, 1),
        "fuel_level": round(fuel_level_liters, 2),
        "autonomy_hours": round(autonomy_hours, 2),
        "alert_level": alert_level,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def build_location_payload(
    vehicle_id: str,
    lat: float,
    lng: float,
) -> dict[str, Any]:
    """Construye el payload location_update para WS."""
    return {
        "type": "location_update",
        "vehicle_id": vehicle_id,
        "lat": lat,
        "lng": lng,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# Evaluación de alerta a partir de lectura de sensor
# ---------------------------------------------------------------------------

def evaluate_and_build_alert(
    vehicle_id: str,
    prediction: FuelPrediction,
) -> dict[str, Any] | None:
    """Retorna el payload de alerta o None si la predicción es OK."""
    if not prediction.needs_alert:
        return None

    return build_fuel_alert_payload(vehicle_id, prediction)
