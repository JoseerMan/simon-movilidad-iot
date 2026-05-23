"""
Dependencias FastAPI reutilizables para autenticación y autorización.
Inyectadas via Depends() en los routers — nunca lógica de negocio aquí.
"""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import decode_access_token

# Extrae el token Bearer del header Authorization
bearer_scheme = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> dict:
    """
    Extrae el JWT del header Authorization y devuelve el payload validado.

    Es la primera línea de defensa en cada endpoint protegido: si el token
    falta, expiró o fue alterado, el request se corta aquí con 401 antes de
    tocar la DB o cualquier lógica de negocio.
    """
    token = credentials.credentials
    try:
        payload = decode_access_token(token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload


def require_admin(
    current_user: dict = Depends(get_current_user),
) -> dict:
    """Lanza 403 si el usuario autenticado no tiene rol 'admin'."""
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol admin para este recurso",
        )
    return current_user
