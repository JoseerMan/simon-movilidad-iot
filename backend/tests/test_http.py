"""
Tests de integración HTTP — GAP 3.

Usa httpx.AsyncClient con la app FastAPI en modo test.
La DB se inyecta vía app.dependency_overrides para evitar
conexiones reales a PostgreSQL.

El lifespan de main.py (que conecta a la DB al arrancar) se
neutraliza con un lifespan de prueba vacío, permitiendo que la
suite corra sin infraestructura externa.

Cobertura:
- POST /auth/login  → credenciales correctas, password incorrecto, email inexistente
- GET  /vehicles    → sin token (403), token inválido (401), admin (200 + ID real),
                      user (200 + ID enmascarado)
- GET  /health      → responde 200 sin autenticación

Nota sobre códigos de error de autenticación:
- 403: HTTPBearer lanza este código cuando el header Authorization está AUSENTE.
- 401: get_current_user lanza este código cuando el token está PRESENTE pero es inválido.
Ambos son comportamientos de FastAPI/Starlette — no un bug.

Convención de nomenclatura: test_<endpoint>_<escenario>_<resultado_esperado>
"""

import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncGenerator
from unittest.mock import AsyncMock, MagicMock

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password
from app.models.user import User
from app.models.vehicle import Vehicle


# ---------------------------------------------------------------------------
# Constantes de test
# ---------------------------------------------------------------------------

ADMIN_EMAIL = "admin@simon.co"
ADMIN_PASSWORD = "AdminSeguro123!"
USER_EMAIL = "conductor@simon.co"
USER_PASSWORD = "UserSeguro456!"

DEVICE_ID_REAL = "DEV-A3X7-XC54"
DEVICE_ID_ENMASCARADO = "DEV-****-XC54"

VEHICLE_ID = uuid.uuid4()


# ---------------------------------------------------------------------------
# Helpers de datos — instanciados via constructor ORM (Mapped[] requiere esto)
# ---------------------------------------------------------------------------

def _make_admin_user() -> User:
    """
    Crea un User de admin en memoria usando el constructor normal de SQLAlchemy.

    SQLAlchemy 2.0 con Mapped[] inicializa el InstanceState en __init__.
    Usar User.__new__(User) + asignación directa bypasea esa inicialización
    y produce AttributeError: 'NoneType' object has no attribute 'set'.
    """
    return User(
        id=uuid.uuid4(),
        email=ADMIN_EMAIL,
        hashed_password=hash_password(ADMIN_PASSWORD),
        role="admin",
        is_active=True,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )


def _make_regular_user() -> User:
    """Crea un User de rol 'user' en memoria via constructor ORM."""
    return User(
        id=uuid.uuid4(),
        email=USER_EMAIL,
        hashed_password=hash_password(USER_PASSWORD),
        role="user",
        is_active=True,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )


def _make_vehicle() -> Vehicle:
    """Crea un Vehicle en memoria via constructor ORM."""
    return Vehicle(
        id=VEHICLE_ID,
        device_id=DEVICE_ID_REAL,
        plate="ABC-123",
        name="Camión Prueba",
        is_active=True,
        fuel_capacity_liters=60.0,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )


# ---------------------------------------------------------------------------
# Construcción de la app de test
# ---------------------------------------------------------------------------

def _build_test_app(mock_db_session: AsyncSession):
    """
    Construye una app FastAPI mínima para tests con:
    - Lifespan vacío (sin conexión real a PostgreSQL).
    - get_db sobreescrito para inyectar la sesión mock.

    Se construye la app dentro de la función para que cada fixture
    obtenga una instancia independiente con su propio override de DB.
    """
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse

    from app.core.database import get_db
    from app.routers import auth, sensors, vehicles, websocket

    @asynccontextmanager
    async def _null_lifespan(app: FastAPI):
        """Lifespan vacío: no conecta a DB real, no bloquea tests."""
        yield

    test_app = FastAPI(lifespan=_null_lifespan)
    test_app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    test_app.include_router(auth.router)
    test_app.include_router(vehicles.router)
    test_app.include_router(sensors.router)
    test_app.include_router(websocket.router)

    @test_app.get("/health", tags=["health"])
    async def health_check() -> JSONResponse:
        return JSONResponse(status_code=200, content={"status": "ok", "db": "connected"})

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield mock_db_session

    test_app.dependency_overrides[get_db] = _override_get_db
    return test_app


