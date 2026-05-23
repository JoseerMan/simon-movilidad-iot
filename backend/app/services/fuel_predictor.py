"""
Servicio de predicción de autonomía de combustible.

Como saber cuánto le queda de gasolina al carro:
si tienes 5L en el tanque y el motor consume 8L/hora,
en 0.625h te quedas varado — menos de 1h activa CRITICAL.

Esta es la ÚNICA ubicación de esa lógica (regla de oro #8). Centralizarla
garantiza que el umbral de 1h se aplique igual en HTTP y en WebSocket,
y que los tests unitarios tengan un único punto de verdad que cubrir.

Umbrales:
    autonomia < 1.0h  → CRITICAL
    autonomia < 2.0h  → WARNING
    autonomia >= 2.0h → OK
"""

from dataclasses import dataclass
from enum import Enum


# ---------------------------------------------------------------------------
# Constantes de negocio
# ---------------------------------------------------------------------------

CRITICAL_HOURS: float = 1.0
WARNING_HOURS: float = 2.0
MIN_CONSUMPTION_RATE: float = 0.01  # L/h — evita división por cero


# ---------------------------------------------------------------------------
# Tipos de dominio
# ---------------------------------------------------------------------------

class AlertLevel(str, Enum):
    """Nivel de alerta de autonomía de combustible."""
    OK = "ok"
    WARNING = "warning"    # < 2 horas de autonomía
    CRITICAL = "critical"  # < 1 hora de autonomía


@dataclass(frozen=True)
class FuelPrediction:
    """Resultado inmutable del cálculo de autonomía de combustible."""
    autonomy_hours: float
    alert_level: AlertLevel
    fuel_level_liters: float
    consumption_rate_lph: float

    @property
    def is_critical(self) -> bool:
        return self.alert_level == AlertLevel.CRITICAL

    @property
    def is_warning(self) -> bool:
        return self.alert_level == AlertLevel.WARNING

    @property
    def needs_alert(self) -> bool:
        return self.alert_level != AlertLevel.OK


# ---------------------------------------------------------------------------
# Función principal
# ---------------------------------------------------------------------------

def predict_fuel_autonomy(
    fuel_level_liters: float,
    consumption_rate_lph: float,
) -> FuelPrediction:
    """
    Calcula autonomia_horas = fuel / consumption y clasifica el nivel de alerta.
    Raises ValueError si los inputs son inválidos (fuel < 0 o consumption <= 0).
    """
    if fuel_level_liters < 0:
        raise ValueError(
            f"fuel_level_liters debe ser >= 0, recibido: {fuel_level_liters}"
        )
    if consumption_rate_lph <= 0:
        raise ValueError(
            f"consumption_rate_lph debe ser > 0, recibido: {consumption_rate_lph}"
        )

    # Garantizar consumo mínimo para evitar autonomías infinitas irreales
    effective_rate = max(consumption_rate_lph, MIN_CONSUMPTION_RATE)
    autonomy_hours = fuel_level_liters / effective_rate

    alert_level = _classify_alert(autonomy_hours)

    return FuelPrediction(
        autonomy_hours=round(autonomy_hours, 4),
        alert_level=alert_level,
        fuel_level_liters=fuel_level_liters,
        consumption_rate_lph=consumption_rate_lph,
    )


def _classify_alert(autonomy_hours: float) -> AlertLevel:
    """< 1h → CRITICAL, < 2h → WARNING, else OK."""
    if autonomy_hours < CRITICAL_HOURS:
        return AlertLevel.CRITICAL
    if autonomy_hours < WARNING_HOURS:
        return AlertLevel.WARNING
    return AlertLevel.OK


# ---------------------------------------------------------------------------
# Utilidad: calcular tasa de consumo a partir de lecturas históricas
# ---------------------------------------------------------------------------

def estimate_consumption_rate(
    readings: list[tuple[float, float]],
) -> float:
    """
    Promedia (fuel_liters / elapsed_hours) sobre las lecturas válidas.
    Lecturas con elapsed=0 se ignoran. Retorna MIN_CONSUMPTION_RATE si no hay datos útiles.
    """
    if not readings:
        raise ValueError("Se requiere al menos una lectura para estimar el consumo")

    total_consumption: float = 0.0
    total_hours: float = 0.0

    for fuel_liters, elapsed_hours in readings:
        if elapsed_hours <= 0:
            continue
        if fuel_liters < 0:
            raise ValueError(
                f"fuel_liters debe ser >= 0, recibido: {fuel_liters}"
            )
        total_consumption += fuel_liters
        total_hours += elapsed_hours

    if total_hours <= 0:
        return MIN_CONSUMPTION_RATE

    rate = total_consumption / total_hours
    return max(rate, MIN_CONSUMPTION_RATE)
