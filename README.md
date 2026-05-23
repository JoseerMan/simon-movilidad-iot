# Simón Movilidad — IoT Fleet Monitor

Sistema de monitoreo IoT para flotas vehiculares desarrollado como prueba técnica para **Simón Movilidad**.
Permite ingestión de datos de sensores GPS/combustible/temperatura, visualización en tiempo real sobre mapa y alertas predictivas de autonomía de combustible.

---

## Stack

| Capa       | Tecnología                              |
|------------|-----------------------------------------|
| Backend    | Python 3.12 · FastAPI · asyncpg         |
| Base datos | PostgreSQL 16                           |
| Cache / WS | Redis 7 (broker WebSockets)             |
| Frontend   | Next.js 14 (App Router) · TypeScript    |
| Mapas      | MapLibre GL JS                          |
| Gráficos   | Recharts                                |
| Mobile     | React Native · Expo                     |
| Infra      | Docker Compose                          |

---

## Servicios y puertos

| Contenedor       | Puerto host | Descripción                          |
|------------------|-------------|--------------------------------------|
| `simon_db`       | **5433**    | PostgreSQL 16 (mapeado desde 5432)   |
| `simon_redis`    | 6379        | Redis 7                              |
| `simon_backend`  | **8000**    | FastAPI · Swagger en `/docs`         |
| `simon_frontend` | **3000**    | Next.js dashboard web                |

> **Nota Windows:** PostgreSQL expone el puerto **5433** en el host (no 5432) para evitar conflictos con instalaciones locales de Postgres.

---

## Inicio rápido

```bash
git clone https://github.com/JoseerMan/simon-movilidad-iot
cd simon-movilidad-iot-gps

cp .env.example .env          # sin cambios funciona en local

docker compose up --build     # levanta los 4 servicios

# en otra terminal, con los contenedores corriendo:
docker compose exec backend alembic upgrade head
```

El frontend queda disponible en **http://localhost:3000**  
El backend en **http://localhost:8000** · Swagger en **http://localhost:8000/docs**

Guía de despliegue completa → [SETUP.md](SETUP.md)

---

## Credenciales de prueba

| Email             | Contraseña  | Rol   | Acceso                                             |
|-------------------|-------------|-------|----------------------------------------------------|
| `admin@simon.co`  | `Admin1234!`| admin | Alertas predictivas · device IDs reales · todos los vehículos |
| `user@simon.co`   | `User1234!` | user  | Flota asignada · device IDs enmascarados · sin panel de alertas |

Los usuarios se insertan automáticamente al ejecutar `alembic upgrade head`.

---

## API principal

| Método | Ruta                  | Auth     | Descripción                          |
|--------|-----------------------|----------|--------------------------------------|
| POST   | `/auth/login`         | —        | Obtener JWT                          |
| GET    | `/auth/me`            | Bearer   | Datos del usuario actual             |
| GET    | `/vehicles`           | Bearer   | Listar vehículos                     |
| POST   | `/vehicles`           | admin    | Crear vehículo                       |
| GET    | `/vehicles/{id}`      | Bearer   | Detalle de vehículo                  |
| POST   | `/sensors/ingest`     | Bearer   | Ingestar lectura IoT                 |
| WS     | `/ws/fleet`           | Bearer   | Stream en tiempo real                |
| GET    | `/health`             | —        | Estado del backend                   |

Respuestas de `/health`:

```json
// 200 — backend y DB operativos
{"status": "ok", "db": "connected"}

// 503 — DB no disponible o sin respuesta en 2 s
{"status": "degraded", "db": "unreachable"}
```

Documentación interactiva completa en **http://localhost:8000/docs**

---

## Lógica de alertas de combustible

```
autonomia_horas = fuel_level_liters / consumption_rate_lph

autonomia < 1.0h  →  ALERTA CRÍTICA     (rojo)
autonomia < 2.0h  →  ALERTA PREVENTIVA  (amarillo)
autonomia ≥ 2.0h  →  NORMAL             (verde)
```

Solo visible para rol `admin`. Los eventos se emiten vía WebSocket a todos los clientes conectados.

---

## Privacidad de device IDs

```
Rol admin:  DEV-A3X7-XC54   (sin cambios)
Rol user:   DEV-****-XC54   (segmento central enmascarado)
```

---

## Decisiones de arquitectura

- **FastAPI sobre Go/C#:** productividad en 3 días, WebSockets nativos sin librerías adicionales, ecosistema async maduro con soporte directo para PostgreSQL y Redis.
- **JWT manual:** requisito explícito de la prueba — la validación de claims vive íntegramente en `security.py` sin delegar en librerías externas de validación.
- **IndexedDB sobre localStorage:** mayor capacidad de almacenamiento, API async no bloqueante, soporte nativo de datos estructurados sin serialización manual.
- **Redis como broker:** desacopla la gestión de WebSockets del proceso FastAPI, permitiendo escalar workers horizontalmente sin perder mensajes en tránsito.

Decisiones completas con trade-offs → [DESIGN.md](DESIGN.md)

---

## Documentación adicional

- [SETUP.md](SETUP.md) — guía de despliegue local paso a paso
- [DESIGN.md](DESIGN.md) — sistema de diseño visual y decisiones de arquitectura
