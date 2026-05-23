"""
Modelo ORM del usuario.
Representa la tabla `users` en PostgreSQL.
Roles soportados: 'admin' | 'user' (ver AGENTS.md).
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class User(Base):
    """
    Entidad usuario del sistema.

    Campos:
    - id: UUID primario generado por la DB.
    - email: correo único, usado como identificador de login.
    - hashed_password: contraseña hasheada con bcrypt (nunca texto plano).
    - role: 'admin' o 'user' — controla visibilidad de device_id y alertas.
    - is_active: permite deshabilitar usuarios sin borrarlos.
    - created_at / updated_at: timestamps automáticos.
    """

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=func.gen_random_uuid(),
    )
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
        comment="Correo electrónico — identificador de login",
    )
    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        comment="Contraseña hasheada, nunca texto plano",
    )
    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="user",
        server_default="user",
        comment="Rol: 'admin' ve device_ids reales y alertas; 'user' ve datos enmascarados",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
        comment="Usuarios inactivos no pueden autenticarse",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<User email={self.email} role={self.role}>"
