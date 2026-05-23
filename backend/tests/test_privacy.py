"""
Tests unitarios para mask_device_id() en core/privacy.py.

Regla de oro #5 de CLAUDE.md: todo endpoint que devuelva device_id
debe pasar por mask_device_id() si el rol del usuario es 'user'.

Todos los tests son síncronos y sin dependencias externas.
"""

import pytest

from app.core.privacy import mask_device_id


# ---------------------------------------------------------------------------
# Comportamiento para rol admin
# ---------------------------------------------------------------------------

class TestAdminRole:
    """El admin recibe siempre el device_id original, sin ningún cambio."""

    def test_admin_recibe_id_real_sin_cambios(self):
        """Admin ve el device_id completo y sin modificaciones."""
        device_id = "DEV-A3X7-XC54"
        result = mask_device_id(device_id, role="admin")
        assert result == "DEV-A3X7-XC54"

    def test_admin_segmento_largo_sin_cambios(self):
        """Admin ve IDs con segmentos largos sin enmascarar."""
        device_id = "DEV-A3X7B2C9-XC54"
        result = mask_device_id(device_id, role="admin")
        assert result == "DEV-A3X7B2C9-XC54"

    def test_admin_formato_desconocido_devuelve_id_original(self):
        """Admin recibe el ID original incluso si el formato es desconocido."""
        device_id = "SENSOR-INVALIDO"
        result = mask_device_id(device_id, role="admin")
        assert result == "SENSOR-INVALIDO"

    def test_admin_cadena_vacia_devuelve_cadena_vacia(self):
        """Admin recibe cadena vacía si el input es vacío (sin lanzar error)."""
        result = mask_device_id("", role="admin")
        assert result == ""


# ---------------------------------------------------------------------------
# Comportamiento para rol user — formato estándar
# ---------------------------------------------------------------------------

class TestUserRoleFormatoEstandar:
    """
    Para formato DEV-XXXX-YYYY (segmento central de 4 caracteres):
    user recibe DEV-****-YYYY.
    """

    def test_user_formato_estandar_4_chars(self):
        """DEV-A3X7-XC54 → DEV-****-XC54 para rol user."""
        result = mask_device_id("DEV-A3X7-XC54", role="user")
        assert result == "DEV-****-XC54"

    def test_user_formato_estandar_prefijo_preservado(self):
        """El prefijo DEV- siempre se conserva en el resultado."""
        result = mask_device_id("DEV-B9Z2-KL31", role="user")
        assert result.startswith("DEV-")

    def test_user_formato_estandar_sufijo_preservado(self):
        """El sufijo (último segmento) siempre se conserva en el resultado."""
        result = mask_device_id("DEV-B9Z2-KL31", role="user")
        assert result.endswith("-KL31")

    def test_user_formato_estandar_mascara_correcta(self):
        """El segmento central de 4 chars se reemplaza por exactamente 4 asteriscos."""
        result = mask_device_id("DEV-A3X7-XC54", role="user")
        # Formato esperado: DEV-****-XC54
        partes = result.split("-")
        assert partes[1] == "****"

    def test_user_id_real_flota_bogota(self):
        """Caso real de flota urbana — ID de dispositivo de ejemplo en AGENTS.md."""
        result = mask_device_id("DEV-A3X7-XC54", role="user")
        assert result == "DEV-****-XC54"


# ---------------------------------------------------------------------------
# Comportamiento para rol user — segmento largo
# ---------------------------------------------------------------------------

class TestUserRoleSegmentoLargo:
    """
    Para formato DEV-XXXXXXXX-YYYY (segmento central de N caracteres):
    user recibe DEV-[N asteriscos]-YYYY.
    """

    def test_user_segmento_largo_8_chars(self):
        """DEV-A3X7B2C9-XC54 → DEV-********-XC54 para rol user."""
        result = mask_device_id("DEV-A3X7B2C9-XC54", role="user")
        assert result == "DEV-********-XC54"

    def test_user_mascara_longitud_igual_al_segmento_original(self):
        """El número de asteriscos debe coincidir exactamente con la longitud del segmento."""
        device_id = "DEV-ABCDEFGH-ZZZZ"   # segmento = 8 chars
        result = mask_device_id(device_id, role="user")
        segmento_enmascarado = result.split("-")[1]
        assert len(segmento_enmascarado) == 8
        assert segmento_enmascarado == "*" * 8

    def test_user_segmento_1_char(self):
        """Segmento de un solo carácter → un solo asterisco."""
        result = mask_device_id("DEV-X-ABCD", role="user")
        assert result == "DEV-*-ABCD"

    def test_user_segmento_12_chars(self):
        """Segmento de 12 chars → doce asteriscos."""
        result = mask_device_id("DEV-ABCDEF123456-YY", role="user")
        segmento = result.split("-")[1]
        assert segmento == "*" * 12


# ---------------------------------------------------------------------------
# Comportamiento para rol user — formato desconocido
# ---------------------------------------------------------------------------

class TestUserRoleFormatoDesconocido:
    """
    Si el device_id no sigue el patrón DEV-XXXX-YYYY,
    user recibe '***' como valor por seguridad (fallo seguro).
    """

    def test_user_formato_desconocido_devuelve_tres_asteriscos(self):
        """Formato no reconocido → '***' para user."""
        result = mask_device_id("SENSOR-INVALIDO", role="user")
        assert result == "***"

    def test_user_cadena_vacia_devuelve_tres_asteriscos(self):
        """Cadena vacía → '***' para user (no puede coincidir con patrón)."""
        result = mask_device_id("", role="user")
        assert result == "***"

    def test_user_formato_sin_guiones_devuelve_tres_asteriscos(self):
        """ID sin guiones → '***' para user."""
        result = mask_device_id("DEVABCXYZ", role="user")
        assert result == "***"

    def test_user_formato_solo_dos_segmentos_devuelve_tres_asteriscos(self):
        """Formato DEV-XXXX sin tercer segmento → '***' para user."""
        result = mask_device_id("DEV-A3X7", role="user")
        assert result == "***"

    def test_user_prefijo_incorrecto_devuelve_tres_asteriscos(self):
        """Prefijo distinto de DEV- → '***' para user."""
        result = mask_device_id("SEN-A3X7-XC54", role="user")
        assert result == "***"

    def test_user_segmento_con_minusculas_devuelve_tres_asteriscos(self):
        """Segmento central con minúsculas no coincide con [A-Z0-9]+ → '***'."""
        result = mask_device_id("DEV-a3x7-XC54", role="user")
        assert result == "***"


# ---------------------------------------------------------------------------
# Consistencia entre roles
# ---------------------------------------------------------------------------

class TestConsistenciaEntreRoles:
    """Verifica que el enmascarado es consistente y determinista."""

    def test_mismo_id_admin_vs_user_difieren(self):
        """Admin y user reciben valores distintos para el mismo device_id."""
        device_id = "DEV-A3X7-XC54"
        admin_result = mask_device_id(device_id, role="admin")
        user_result = mask_device_id(device_id, role="user")
        assert admin_result != user_result

    def test_mascara_es_determinista(self):
        """Dos llamadas con los mismos args devuelven el mismo resultado."""
        device_id = "DEV-A3X7-XC54"
        r1 = mask_device_id(device_id, role="user")
        r2 = mask_device_id(device_id, role="user")
        assert r1 == r2

    def test_id_original_no_se_revela_en_mascara(self):
        """El segmento real no debe aparecer en la versión enmascarada."""
        device_id = "DEV-A3X7-XC54"
        result = mask_device_id(device_id, role="user")
        assert "A3X7" not in result
