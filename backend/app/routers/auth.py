"""
Router de autenticación — POST /auth/login, GET /auth/me.
El hash y JWT se delegan a security.py; aquí solo se orquesta el flujo.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.security import create_access_token, verify_password
from app.models.user import User
from app.schemas.auth import LoginRequest, TokenResponse, UserPublic

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse, status_code=status.HTTP_200_OK)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """
    Autentica al usuario y devuelve un JWT.

    El mismo mensaje de error para email inexistente y contraseña incorrecta —
    dar mensajes distintos permitiría enumerar qué emails están registrados.
    """
    result = await db.execute(select(User).where(User.email == body.email))
    user: User | None = result.scalar_one_or_none()

    if user is None or not verify_password(body.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales inválidas",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Usuario inactivo",
        )

    token = create_access_token(subject=user.email, role=user.role)
    logger.info(f"Login exitoso: {user.email} (role={user.role})")

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=settings.jwt_expire_minutes * 60,
    )


@router.get("/me", response_model=UserPublic)
async def get_me(
    current_user: dict = Depends(get_current_user),
) -> UserPublic:
    """
    Devuelve email y rol del usuario autenticado.
    Requiere JWT válido en Authorization: Bearer <token>.
    """
    return UserPublic(
        email=current_user["sub"],
        role=current_user["role"],
    )
