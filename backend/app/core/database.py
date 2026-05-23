"""
Conexión async a PostgreSQL mediante SQLAlchemy + asyncpg.
Provee el engine, la SessionLocal y el Base declarativo para los modelos.
"""

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

# Engine async — pool_pre_ping valida la conexión antes de usarla
engine = create_async_engine(
    settings.database_url,
    echo=False,          # Cambiar a True para debug de queries en desarrollo
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

# Fábrica de sesiones async
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


class Base(DeclarativeBase):
    """Clase base declarativa para todos los modelos ORM del proyecto."""
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """
    Dependencia FastAPI que provee una sesión de DB por request.
    Garantiza cierre de sesión incluso si ocurre una excepción.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
