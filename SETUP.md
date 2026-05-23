# SETUP.md — Guía de despliegue local

---

## Requisitos previos

| Herramienta    | Versión mínima | Notas                              |
|----------------|----------------|------------------------------------|
| Docker Desktop | 4.x            | Con Docker Compose v2 incluido     |
| Git            | cualquiera     |                                    |
| curl / Postman | cualquiera     | Para verificar los endpoints       |

No se necesita Python, Node.js ni PostgreSQL instalados localmente — todo corre en contenedores.

---

## 1. Clonar el repositorio

```bash
git clone https://github.com/JoseerMan/simon-movilidad-iot
cd simon-movilidad-iot
```

---

## 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Para desarrollo local el archivo `.env.example` ya tiene valores funcionales y **no necesita edición**. Las claves sensibles son:

| Variable           | Valor de ejemplo                              | Obligatorio cambiar |
|--------------------|-----------------------------------------------|---------------------|
| `DATABASE_URL`     | `postgresql+asyncpg://simon:simon_pass@db:5432/simon_db` | No (dev) |
| `JWT_SECRET_KEY`   | `cambia_esto_por_un_secreto_de_al_menos_32_caracteres` | **Sí en producción** |
| `JWT_ALGORITHM`    | `HS256`                                       | No                  |
| `JWT_EXPIRE_MINUTES` | `60`                                        | No                  |
| `REDIS_URL`        | `redis://redis:6379/0`                        | No (dev)            |

> **Nunca commitear el archivo `.env`** — está en `.gitignore`.

---

## 3. Levantar los servicios

```bash
docker compose up --build
```

Esto construye las imágenes y levanta cuatro contenedores:

| Contenedor       | Puerto host | Descripción                          |
|------------------|-------------|--------------------------------------|
| `simon_db`       | **5432**    | PostgreSQL 16                        |
| `simon_redis`    | 6379        | Redis 7                              |
| `simon_backend`  | 8000        | FastAPI                              |
| `simon_frontend` | 3000        | Next.js                              |

> **Nota Windows — puerto 5432:** PostgreSQL se expone en el puerto **5432** del host para evitar conflictos con instalaciones locales de PostgreSQL. Si necesitas conectarte con un cliente externo (pgAdmin, DBeaver), usa `localhost:5433`.

El backend espera automáticamente a que la base de datos y Redis estén `healthy` antes de arrancar (healthchecks configurados en `docker-compose.yml`).

---

## 4. Aplicar migraciones de Alembic

Con los contenedores corriendo, abre una **nueva terminal**:

```bash
docker compose exec backend alembic upgrade head
```

Este comando:
- Crea las tablas `vehicles`, `users` y `sensor_data`
- Inserta los dos usuarios de prueba (`admin@simon.co` y `user@simon.co`)

Para verificar que las migraciones se aplicaron correctamente:

```bash
docker compose exec db psql -U simon -d simon_db -c "SELECT email, role FROM users;"
```

Salida esperada:

```
     email      | role
----------------+-------
 admin@simon.co | admin
 user@simon.co  | user
(2 rows)
```

---

## 5. Crear un vehículo de prueba

Los datos de sensores requieren un vehículo existente. Crear uno con la cuenta admin:

**5a. Obtener token admin:**

```bash
curl -s -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "admin@simon.co", "password": "Admin1234!"}' \
  | python -m json.tool
```

Copiar el valor de `access_token`.

**5b. Crear el vehículo (reemplazar `<TOKEN>` con el token obtenido):**

```bash
curl -s -X POST http://localhost:8000/vehicles \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "device_id": "DEV-A3X7-XC54",
    "plate": "ABC-123",
    "name": "Camión de prueba 01",
    "fuel_capacity_liters": 80.0
  }' | python -m json.tool
```

Respuesta esperada: `201 Created` con el UUID del vehículo.

---

## 6. Verificar health del backend

```bash
curl http://localhost:8000/health
```

Respuesta esperada:

```json
{"status": "ok", "db": "connected"}
```

---

## 7. Verificar el frontend

Abrir **http://localhost:3000** en el navegador. Debe mostrarse la pantalla de login.

Credenciales de prueba:

| Email             | Contraseña   | Rol   |
|-------------------|--------------|-------|
| `admin@simon.co`  | `Admin1234!` | admin |
| `user@simon.co`   | `User1234!`  | user  |

---

## 8. Probar ingesta de sensores (opcional)

Con el `vehicle_id` del paso 5 y el token admin:

