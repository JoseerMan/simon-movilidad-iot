# DESIGN.md — Elección de stack y decisiones técnicas

---

## Elección de stack

### ¿Por qué Python + FastAPI y no Go o C#?

La prueba tiene un plazo de **3 días**. Python + FastAPI permite alcanzar mayor cobertura funcional en ese tiempo por tres razones concretas:

- **WebSockets nativos:** FastAPI expone endpoints WebSocket con la misma sintaxis que los endpoints HTTP. En Go habría que integrar una librería externa (gorilla/websocket, nhooyr/websocket); en ASP.NET Core el modelo de hubs de SignalR añade una capa de abstracción que no se necesita aquí.
- **Ecosistema async maduro:** `asyncpg` y `SQLAlchemy[asyncio]` permiten un modelo de concurrencia no bloqueante sin cambiar el lenguaje ni el framework. Un sistema IoT con múltiples dispositivos enviando lecturas simultáneas se beneficia directamente de esto.
- **Pydantic integrado:** la validación de los payloads de sensores (tipos, rangos, campos obligatorios) se define una sola vez en los schemas y FastAPI la aplica automáticamente en todos los endpoints, reduciendo código de validación manual.

Go habría sido una alternativa válida para producción (mejor rendimiento en CPU-bound, binario único), pero su ecosistema ORM/migrations es menos maduro y el tiempo de setup habría consumido el margen disponible.

### ¿Por qué PostgreSQL y no MongoDB u otra DB?

Los datos de sensores IoT tienen estructura fija y predecible (latitud, longitud, combustible, temperatura). Una base de datos relacional con schema estricto garantiza integridad referencial entre vehículos y lecturas, y permite consultas analíticas futuras (promedios, tendencias) sin transformaciones adicionales.

MongoDB habría aportado flexibilidad de schema que no se necesita aquí, a cambio de perder las garantías ACID que sí importan cuando se trata de auditar alertas críticas de combustible.

### ¿Por qué Next.js y no React + Vite u otro framework?

Next.js 14 con App Router proporciona routing basado en el sistema de archivos, layouts anidados y protección de rutas mediante middleware, todo sin configuración adicional. Para un dashboard con una ruta pública (`/login`) y rutas protegidas (`/dashboard/*`), esto reduce el boilerplate a cero. React + Vite habría requerido configurar React Router, gestión de sesión y code splitting manualmente.

### ¿Por qué React Native + Expo y no Flutter o una app nativa?

Expo permite compartir lógica de negocio y tipos TypeScript entre el frontend web y la app móvil. Con un equipo de un solo desarrollador en 3 días, reutilizar el cliente HTTP y los tipos de sensor del frontend elimina duplicación. Flutter habría exigido aprender Dart y no reutiliza nada del código TypeScript existente.

---

## Arquitectura y decisiones técnicas

### Backend — FastAPI + asyncpg

**Decisión:** FastAPI con SQLAlchemy async y el driver `asyncpg` (nativo async para PostgreSQL).

**Por qué:** Un sistema IoT recibe muchas lecturas concurrentes de sensores. El modelo async de Python permite manejar cientos de conexiones simultáneas sin bloqueo, con un footprint de memoria significativamente menor que un modelo threaded. `asyncpg` es el driver PostgreSQL más rápido en benchmarks async.

**Trade-off:** La pila async añade complejidad (todo el código que toca la DB debe ser `async/await`). Las migraciones con Alembic siguen siendo síncronas — se ejecutan en un contexto separado antes de arrancar el servidor.

---

### Autenticación — JWT sin librerías de validación externas

**Decisión:** `PyJWT` solo para encode/decode. Toda la lógica de validación de claims (`exp`, `role`, `sub`) vive exclusivamente en `backend/app/core/security.py`.

**Por qué:** Librerías de autenticación de terceros (FastAPI-JWT, python-jose) abstraen la validación de una manera que dificulta auditar qué se valida exactamente. Al escribir la validación explícitamente, cualquier revisor puede leer 30 líneas de código y entender el modelo de seguridad completo.

**Trade-off:** Más código propio que mantener. Se asume que el equipo conoce JWT; no hay magia que corrija errores de implementación.

---