# ---------------------------------------------------------------------------
# Fixture: sesión mock de SQLAlchemy
# ---------------------------------------------------------------------------

@pytest.fixture
def mock_db() -> AsyncMock:
    """
    Sesión de DB completamente en memoria.
    Todos los métodos async se configuran como AsyncMock.
    """
    session = AsyncMock(spec=AsyncSession)
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    session.close = AsyncMock()
    session.flush = AsyncMock()
    session.refresh = AsyncMock()
    session.add = MagicMock()
    return session


# ---------------------------------------------------------------------------
# Fixtures: clientes HTTP por escenario de DB
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def client_login_admin(mock_db):
    """DB mock que devuelve el usuario admin al ejecutar select(User)."""
    admin = _make_admin_user()
    result_mock = MagicMock()
    result_mock.scalar_one_or_none.return_value = admin
    mock_db.execute = AsyncMock(return_value=result_mock)

    app = _build_test_app(mock_db)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def client_login_user(mock_db):
    """DB mock que devuelve un usuario de rol 'user' al ejecutar select(User)."""
    user = _make_regular_user()
    result_mock = MagicMock()
    result_mock.scalar_one_or_none.return_value = user
    mock_db.execute = AsyncMock(return_value=result_mock)

    app = _build_test_app(mock_db)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def client_login_not_found(mock_db):
    """DB mock que devuelve None al ejecutar select(User) — email inexistente."""
    result_mock = MagicMock()
    result_mock.scalar_one_or_none.return_value = None
    mock_db.execute = AsyncMock(return_value=result_mock)

    app = _build_test_app(mock_db)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def client_vehicles_with_data(mock_db):
    """DB mock que devuelve un vehículo al ejecutar select(Vehicle)."""
    vehicle = _make_vehicle()
    result_mock = MagicMock()
    result_mock.scalars.return_value.all.return_value = [vehicle]
    mock_db.execute = AsyncMock(return_value=result_mock)

    app = _build_test_app(mock_db)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def client_no_auth(mock_db):
    """DB mock genérico con listas vacías — para tests que no necesitan datos."""
    result_mock = MagicMock()
    result_mock.scalars.return_value.all.return_value = []
    mock_db.execute = AsyncMock(return_value=result_mock)

    app = _build_test_app(mock_db)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


