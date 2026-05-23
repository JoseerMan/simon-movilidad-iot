"""
Router WebSocket — endpoint /ws/fleet.

Contrato de eventos (AGENTS.md):
    Entrada (cliente → servidor):
        { "type": "ping" }                           → responde { "type": "pong" }
        Cualquier otro mensaje se ignora graciosamente.

    Salida (servidor → cliente):
        { "type": "location_update", "vehicle_id": "...", "lat": 0.0, "lng": 0.0 }
        { "type": "fuel_alert",      "vehicle_id": "...", "level": 0.12, "autonomy_hours": 0.8 }
        { "type": "sensor_update",   "vehicle_id": "...", "speed": 60, "temperature": 85 }
        { "type": "connection_ack",  "message": "Conectado a Simón Movilidad Fleet WS" }

Reglas:
- No leer DB directamente aquí — usar services/.
- El manager de conexiones vive en ws_manager.py (singleton `manager`).
"""

import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.security import decode_access_token
from app.services.ws_manager import manager

logger = logging.getLogger(__name__)

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/fleet")
async def fleet_websocket(websocket: WebSocket) -> None:
    """
    Endpoint WebSocket de tiempo real para la flota.

    - Acepta la conexión y la registra en el ConnectionManager.
    - Envía un ACK inicial de bienvenida al cliente.
    - Mantiene el canal abierto esperando mensajes del cliente.
    - Responde a ping con pong; ignora mensajes no reconocidos.
    - Limpia la conexión al desconectarse (normal o por error).

    Ciclo de vida:
        1. Cliente se conecta → valida JWT del query param ?token=.
        2. connect() + ACK si el token es válido.
        3. Bucle de escucha → parsea JSON entrante.
        4. Desconexión (WebSocketDisconnect) → disconnect().

    Seguridad:
        El token JWT debe llegar como query param: /ws/fleet?token=<jwt>.
        Si el token es inválido, expirado o está ausente, la conexión se
        cierra inmediatamente con código 1008 (Policy Violation) antes de
        agregarla al manager.
    """
    # --- Validación JWT antes de aceptar la conexión ---
    token: str | None = websocket.query_params.get("token")

    if not token:
        await websocket.close(code=1008)
        logger.warning("Conexión WS rechazada: token ausente")
        return

    try:
        decode_access_token(token)
    except ValueError as exc:
        await websocket.close(code=1008)
        logger.warning("Conexión WS rechazada: %s", exc)
        return

    # Token válido — registrar y aceptar la conexión
    await manager.connect(websocket)

    # Confirmar conexión exitosa al cliente
    await manager.send_personal(
        websocket,
        {
            "type": "connection_ack",
            "message": "Conectado a Simón Movilidad Fleet WS",
            "active_connections": manager.active_count,
        },
    )

    try:
        while True:
            raw = await websocket.receive_text()

            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                logger.debug("Mensaje WS no es JSON válido — ignorado: %s", raw[:100])
                continue

            msg_type = data.get("type", "")

            if msg_type == "ping":
                await manager.send_personal(websocket, {"type": "pong"})
                logger.debug("ping → pong enviado")
            else:
                # Tipos no reconocidos se ignoran sin cerrar la conexión
                logger.debug("Tipo de mensaje WS no reconocido: %s", msg_type)

    except WebSocketDisconnect:
        manager.disconnect(websocket)
        logger.info("Conexión WS cerrada normalmente")
    except Exception as exc:
        manager.disconnect(websocket)
        logger.error("Error inesperado en WS: %s", exc, exc_info=True)
