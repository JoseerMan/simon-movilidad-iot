"""
Tests de autenticación y lógica JWT.
Cubre security.py (lógica crítica) sin levantar la DB.
"""

import time

import pytest

from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


# ---------------------------------------------------------------------------
# Hash de contraseñas
# ---------------------------------------------------------------------------

def test_hash_password_produces_different_hashes():
    """Dos hashes de la misma contraseña deben ser distintos (salt aleatorio)."""
    h1 = hash_password("MiPassword123")
    h2 = hash_password("MiPassword123")
    assert h1 != h2


def test_verify_password_correct():
    plain = "Admin1234!"
    hashed = hash_password(plain)
    assert verify_password(plain, hashed) is True


def test_verify_password_wrong():
    hashed = hash_password("CorrectPassword")
    assert verify_password("WrongPassword", hashed) is False


def test_verify_password_invalid_hash_format():
    """Un hash mal formado debe devolver False sin lanzar excepción."""
    assert verify_password("cualquier", "hashmalformado") is False


# ---------------------------------------------------------------------------
# JWT encode / decode — casos existentes
# ---------------------------------------------------------------------------

def test_create_and_decode_token():
    token = create_access_token(subject="test@simon.co", role="admin")
    payload = decode_access_token(token)
    assert payload["sub"] == "test@simon.co"
    assert payload["role"] == "admin"


def test_decode_token_user_role():
    token = create_access_token(subject="user@simon.co", role="user")
    payload = decode_access_token(token)
    assert payload["role"] == "user"


def test_decode_invalid_token_raises():
    with pytest.raises(ValueError, match="Token inválido"):
        decode_access_token("esto.no.es.un.jwt")


def test_decode_tampered_token_raises():
    token = create_access_token(subject="a@b.co", role="admin")
    tampered = token[:-5] + "XXXXX"
    with pytest.raises(ValueError):
        decode_access_token(tampered)


# ---------------------------------------------------------------------------
# JWT decode — casos de error faltantes (GAP 2)
# ---------------------------------------------------------------------------

class TestDecodeTokenCasosDeError:
    """
    Cubre las ramas de validación manual de decode_access_token
    que el suite original no ejercía.
    """

    def test_token_expirado_lanza_value_error(self):
        """
        Un token con exp en el pasado debe lanzar ValueError con
        el mensaje 'Token expirado' — rama jwt.ExpiredSignatureError.
        """
        import jwt as pyjwt
        from datetime import datetime, timezone
        from app.core.config import settings

        payload = {
            "sub": "expirado@simon.co",
            "role": "user",
            "iat": 1_000_000,   # timestamp fijo en el pasado
            "exp": 1_000_001,   # expirado hace décadas
        }
        token = pyjwt.encode(
            payload,
            settings.jwt_secret_key,
            algorithm=settings.jwt_algorithm,
        )
        with pytest.raises(ValueError, match="Token expirado"):
            decode_access_token(token)

    def test_token_con_rol_invalido_lanza_value_error(self):
        """
        Un token con role='superadmin' debe lanzar ValueError —
        rama de validación manual de claims.
        """
        import jwt as pyjwt
        from datetime import datetime, timedelta, timezone
        from app.core.config import settings

        now = datetime.now(tz=timezone.utc)
        payload = {
            "sub": "hacker@simon.co",
            "role": "superadmin",           # rol no permitido
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        }
        token = pyjwt.encode(
            payload,
            settings.jwt_secret_key,
            algorithm=settings.jwt_algorithm,
        )
        with pytest.raises(ValueError, match="Rol desconocido"):
            decode_access_token(token)

    def test_token_sin_claim_sub_lanza_value_error(self):
        """
        Un token sin el claim 'sub' debe lanzar ValueError —
        rama de validación manual de claims obligatorios.
        """
        import jwt as pyjwt
        from datetime import datetime, timedelta, timezone
        from app.core.config import settings

        now = datetime.now(tz=timezone.utc)
        payload = {
            # 'sub' ausente deliberadamente
            "role": "admin",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        }
        token = pyjwt.encode(
            payload,
            settings.jwt_secret_key,
            algorithm=settings.jwt_algorithm,
        )
        with pytest.raises(ValueError, match="sin claim 'sub'"):
            decode_access_token(token)

    def test_token_sin_claim_role_lanza_value_error(self):
        """
        Un token sin el claim 'role' debe lanzar ValueError —
        rama de validación manual de claims obligatorios.
        """
        import jwt as pyjwt
        from datetime import datetime, timedelta, timezone
        from app.core.config import settings

        now = datetime.now(tz=timezone.utc)
        payload = {
            "sub": "norole@simon.co",
            # 'role' ausente deliberadamente
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=60)).timestamp()),
        }
        token = pyjwt.encode(
            payload,
            settings.jwt_secret_key,
            algorithm=settings.jwt_algorithm,
        )
        with pytest.raises(ValueError, match="sin claim 'role'"):
            decode_access_token(token)