### Predicción de combustible — lógica en un servicio aislado

**Decisión:** `fuel_predictor.py` contiene la única implementación del cálculo `autonomia = nivel / consumo`. No existe duplicación de esta lógica en routers ni en el frontend.

**Por qué:** La alerta de combustible es la funcionalidad crítica del sistema. Centralizar la lógica garantiza que el umbral de 1 hora se aplique de forma consistente en todos los flujos (HTTP y WebSocket) y facilita los tests unitarios.

**Trade-off:** El predictor actual usa una tasa de consumo proporcionada por el dispositivo (no calculada históricamente). Para producción, habría que calcular la tasa a partir de las últimas N lecturas almacenadas.

---

### Tiempo real — Redis como broker de WebSockets

**Decisión:** Los eventos de telemetría se publican via Redis Pub/Sub antes de enviarlos a los clientes WebSocket.

**Por qué:** Si en el futuro el backend escala horizontalmente (varias instancias), el broker compartido garantiza que todos los clientes reciban todos los eventos independientemente de a qué instancia están conectados. Con un solo proceso, Redis agrega latencia mínima pero evita un rediseño costoso al escalar.

**Trade-off:** Añade Redis como dependencia de infraestructura. En un proyecto de un solo proceso, el `ws_manager.py` podría gestionar las conexiones en memoria sin Redis.

---

### Offline-first — IndexedDB en el frontend

**Decisión:** El hook `useOfflineCache.ts` (usando la librería `idb`) es el único punto de acceso a IndexedDB. Ningún componente lee o escribe IndexedDB directamente.

**Por qué:** Las flotas vehiculares operan en zonas de cobertura intermitente. Cachear las lecturas recientes permite que el dashboard muestre el último estado conocido aunque la conexión se interrumpa. Centralizar el acceso en un hook facilita reemplazar IndexedDB por otro mecanismo de cache sin tocar los componentes.

**Trade-off:** IndexedDB es asíncrono y su API es verbosa. La librería `idb` reduce el boilerplate pero añade una dependencia. Los datos cacheados pueden quedar desactualizados si el dispositivo pierde conectividad por un período prolongado.

---

### Privacidad — enmascarado de device IDs por rol

**Decisión:** Todo endpoint que devuelva `device_id` pasa por `mask_device_id()` en `privacy.py`. Los routers aplican el enmascarado según el rol del JWT antes de serializar la respuesta.

**Por qué:** Los IDs de dispositivos IoT pueden revelar información sobre el hardware del cliente. Los usuarios de rol `user` solo necesitan identificar su vehículo, no conocer el ID real del dispositivo.

**Trade-off:** El enmascarado ocurre en la capa de presentación (router), no en la DB. Si se agrega un nuevo endpoint que devuelva vehículos y se olvida aplicar `mask_device_id()`, el ID queda expuesto. La regla de oro #5 en `CLAUDE.md` existe precisamente para evitar este olvido.

---

### Infraestructura — Docker Compose

**Decisión:** Todo el stack se orquesta con un único `docker-compose.yml`. No se usa Kubernetes ni ningún orquestador externo.

**Por qué:** El objetivo es que un evaluador pueda levantar el sistema completo con `docker compose up --build` sin configuración adicional. Docker Compose cubre perfectamente un entorno de desarrollo y una demo con 4 servicios.

**Trade-off:** Docker Compose no es adecuado para producción con alta disponibilidad. Para un sistema IoT real habría que migrar a Kubernetes (o ECS/Cloud Run) para garantizar restarts automáticos, auto-scaling y despliegues sin downtime.

---

### Migraciones — Alembic

**Decisión:** Todo cambio de esquema se genera con `alembic revision --autogenerate` y se aplica con `alembic upgrade head`. Nunca se modifica la DB directamente.

**Por qué:** Las migraciones versionadas permiten reproducir el estado exacto de la base de datos en cualquier entorno y revertir cambios de forma controlada. El seed de usuarios de prueba vive en la migración `0002` para que un reset con `docker compose down -v` + `alembic upgrade head` recree el entorno completo.

**Trade-off:** Requiere disciplina para no modificar tablas fuera de Alembic. En un equipo grande, los conflictos de migración pueden ser costosos de resolver.
