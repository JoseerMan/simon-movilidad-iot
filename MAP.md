# MAP.md — Navegación por intención

Usa esta guía para ir directamente al archivo correcto sin leer el proyecto completo.

---

## ¿Qué quieres hacer?

### Autenticación y seguridad
| Intención | Archivo |
|-----------|---------|
| Lógica JWT (encode/decode/verificación manual) | `backend/app/core/security.py` |
| Endpoints de login y refresh token | `backend/app/routers/auth.py` |
| Middleware de autenticación | `backend/app/core/dependencies.py` |
| Enmascarar device IDs para no-admin | `backend/app/core/privacy.py` |
| Tests de autenticación | `backend/tests/test_auth.py` |

### Sensores e ingesta de datos
| Intención | Archivo |
|-----------|---------|
| Endpoint POST /sensors/ingest | `backend/app/routers/sensors.py` |
| Modelos de datos de sensores (ORM) | `backend/app/models/sensor_data.py` |
| Schemas Pydantic de sensores | `backend/app/schemas/sensor.py` |

### Alertas y predicción de combustible
| Intención | Archivo |
|-----------|---------|
| Cálculo de autonomía (<1h de alerta) | `backend/app/services/fuel_predictor.py` |
| Emisión y gestión de alertas | `backend/app/services/alert_service.py` |
| Tests del predictor (lógica crítica) | `backend/tests/test_fuel_predictor.py` |

### Vehículos
| Intención | Archivo |
|-----------|---------|
| Endpoints CRUD de vehículos | `backend/app/routers/vehicles.py` |
| Modelo ORM de vehículo | `backend/app/models/vehicle.py` |
| Schema de respuesta de vehículo | `backend/app/schemas/vehicle.py` |

### WebSockets (tiempo real)
| Intención | Archivo |
|-----------|---------|
| Endpoint WS /ws/fleet | `backend/app/routers/websocket.py` |
| Manager de conexiones WS | `backend/app/services/ws_manager.py` |

### Base de datos
| Intención | Archivo |
|-----------|---------|
| Conexión y sesión async | `backend/app/core/database.py` |
| Modelos ORM (todos) | `backend/app/models/` |
| Crear/aplicar migración | `backend/alembic/versions/` |
| Config de Alembic | `backend/alembic.ini`, `backend/alembic/env.py` |

### Configuración del backend
| Intención | Archivo |
|-----------|---------|
| Variables de entorno y settings | `backend/app/core/config.py` |
| Entry point de la app | `backend/app/main.py` |
| Dependencias Python | `backend/requirements.txt` |
| Dockerfile del backend | `backend/Dockerfile` |

### Frontend — Autenticación
| Intención | Archivo |
|-----------|---------|
| Página de login | `frontend/src/app/login/page.tsx` |
| Lógica de auth (tokens, session) | `frontend/src/lib/auth.ts` |
| Rutas protegidas | `frontend/src/app/dashboard/layout.tsx` |

### Frontend — Dashboard principal
| Intención | Archivo |
|-----------|---------|
| Página del dashboard | `frontend/src/app/dashboard/page.tsx` |
| Error boundary del dashboard | `frontend/src/app/dashboard/error.tsx` |
| Mapa interactivo de flota | `frontend/src/components/FleetMap.tsx` |
| Gráficos históricos velocidad/combustible | `frontend/src/components/FuelChart.tsx` |
| Banner de alertas (solo admin) | `frontend/src/components/AlertBanner.tsx` |
| Tarjeta resumen de vehículo | `frontend/src/components/VehicleCard.tsx` |

### Frontend — Tiempo real y offline
| Intención | Archivo |
|-----------|---------|
| Hook de conexión WebSocket | `frontend/src/hooks/useWebSocket.ts` |
| Hook de caché offline (IndexedDB) | `frontend/src/hooks/useOfflineCache.ts` |

### Frontend — Llamadas a la API
| Intención | Archivo |
|-----------|---------|
| Cliente HTTP centralizado | `frontend/src/lib/api.ts` |

