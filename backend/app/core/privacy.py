"""
Utilidades de privacidad para enmascarado de datos sensibles.
Regla de oro #5 de CLAUDE.md: todo endpoint que devuelva device_id
debe pasar por mask_device_id() si el rol es 'user'.
"""

import re


def mask_device_id(device_id: str, role: str) -> str:
    """
    Enmascara el segmento central del device_id para usuarios no-admin.

    Formato esperado: DEV-XXXX-YYYY
    - admin → DEV-A3X7-XC54  (sin cambios)
    - user  → DEV-****-XC54  (segmento central reemplazado por ****)

    Si el device_id no coincide con el formato esperado, los roles
    no-admin reciben '***' como valor por seguridad.

    Args:
        device_id: identificador del dispositivo IoT.
        role: rol del usuario autenticado ('admin' | 'user').

    Returns:
        device_id original para admin, enmascarado para user.
    """
    if role == "admin":
        return device_id

    # Patrón: DEV-[segmento]-[segmento]
    pattern = r"^(DEV-)([A-Z0-9]+)(-.+)$"
    match = re.match(pattern, device_id)

    if not match:
        # Formato desconocido — ocultar completamente para no-admin
        return "***"

    prefix = match.group(1)       # "DEV-"
    suffix = match.group(3)       # "-XC54"
    masked = "*" * len(match.group(2))  # "****"

    return f"{prefix}{masked}{suffix}"
