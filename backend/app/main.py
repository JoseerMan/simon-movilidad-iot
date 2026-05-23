"""
Entry point de la aplicación FastAPI.
Configura la app, lifespan y registra todos los routers.
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.database import AsyncSessionLocal, engine
from app.routers import auth, sensors, vehicles, websocket

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Verifica la conexión a la DB al arrancar y libera el engine al cerrar."""
    logger.info("Iniciando Simón Movilidad Backend...")
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT 1"))
        logger.info(f"Conexión a PostgreSQL exitosa: {result.scalar()}")
    yield
    logger.info("Cerrando conexiones...")
    await engine.dispose()


app = FastAPI(
    title="Simón Movilidad IoT API",
    description="API de monitoreo IoT para flotas vehiculares.",
    version="0.2.0",
    lifespan=lifespan,
)

# CORS — permite peticiones desde el frontend en desarrollo
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:5500", # seed-data.html servido con python -m http.server 5500
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routers
app.include_router(auth.router)
app.include_router(vehicles.router)
app.include_router(sensors.router)
app.include_router(websocket.router)


@app.get("/health", tags=["health"])
async def health_check() -> JSONResponse:
    """Endpoint de salud: verifica conectividad real con PostgreSQL.

    Retorna 200 si la DB responde, 503 si está caída o tarda más de 2 s.
    """
    try:
        async with AsyncSessionLocal() as session:
            await asyncio.wait_for(
                session.execute(text("SELECT 1")),
                timeout=2.0,
            )
        return JSONResponse(status_code=200, content={"status": "ok", "db": "connected"})
    except Exception as exc:
        logger.warning("Health check: DB no disponible — %s", exc)
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "db": "unreachable"},
        )
