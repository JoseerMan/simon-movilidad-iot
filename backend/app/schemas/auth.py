"""
Schemas Pydantic para autenticación.
Entrada y salida de los endpoints /auth/*.
"""

from pydantic import BaseModel, EmailStr, field_validator


class LoginRequest(BaseModel):
    """Credenciales enviadas por el cliente para hacer login."""

    email: EmailStr
    password: str

    @field_validator("password")
    @classmethod
    def password_not_empty(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("La contraseña no puede estar vacía")
        return v


class TokenResponse(BaseModel):
    """Respuesta del endpoint de login con el JWT."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int  # segundos


class UserPublic(BaseModel):
    """Datos públicos del usuario autenticado (sin contraseña)."""

    email: str
    role: str