```bash
curl -s -X POST http://localhost:8000/sensors/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "vehicle_id": "<UUID-DEL-VEHICULO>",
    "latitude": 4.7110,
    "longitude": -74.0721,
    "speed_kmh": 65.0,
    "fuel_level_liters": 12.0,
    "temperature_celsius": 88.0,
    "consumption_rate_lph": 15.0,
    "recorded_at": "2024-01-15T10:30:00Z"
  }' | python -m json.tool
```

Con `fuel_level_liters: 12.0` y `consumption_rate_lph: 15.0` la autonomía calculada es **0.8h** → se genera alerta crítica.

---

## Comandos útiles

```bash
# Ver logs del backend en tiempo real
docker compose logs -f backend

# Ver logs del frontend
docker compose logs -f frontend

# Detener todos los servicios
docker compose down

# Detener y borrar la base de datos (reset completo)
docker compose down -v

# Generar nueva migración después de modificar modelos
docker compose exec backend alembic revision --autogenerate -m "descripcion"

# Revertir la última migración
docker compose exec backend alembic downgrade -1

# Ejecutar tests del backend
docker compose exec backend pytest backend/tests/ -v

# Acceder a la consola de PostgreSQL
docker compose exec db psql -U simon -d simon_db
```

---

## Documentación interactiva de la API

Con el backend corriendo:

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc

---

## Mobile — configuración de entorno

La app mobile lee la URL del backend desde `mobile/.env` a través de la variable
`EXPO_PUBLIC_API_URL`. Este archivo **no se versiona** (está en `.gitignore`).

### Paso 1 — Crear el archivo `.env`

Elige el caso que aplique:

#### Emulador Android (Android Studio / AVD)

`10.0.2.2` es la IP especial que el emulador Android usa para referirse al `localhost` del host.

```bash
cd mobile
cp .env.device .env
# Editar .env y dejar: EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

O crearlo directamente:

```bash
echo 'EXPO_PUBLIC_API_URL=http://10.0.2.2:8000' > mobile/.env
```

#### Celular físico (Android o iOS) en la misma red Wi-Fi

El celular no puede usar `10.0.2.2` — necesita la IP local de tu máquina en la red.

**1. Obtener tu IP local:**

```bash
# Windows
ipconfig
# Buscar "Dirección IPv4" bajo el adaptador Wi-Fi (ej: 192.168.1.5)

# macOS / Linux
ifconfig | grep "inet " | grep -v 127.0.0.1
# Buscar la IP de en0 o wlan0 (ej: 192.168.1.5)
```

**2. Copiar la plantilla y editar la IP:**

```bash
cp mobile/.env.device mobile/.env
# Abrir mobile/.env y reemplazar TU_IP_AQUI con tu IP real:
# EXPO_PUBLIC_API_URL=http://192.168.1.5:8000
```

### Paso 2 — Arrancar Expo con la nueva configuración

```bash
cd mobile
npx expo start --clear
```

El flag `--clear` fuerza a Expo a recargar las variables de entorno desde `.env`.
Sin él, puede usar valores cacheados de una sesión anterior.

### Referencia rápida

| Entorno | Archivo a usar | Valor de `EXPO_PUBLIC_API_URL` |
|---------|---------------|--------------------------------|
| Emulador Android | `mobile/.env` | `http://10.0.2.2:8000` |
| Simulador iOS (macOS) | `mobile/.env` | `http://localhost:8000` |
| Celular físico (Wi-Fi) | `mobile/.env` (copiar de `.env.device`) | `http://<tu-IP-local>:8000` |

> **Nota:** El backend debe estar corriendo y ser accesible en la red.
> Para celular físico, verificar que el firewall del host permite conexiones
> entrantes en el puerto `8000`.

---

## Troubleshooting

**El backend no arranca y dice "connection refused" a PostgreSQL**
→ Esperar a que `simon_db` esté `healthy`. El backend tiene un `depends_on` con healthcheck, pero si se levanta con `up -d` antes de que la DB esté lista puede fallar. Solución: `docker compose restart backend`.

**Puerto 5433 ya en uso (Windows)**
→ Hay otra instancia de PostgreSQL o Docker mapeando ese puerto. Cambiar en `docker-compose.yml`: `"5434:5432"` y actualizar `DATABASE_URL` en `.env`.

**Error "alembic: command not found"**
→ Asegurarse de correr el comando dentro del contenedor: `docker compose exec backend alembic ...`

**La imagen del frontend no muestra cambios tras editar código**
→ El frontend corre en modo producción dentro del contenedor. Para desarrollo con hot-reload hay que levantar Next.js fuera de Docker: `cd frontend && npm install && npm run dev`.

**`docker compose` vs `docker-compose`**
→ El proyecto usa Compose v2 (`docker compose` sin guion). Si tienes instalado solo Compose v1, actualiza Docker Desktop o usa `docker-compose` (con guion) como alternativa.
