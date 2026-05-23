"""
Tests del predictor de autonomía de combustible.

Cubre lógica crítica de fuel_predictor.py — regla de oro #6.
Todos los tests son unitarios: sin DB, sin red, sin fixtures externos.

Casos reales usados (vehículo de flota urbana, consumo ~8 L/h):
    - Camión urbano: tanque 60L, consumo 8L/h
    - Van de reparto: tanque 40L, consumo 6L/h
    - Motocicleta: tanque 12L, consumo 3L/h
"""

import pytest

from app.services.fuel_predictor import (
    AlertLevel,
    FuelPrediction,
    MIN_CONSUMPTION_RATE,
    predict_fuel_autonomy,
    estimate_consumption_rate,
)


# ---------------------------------------------------------------------------
# Casos de alerta crítica (autonomía < 1 hora)
# ---------------------------------------------------------------------------

class TestCriticalAlert:
    """Autonomía < 1.0 hora → AlertLevel.CRITICAL."""

    def test_camion_casi_vacio(self):
        """Camión con 7L restantes y consumo 8L/h → 0.875h → CRITICAL."""
        pred = predict_fuel_autonomy(fuel_level_liters=7.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.CRITICAL
        assert pred.is_critical is True
        assert pred.autonomy_hours < 1.0

    def test_van_combustible_minimo(self):
        """Van con 4L y consumo 6L/h → 0.667h → CRITICAL."""
        pred = predict_fuel_autonomy(fuel_level_liters=4.0, consumption_rate_lph=6.0)
        assert pred.alert_level == AlertLevel.CRITICAL
        assert pred.autonomy_hours == pytest.approx(0.6667, abs=1e-3)

    def test_moto_critica(self):
        """Motocicleta con 2.5L y consumo 3L/h → 0.833h → CRITICAL."""
        pred = predict_fuel_autonomy(fuel_level_liters=2.5, consumption_rate_lph=3.0)
        assert pred.alert_level == AlertLevel.CRITICAL

    def test_autonomia_exactamente_cero(self):
        """Tanque completamente vacío → 0h → CRITICAL."""
        pred = predict_fuel_autonomy(fuel_level_liters=0.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.CRITICAL
        assert pred.autonomy_hours == 0.0

    def test_umbral_critico_estricto(self):
        """0.999h debe ser CRITICAL (< 1.0, no igual)."""
        # 7.992L / 8.0 L/h = 0.999h
        pred = predict_fuel_autonomy(fuel_level_liters=7.992, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.CRITICAL

    def test_needs_alert_true_en_critico(self):
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        assert pred.needs_alert is True
        assert pred.is_warning is False


# ---------------------------------------------------------------------------
# Casos de alerta preventiva (1h <= autonomía < 2h)
# ---------------------------------------------------------------------------

class TestWarningAlert:
    """1.0 <= autonomía < 2.0 horas → AlertLevel.WARNING."""

    def test_camion_alerta_preventiva(self):
        """Camión con 12L y consumo 8L/h → 1.5h → WARNING."""
        pred = predict_fuel_autonomy(fuel_level_liters=12.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.WARNING
        assert pred.is_warning is True
        assert pred.autonomy_hours == pytest.approx(1.5)

    def test_van_zona_preventiva(self):
        """Van con 10L y consumo 6L/h → 1.667h → WARNING."""
        pred = predict_fuel_autonomy(fuel_level_liters=10.0, consumption_rate_lph=6.0)
        assert pred.alert_level == AlertLevel.WARNING

    def test_umbral_exactamente_una_hora(self):
        """Exactamente 1.0h → WARNING (>= 1.0 y < 2.0)."""
        # 8.0L / 8.0 L/h = 1.0h exacto
        pred = predict_fuel_autonomy(fuel_level_liters=8.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.WARNING

    def test_umbral_preventivo_superior(self):
        """1.999h debe ser WARNING (< 2.0)."""
        # 15.992L / 8.0 = 1.999h
        pred = predict_fuel_autonomy(fuel_level_liters=15.992, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.WARNING

    def test_needs_alert_true_en_warning(self):
        pred = predict_fuel_autonomy(fuel_level_liters=12.0, consumption_rate_lph=8.0)
        assert pred.needs_alert is True
        assert pred.is_critical is False


# ---------------------------------------------------------------------------
# Casos OK (autonomía >= 2 horas)
# ---------------------------------------------------------------------------

class TestOkLevel:
    """Autonomía >= 2.0 horas → AlertLevel.OK."""

    def test_camion_tanque_lleno(self):
        """Camión con 60L y consumo 8L/h → 7.5h → OK."""
        pred = predict_fuel_autonomy(fuel_level_liters=60.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.OK
        assert pred.autonomy_hours == pytest.approx(7.5)

    def test_van_mitad_tanque(self):
        """Van con 20L y consumo 6L/h → 3.333h → OK."""
        pred = predict_fuel_autonomy(fuel_level_liters=20.0, consumption_rate_lph=6.0)
        assert pred.alert_level == AlertLevel.OK

    def test_umbral_ok_exactamente_dos_horas(self):
        """Exactamente 2.0h → OK (>= 2.0)."""
        # 16.0L / 8.0 L/h = 2.0h
        pred = predict_fuel_autonomy(fuel_level_liters=16.0, consumption_rate_lph=8.0)
        assert pred.alert_level == AlertLevel.OK

    def test_needs_alert_false_en_ok(self):
        pred = predict_fuel_autonomy(fuel_level_liters=40.0, consumption_rate_lph=8.0)
        assert pred.needs_alert is False
        assert pred.is_critical is False
        assert pred.is_warning is False


# ---------------------------------------------------------------------------
# Validación de inputs
# ---------------------------------------------------------------------------

class TestInputValidation:
    """Inputs inválidos deben lanzar ValueError con mensaje claro."""

    def test_combustible_negativo_lanza_error(self):
        with pytest.raises(ValueError, match="fuel_level_liters debe ser >= 0"):
            predict_fuel_autonomy(fuel_level_liters=-1.0, consumption_rate_lph=8.0)

    def test_consumo_cero_lanza_error(self):
        with pytest.raises(ValueError, match="consumption_rate_lph debe ser > 0"):
            predict_fuel_autonomy(fuel_level_liters=20.0, consumption_rate_lph=0.0)

    def test_consumo_negativo_lanza_error(self):
        with pytest.raises(ValueError, match="consumption_rate_lph debe ser > 0"):
            predict_fuel_autonomy(fuel_level_liters=20.0, consumption_rate_lph=-5.0)


# ---------------------------------------------------------------------------
# Estructura del resultado
# ---------------------------------------------------------------------------

class TestFuelPredictionResult:
    """Verifica que FuelPrediction devuelva los campos correctos."""

    def test_campos_basicos(self):
        pred = predict_fuel_autonomy(fuel_level_liters=20.0, consumption_rate_lph=8.0)
        assert isinstance(pred, FuelPrediction)
        assert pred.fuel_level_liters == 20.0
        assert pred.consumption_rate_lph == 8.0
        assert pred.autonomy_hours == pytest.approx(2.5)

    def test_autonomy_hours_redondeado(self):
        """autonomy_hours debe tener máximo 4 decimales."""
        pred = predict_fuel_autonomy(fuel_level_liters=10.0, consumption_rate_lph=3.0)
        # 10/3 = 3.3333... → debe ser 3.3333
        assert pred.autonomy_hours == pytest.approx(3.3333, abs=1e-4)

    def test_alert_level_es_string_enum(self):
        """AlertLevel debe ser comparable con strings para serialización JSON."""
        pred = predict_fuel_autonomy(fuel_level_liters=5.0, consumption_rate_lph=8.0)
        assert pred.alert_level == "critical"  # str enum

    def test_resultado_es_inmutable(self):
        """FuelPrediction es frozen dataclass — no debe permitir mutación."""
        pred = predict_fuel_autonomy(fuel_level_liters=20.0, consumption_rate_lph=8.0)
        with pytest.raises((AttributeError, TypeError)):
            pred.autonomy_hours = 99.0  # type: ignore


# ---------------------------------------------------------------------------
# estimate_consumption_rate
# ---------------------------------------------------------------------------

class TestEstimateConsumptionRate:
    """Tests de la función auxiliar de estimación de consumo."""

    def test_consumo_simple(self):
        """8L en 1h → 8.0 L/h."""
        rate = estimate_consumption_rate([(8.0, 1.0)])
        assert rate == pytest.approx(8.0)

    def test_promedio_multiples_lecturas(self):
        """(4L en 0.5h) + (4L en 0.5h) → 8.0 L/h promedio."""
        rate = estimate_consumption_rate([(4.0, 0.5), (4.0, 0.5)])
        assert rate == pytest.approx(8.0)

    def test_lista_vacia_lanza_error(self):
        with pytest.raises(ValueError, match="al menos una lectura"):
            estimate_consumption_rate([])

    def test_elapsed_cero_se_ignora(self):
        """Lecturas con elapsed_hours=0 se omiten sin error."""
        rate = estimate_consumption_rate([(8.0, 0.0), (6.0, 1.0)])
        assert rate == pytest.approx(6.0)

    def test_combustible_negativo_lanza_error(self):
        with pytest.raises(ValueError, match="fuel_liters debe ser >= 0"):
            estimate_consumption_rate([(-1.0, 1.0)])

    def test_rate_minimo_garantizado(self):
        """Si todas las lecturas tienen elapsed=0 retorna MIN_CONSUMPTION_RATE."""
        rate = estimate_consumption_rate([(5.0, 0.0), (3.0, 0.0)])
        assert rate == MIN_CONSUMPTION_RATE
