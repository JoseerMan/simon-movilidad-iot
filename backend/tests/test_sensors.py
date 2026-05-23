"""
Tests del dominio de sensores.

Cubre:
- Construcción de payloads de alerta en alert_service.py.
- Integración fuel_predictor → alert_service (pipeline completo).
- Validaciones de borde en los builders de payload.

Sin DB, sin red. Todos los tests son unitarios síncronos.
"""

import pytest

from app.services.alert_service import (
    build_fuel_alert_payload,
    build_location_payload,
    build_sensor_alert_payload,
    evaluate_and_build_alert,
    ALERT_TYPE_FUEL,
)
from app.services.fuel_predictor import (
    AlertLevel,
    predict_fuel_autonomy,
)


# ---------------------------------------------------------------------------
# build_fuel_alert_payload
# ---------------------------------------------------------------------------

class TestBuildFuelAlertPayload:
    """Tests del constructor de payload de alerta de combustible."""

    def test_payload_critico_campos_requeridos(self):
        """Un payload CRITICAL debe incluir todos los campos del contrato WS."""
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        payload = build_fuel_alert_payload("VH-001", pred)

        assert payload["type"] == ALERT_TYPE_FUEL
        assert payload["vehicle_id"] == "VH-001"
        assert payload["alert_level"] == "critical"
        assert payload["autonomy_hours"] < 1.0
        assert "timestamp" in payload
        assert "alert_id" in payload

    def test_payload_warning_campos_requeridos(self):
        """Un payload WARNING debe reflejar nivel preventivo."""
        pred = predict_fuel_autonomy(fuel_level_liters=12.0, consumption_rate_lph=8.0)
        payload = build_fuel_alert_payload("VH-002", pred)

        assert payload["alert_level"] == "warning"
        assert 1.0 <= payload["autonomy_hours"] < 2.0

    def test_payload_ok_lanza_error(self):
        """No debe construirse alerta para una predicción OK."""
        pred = predict_fuel_autonomy(fuel_level_liters=40.0, consumption_rate_lph=8.0)
        with pytest.raises(ValueError, match="no requiere alerta"):
            build_fuel_alert_payload("VH-003", pred)

    def test_level_field_es_combustible_restante(self):
        """El campo 'level' debe reflejar los litros actuales, no la autonomía."""
        pred = predict_fuel_autonomy(fuel_level_liters=6.5, consumption_rate_lph=8.0)
        payload = build_fuel_alert_payload("VH-001", pred)
        assert payload["level"] == pytest.approx(6.5)

    def test_alert_id_es_unico(self):
        """Cada llamada debe generar un alert_id distinto."""
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        p1 = build_fuel_alert_payload("VH-001", pred)
        p2 = build_fuel_alert_payload("VH-001", pred)
        assert p1["alert_id"] != p2["alert_id"]

    def test_timestamp_formato_iso(self):
        """El timestamp debe ser parseable como ISO 8601."""
        from datetime import datetime
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        payload = build_fuel_alert_payload("VH-001", pred)
        # No debe lanzar excepción
        dt = datetime.fromisoformat(payload["timestamp"])
        assert dt is not None


# ---------------------------------------------------------------------------
# build_sensor_alert_payload
# ---------------------------------------------------------------------------

class TestBuildSensorAlertPayload:
    """Tests del constructor de payload de actualización de sensor."""

    def test_campos_requeridos(self):
        payload = build_sensor_alert_payload(
            vehicle_id="VH-010",
            speed_kmh=65.5,
            temperature_celsius=90.0,
        )
        assert payload["type"] == "sensor_update"
        assert payload["vehicle_id"] == "VH-010"
        assert payload["speed"] == pytest.approx(65.5)
        assert payload["temperature"] == pytest.approx(90.0)
        assert "timestamp" in payload

    def test_velocidad_redondeada(self):
        """Velocidad debe redondearse a 1 decimal."""
        payload = build_sensor_alert_payload("VH-010", 65.567, 90.0)
        assert payload["speed"] == pytest.approx(65.6, abs=0.05)

    def test_velocidad_cero(self):
        """Vehículo detenido debe funcionar sin error."""
        payload = build_sensor_alert_payload("VH-010", 0.0, 75.0)
        assert payload["speed"] == 0.0


# ---------------------------------------------------------------------------
# build_location_payload
# ---------------------------------------------------------------------------

class TestBuildLocationPayload:
    """Tests del constructor de payload de posición GPS."""

    def test_campos_requeridos(self):
        payload = build_location_payload(
            vehicle_id="VH-020",
            lat=4.6097,
            lng=-74.0817,
        )
        assert payload["type"] == "location_update"
        assert payload["vehicle_id"] == "VH-020"
        assert payload["lat"] == pytest.approx(4.6097)
        assert payload["lng"] == pytest.approx(-74.0817)
        assert "timestamp" in payload

    def test_coordenadas_bogota(self):
        """Coordenadas reales de Bogotá deben procesarse sin error."""
        payload = build_location_payload("VH-020", 4.710989, -74.072092)
        assert payload["lat"] == pytest.approx(4.710989)
        assert payload["lng"] == pytest.approx(-74.072092)


# ---------------------------------------------------------------------------
# evaluate_and_build_alert (integración)
# ---------------------------------------------------------------------------

class TestEvaluateAndBuildAlert:
    """Tests de integración del pipeline predictor → alert_service."""

    def test_critico_devuelve_payload(self):
        """Pipeline completo: nivel bajo → predicción CRITICAL → payload generado."""
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        result = evaluate_and_build_alert("VH-FLEET-01", pred)

        assert result is not None
        assert result["alert_level"] == "critical"
        assert result["vehicle_id"] == "VH-FLEET-01"

    def test_warning_devuelve_payload(self):
        """Nivel preventivo → payload generado."""
        pred = predict_fuel_autonomy(fuel_level_liters=12.0, consumption_rate_lph=8.0)
        result = evaluate_and_build_alert("VH-FLEET-02", pred)

        assert result is not None
        assert result["alert_level"] == "warning"

    def test_ok_devuelve_none(self):
        """Nivel OK → no se genera ningún payload de alerta."""
        pred = predict_fuel_autonomy(fuel_level_liters=50.0, consumption_rate_lph=8.0)
        result = evaluate_and_build_alert("VH-FLEET-03", pred)

        assert result is None

    def test_pipeline_completo_con_valores_reales(self):
        """
        Caso real de flota urbana:
        - Van de reparto con 8L restantes, consumo histórico 6L/h.
        - Autonomía: 8/6 = 1.333h → WARNING.
        """
        pred = predict_fuel_autonomy(fuel_level_liters=8.0, consumption_rate_lph=6.0)
        result = evaluate_and_build_alert("DEV-A3X7-XC54", pred)

        assert result is not None
        assert result["alert_level"] == "warning"
        assert result["autonomy_hours"] == pytest.approx(1.3333, abs=1e-3)
        assert result["vehicle_id"] == "DEV-A3X7-XC54"

    def test_pipeline_combustible_critico_real(self):
        """
        Caso real de flota:
        - Camión con 4.5L restantes, consumo 8L/h.
        - Autonomía: 4.5/8 = 0.5625h → CRITICAL.
        """
        pred = predict_fuel_autonomy(fuel_level_liters=4.5, consumption_rate_lph=8.0)
        result = evaluate_and_build_alert("DEV-B9Z2-KL31", pred)

        assert result is not None
        assert result["alert_level"] == "critical"
        assert result["autonomy_hours"] == pytest.approx(0.5625)