### Frontend — Config y build
| Intención | Archivo |
|-----------|---------|
| Configuración de Next.js | `frontend/next.config.js` |
| Dependencias frontend | `frontend/package.json` |
| Dockerfile del frontend | `frontend/Dockerfile` |

### Mobile (React Native + Expo)
| Intención | Archivo |
|-----------|---------|
| Pantalla de login | `mobile/src/screens/LoginScreen.tsx` |
| Pantalla de dashboard | `mobile/src/screens/DashboardScreen.tsx` |
| Mapa interactivo de flota (mobile) | `mobile/src/components/FleetMapView.tsx` |
| Gráfico histórico de sensores (mobile) | `mobile/src/components/SensorChartView.tsx` |
| Hook de push notifications | `mobile/src/hooks/usePushNotifications.ts` |
| Config de Expo | `mobile/app.json` |
| Dependencias mobile | `mobile/package.json` |

### Infraestructura y despliegue
| Intención | Archivo |
|-----------|---------|
| Orquestación de servicios | `docker-compose.yml` |
| Variables de entorno (plantilla) | `.env.example` |
| Guía de despliegue local | `SETUP.md` |

### Scripts y herramientas de desarrollo
| Intención | Archivo |
|-----------|----------|
| Herramienta de ingesta de datos de prueba (UI en el navegador) | `scripts/seed-data.html` |

### Documentación pública
| Intención | Archivo |
|-----------|---------|
| Descripción general del proyecto | `README.md` |
| Decisiones de arquitectura y trade-offs | `DESIGN.md` |
| Guía de instalación y ejecución | `SETUP.md` |

---

## Árbol completo de archivos esperados

```
simon-movilidad-iot/
│ 
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   └── app/
│       ├── main.py
│       ├── core/
│       │   ├── config.py
│       │   ├── database.py
│       │   ├── dependencies.py
│       │   ├── privacy.py
│       │   └── security.py
│       ├── models/
│       │   ├── sensor_data.py
│       │   ├── user.py
│       │   └── vehicle.py
│       ├── routers/
│       │   ├── auth.py
│       │   ├── sensors.py
│       │   ├── vehicles.py
│       │   └── websocket.py
│       ├── schemas/
│       │   ├── auth.py
│       │   ├── sensor.py
│       │   └── vehicle.py
│       └── services/
│           ├── alert_service.py
│           ├── fuel_predictor.py
│           └── ws_manager.py
│   └── tests/
│       ├── test_auth.py
│       ├── test_fuel_predictor.py
│       └── test_sensors.py
├── frontend/
│   ├── Dockerfile
│   ├── next.config.js
│   ├── package.json
│   └── src/
│       ├── app/
│       │   ├── layout.tsx
│       │   ├── page.tsx
│       │   ├── dashboard/
│       │   │   ├── error.tsx
│       │   │   ├── layout.tsx
│       │   │   └── page.tsx
│       │   └── login/
│       │       └── page.tsx
│       ├── components/
│       │   ├── AlertBanner.tsx
│       │   ├── FleetMap.tsx
│       │   ├── FuelChart.tsx
│       │   └── VehicleCard.tsx
│       ├── hooks/
│       │   ├── useOfflineCache.ts
│       │   └── useWebSocket.ts
│       └── lib/
│           ├── api.ts
│           └── auth.ts
├── mobile/
│   ├── app.json
│   ├── package.json
│   ├── tsconfig.json
│   ├── babel.config.js
│   ├── App.tsx
│   └── src/
│       ├── components/
│       │   ├── FleetMapView.tsx
│       │   └── SensorChartView.tsx
│       ├── hooks/
│       │   └── usePushNotifications.ts
│       └── screens/
│           ├── DashboardScreen.tsx
│           └── LoginScreen.tsx
├── scripts/
│   └── seed-data.html
├── .env.example
├── .gitignore
├── DESIGN.md
├── MAP.md
├── README.md
├── SETUP.md
└── docker-compose.yml
```
