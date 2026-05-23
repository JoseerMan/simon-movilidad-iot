"""
Manager de conexiones WebSocket para la flota en tiempo real.

Responsabilidades:
- Mantener el registro de clientes WS conectados.
- Difundir mensajes a todos los clientes (broadcast) o a uno específico.
- Limpiar conexiones cerradas sin lanzar excepciones.

El manager es un singleton instanciado al final del módulo e importado
directamente por websocket.py.
Redis como broker queda para iteración futura (multi-instancia).
"""

import json
import logging
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """
    Gestiona el ciclo de vida de las conexiones WebSocket activas.

    Uso básico:
        await manager.connect(websocket)
        await manager.broadcast({"type": "location_update", ...})
        manager.disconnect(websocket)
    """

    def __init__(self) -> None:
        # Conjunto de conexiones activas — set para O(1) en connect/disconnect
        self._active: set[WebSocket] = set()

    # ------------------------------------------------------------------
    # Gestión de ciclo de vida
    # ------------------------------------------------------------------

    async def connect(self, websocket: WebSocket) -> None:
        """
        Acepta y registra una nueva conexión WebSocket.

        Args:
            websocket: instancia WebSocket de FastAPI ya en estado de handshake.
        """
        await websocket.accept()
        self._active.add(websocket)
        logger.info(
            "Cliente WS conectado | total_activos=%d", len(self._active)
        )

    def disconnect(self, websocket: WebSocket) -> None:
        """
        Elimina una conexión del registro de activos.

        No lanza excepción si la conexión no estaba registrada.

        Args:
            websocket: instancia a eliminar.
        """
        self._active.discard(websocket)
        logger.info(
            "Cliente WS desconectado | total_activos=%d", len(self._active)
        )

    # ------------------------------------------------------------------
    # Envío de mensajes
    # ------------------------------------------------------------------

    async def broadcast(self, data: dict[str, Any]) -> None:
        """
        Envía un mensaje JSON a todos los clientes conectados.

        Las conexiones que fallen (cerradas sin aviso) se eliminan del registro.

        Args:
            data: diccionario serializable a JSON que se enviará como texto.
        """
        message = json.dumps(data, ensure_ascii=False, default=str)
        stale: set[WebSocket] = set()

        for websocket in self._active:
            try:
                await websocket.send_text(message)
            except Exception:
                # Conexión caída — marcar para limpiar
                stale.add(websocket)
                logger.warning(
                    "Falló envío a cliente WS — marcado para limpieza"
                )

        # Limpiar conexiones muertas fuera del loop
        for ws in stale:
            self._active.discard(ws)

        if stale:
            logger.info(
                "Conexiones muertas eliminadas=%d | activos=%d",
                len(stale),
                len(self._active),
            )

    async def send_personal(
        self,
        websocket: WebSocket,
        data: dict[str, Any],
    ) -> None:
        """
        Envía un mensaje JSON a un único cliente.

        Args:
            websocket: cliente destino.
            data: diccionario a enviar como JSON.

        Raises:
            Exception: propaga errores de envío al caller para que gestione
                       la desconexión.
        """
        message = json.dumps(data, ensure_ascii=False, default=str)
        await websocket.send_text(message)

    # ------------------------------------------------------------------
    # Introspección
    # ------------------------------------------------------------------

    @property
    def active_count(self) -> int:
        """Número de conexiones WS actualmente activas."""
        return len(self._active)


# Singleton — importado por websocket.py y cualquier servicio que necesite difundir
manager = ConnectionManager()