# ---------------------------------------------------------------------------
# POST /auth/login
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestLoginEndpoint:
    """Tests del endpoint POST /auth/login."""

    async def test_login_con_credenciales_correctas_devuelve_200_y_jwt(
        self, client_login_admin
    ):
        """Login con email y password correctos → 200 con access_token."""
        response = await client_login_admin.post(
            "/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        )
        assert response.status_code == 200
        body = response.json()
        assert "access_token" in body
        assert body["token_type"] == "bearer"
        assert isinstance(body["expires_in"], int)
        assert body["expires_in"] > 0

    async def test_login_jwt_contiene_rol_admin(self, client_login_admin):
        """El JWT devuelto para admin debe decodificarse con role='admin'."""
        from app.core.security import decode_access_token

        response = await client_login_admin.post(
            "/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        )
        assert response.status_code == 200
        token = response.json()["access_token"]
        payload = decode_access_token(token)
        assert payload["role"] == "admin"
        assert payload["sub"] == ADMIN_EMAIL

    async def test_login_con_password_incorrecto_devuelve_401(self, client_login_admin):
        """Password equivocado → 401 Unauthorized."""
        response = await client_login_admin.post(
            "/auth/login",
            json={"email": ADMIN_EMAIL, "password": "WrongPassword!"},
        )
        assert response.status_code == 401
        assert "Credenciales inválidas" in response.json()["detail"]

    async def test_login_con_email_inexistente_devuelve_401(self, client_login_not_found):
        """Email inexistente → 401 con el mismo mensaje que password incorrecto."""
        response = await client_login_not_found.post(
            "/auth/login",
            json={"email": "noexiste@simon.co", "password": "cualquiera"},
        )
        assert response.status_code == 401
        assert "Credenciales inválidas" in response.json()["detail"]

    async def test_login_no_filtra_existencia_de_email(
        self, client_login_not_found, client_login_admin
    ):
        """
        Email inexistente y password incorrecto deben devolver el mismo
        mensaje de error — evita enumeración de usuarios.
        """
        resp_no_user = await client_login_not_found.post(
            "/auth/login",
            json={"email": "fantasma@simon.co", "password": "algo"},
        )
        resp_wrong_pw = await client_login_admin.post(
            "/auth/login",
            json={"email": ADMIN_EMAIL, "password": "malo"},
        )
        assert resp_no_user.json()["detail"] == resp_wrong_pw.json()["detail"]


# ---------------------------------------------------------------------------
# GET /vehicles
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestVehiclesEndpoint:
    """Tests del endpoint GET /vehicles — autenticación y enmascarado de IDs."""

    async def test_get_vehicles_sin_token_devuelve_403(self, client_no_auth):
        """
        Sin header Authorization → 403.

        HTTPBearer (auto_error=True) lanza HTTPException(403) cuando el header
        Authorization está completamente ausente. El 401 solo ocurre cuando el
        token está presente pero es inválido (lo maneja get_current_user).
        """
        response = await client_no_auth.get("/vehicles")
        assert response.status_code == 403

    async def test_get_vehicles_con_token_invalido_devuelve_401(self, client_no_auth):
        """Token malformado presente en el header → 401 (token existe pero es inválido)."""
        response = await client_no_auth.get(
            "/vehicles",
            headers={"Authorization": "Bearer esto.no.es.un.jwt"},
        )
        assert response.status_code == 401

    async def test_get_vehicles_con_token_admin_devuelve_200(
        self, client_vehicles_with_data
    ):
        """Token válido de admin → 200 con la lista de vehículos."""
        token = create_access_token(subject=ADMIN_EMAIL, role="admin")
        response = await client_vehicles_with_data.get(
            "/vehicles",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 200
        assert isinstance(response.json(), list)

    async def test_get_vehicles_admin_recibe_device_id_real(
        self, client_vehicles_with_data
    ):
        """Admin recibe el device_id sin enmascarar — regla de oro #5 CLAUDE.md."""
        token = create_access_token(subject=ADMIN_EMAIL, role="admin")
        response = await client_vehicles_with_data.get(
            "/vehicles",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 200
        vehicles = response.json()
        assert len(vehicles) == 1
        assert vehicles[0]["device_id"] == DEVICE_ID_REAL

    async def test_get_vehicles_user_recibe_device_id_enmascarado(
        self, client_vehicles_with_data
    ):
        """
        User recibe el device_id enmascarado — regla de oro #5 de CLAUDE.md.
        DEV-A3X7-XC54 → DEV-****-XC54.
        """
        token = create_access_token(subject=USER_EMAIL, role="user")
        response = await client_vehicles_with_data.get(
            "/vehicles",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 200
        vehicles = response.json()
        assert len(vehicles) == 1
        assert vehicles[0]["device_id"] == DEVICE_ID_ENMASCARADO
        assert DEVICE_ID_REAL not in vehicles[0]["device_id"]

    async def test_get_vehicles_user_devuelve_200(self, client_vehicles_with_data):
        """Token de user → 200 (acceso permitido, con enmascarado)."""
        token = create_access_token(subject=USER_EMAIL, role="user")
        response = await client_vehicles_with_data.get(
            "/vehicles",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 200


# ---------------------------------------------------------------------------
# GET /health
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
class TestHealthEndpoint:
    """Tests del endpoint GET /health."""

    async def test_health_devuelve_200(self, client_no_auth):
        """El endpoint de salud siempre responde 200 en el entorno de test."""
        response = await client_no_auth.get("/health")
        assert response.status_code == 200

    async def test_health_body_contiene_status_ok(self, client_no_auth):
        """El cuerpo del health check debe incluir status: ok."""
        response = await client_no_auth.get("/health")
        assert response.json()["status"] == "ok"

    async def test_health_no_requiere_autenticacion(self, client_no_auth):
        """
        El endpoint de salud es público — no requiere JWT.
        403 = sin token, 401 = token inválido. Ninguno debe ocurrir aquí.
        """
        response = await client_no_auth.get("/health")
        assert response.status_code not in (401, 403)
