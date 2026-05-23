"""
Lógica JWT exclusivamente manual usando PyJWT para encode/decode.

Validación manual: verificamos firma, expiración y claims sin delegar
en librerías externas — si hay un fallo de seguridad, está en estas
~60 líneas y no hay donde esconderse. Librerías como python-jose abstraen
demasiado y dificultan auditar qué se valida exactamente.

Hash de contraseñas con hashlib + secrets (PBKDF2-SHA256).
No se usa bcrypt para mantener dependencias mínimas aprobadas.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt

from app.core.config import settings


# ---------------------------------------------------------------------------
# Hash de contraseñas — PBKDF2-HMAC-SHA256
# ---------------------------------------------------------------------------

def hash_password(plain_password: str) -> str:
    """Retorna 'salt$hash' en hex. PBKDF2-SHA256, 260k iteraciones."""
    salt = secrets.token_hex(32)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations=260_000,
    )
    return f"{salt}${dk.hex()}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Comparación de tiempo constante contra el hash almacenado — evita timing attacks."""
    try:
        salt, stored_hash = hashed_password.split("$", 1)
    except ValueError:
        return False

    dk = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations=260_000,
    )
    return hmac.compare_digest(dk.hex(), stored_hash)


# ---------------------------------------------------------------------------
# JWT — encode / decode manual
# ---------------------------------------------------------------------------

def create_access_token(subject: str, role: str) -> str:
    """
    Genera un JWT de acceso — funciona como una credencial con fecha de vencimiento.

    El token incluye quién es el usuario (sub), qué puede ver (role) y cuándo
    caduca (exp). Una vez firmado con JWT_SECRET_KEY, el backend puede verificar
    que nadie lo alteró sin necesidad de consultar la DB en cada request.
    """
    now = datetime.now(tz=timezone.utc)
    expire = now + timedelta(minutes=settings.jwt_expire_minutes)

    payload: dict = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }

    token: str = jwt.encode(
        payload,
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return token


def decode_access_token(token: str) -> dict:
    """
    Decodifica y valida un JWT de acceso.

    Validación manual en tres capas:
    1. Firma: PyJWT verifica que el token no fue alterado con JWT_SECRET_KEY.
    2. Expiración: si exp ya pasó, el token no sirve aunque la firma sea válida.
    3. Claims obligatorios: sub y role deben estar presentes y ser valores conocidos.

    Si falla cualquier capa lanza ValueError — el router lo convierte en 401.
    """
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"verify_exp": True},
        )
    except jwt.ExpiredSignatureError:
        raise ValueError("Token expirado")
    except jwt.InvalidTokenError as exc:
        raise ValueError(f"Token inválido: {exc}")

    # Validación manual de claims obligatorios
    if "sub" not in payload:
        raise ValueError("Token sin claim 'sub'")
    if "role" not in payload:
        raise ValueError("Token sin claim 'role'")
    if payload["role"] not in ("admin", "user"):
        raise ValueError(f"Rol desconocido: {payload['role']}")

    return payload
