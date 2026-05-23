"""
env.py de Alembic — configuración async para SQLAlchemy 2.x + asyncpg.
Importa todos los modelos para que Alembic detecte los cambios de esquema.
"""

import asyncio
import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine

# Importar Base y todos los modelos para que Alembic los detecte
from app.core.database import Base
from app.models import vehicle  # noqa: F401
from app.models import user     # noqa: F401
from app.models import sensor_data  # noqa: F401

# Config de Alembic
config = context.config

# Configurar logging desde alembic.ini
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Metadata objetivo para autogenerar migraciones
target_metadata = Base.metadata


def get_url() -> str:
    """Lee DATABASE_URL del entorno, con fallback al valor de alembic.ini."""
    return os.environ.get("DATABASE_URL", config.get_main_option("sqlalchemy.url"))


def run_migrations_offline() -> None:
    """Ejecuta migraciones en modo offline (sin conexión real a la DB)."""
    url = get_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Ejecuta migraciones en modo online con engine async."""
    connectable = create_async_engine(get_url(), echo=False)
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
