/**
 * useWebSocket.ts — Conexión WebSocket al backend con reconexión automática.
 *
 * El token JWT viaja en la URL (?token=...) y no en un header porque la API
 * WebSocket del browser no permite cabeceras personalizadas — es una limitación
 * del estándar, no una elección de diseño. El backend valida el token antes de
 * aceptar la conexión; si es inválido cierra con código 1008 (Policy Violation).
 *
 * Eventos principales: vehicle_update, fuel_alert.
 * Eventos legacy (compatibilidad): location_update, sensor_update — no escriben en caché.
 */

'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { getAccessToken } from '@/lib/auth';
import { useOfflineCache } from './useOfflineCache';

// ─── Tipos de eventos WS ──────────────────────────────────────────────────────

export interface WsVehicleUpdate {
  type: 'vehicle_update';
  vehicle_id: string;
  lat: number;
  lng: number;
  speed: number;
  temperature: number;
  fuel_level: number;       // litros
  autonomy_hours: number;
  alert_level: string;      // "ok" | "warning" | "critical"
  timestamp: string;        // ISO 8601
}

export interface WsLocationUpdate {
  type: 'location_update';
  vehicle_id: string;
  lat: number;
  lng: number;
}

export interface WsFuelAlert {
  type: 'fuel_alert';
  vehicle_id: string;
  level: number;        // 0–1
  autonomy_hours: number;
}

export interface WsSensorUpdate {
  type: 'sensor_update';
  vehicle_id: string;
  speed: number;
  temperature: number;
  fuel_level?: number;
  autonomy_hours?: number;
  alert_level?: string;
}

export type WsEvent = WsVehicleUpdate | WsLocationUpdate | WsFuelAlert | WsSensorUpdate;

// ─── Estado de conexión ───────────────────────────────────────────────────────

export type WsStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

// ─── Config de reconexión ─────────────────────────────────────────────────────

const RECONNECT_DELAY_MS = 3000;
const MAX_RECONNECT_ATTEMPTS = 10;

// ─── Hook ─────────────────────────────────────────────────────────────────────

interface UseWebSocketOptions {
  /** Callback llamado en cada evento recibido */
  onEvent?: (event: WsEvent) => void;
  /** Si false, no intenta conectar */
  enabled?: boolean;
}

export function useWebSocket({ onEvent, enabled = true }: UseWebSocketOptions = {}) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMounted = useRef(true);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const [status, setStatus] = useState<WsStatus>('disconnected');
  const { writeSensorData, writeAlert } = useOfflineCache();

  // Refs estables para writeSensorData y writeAlert — evitan que handleMessage
  // se recree en cada render y rompa la cadena connect → useEffect.
  const writeSensorDataRef = useRef(writeSensorData);
  writeSensorDataRef.current = writeSensorData;
  const writeAlertRef = useRef(writeAlert);
  writeAlertRef.current = writeAlert;

  const WS_URL =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:8000')
      : 'ws://localhost:8000';

  // handleMessage como ref estable: nunca cambia de referencia aunque
  // writeSensorData/writeAlert se recreen, por lo que connect tampoco se recrea.
  const handleMessageFn = useCallback(
    async (raw: string) => {
      let event: WsEvent;
      try {
        event = JSON.parse(raw) as WsEvent;
      } catch {
        return;
      }

      if (event.type === 'vehicle_update') {
        const e = event as WsVehicleUpdate;
        await writeSensorDataRef.current({
          vehicleId:   e.vehicle_id,
          lat:         e.lat,
          lng:         e.lng,
          speed:       e.speed,
          fuelLevel:   e.fuel_level,
          temperature: e.temperature,
          timestamp:   Date.now(),
        });
      }

      if (event.type === 'fuel_alert') {
        const e = event as WsFuelAlert;
        await writeAlertRef.current({
          vehicleId:     e.vehicle_id,
          type:          e.autonomy_hours < 1.0 ? 'critical' : 'warning',
          autonomyHours: e.autonomy_hours,
          fuelLevel:     e.level,
          timestamp:     Date.now(),
        });
      }

      onEventRef.current?.(event);
    },
    [] // deps vacías: accede a todo via refs, nunca se recrea
  );
  const handleMessageRef = useRef(handleMessageFn);

  // scheduleReconnect como ref estable por la misma razón.
  const scheduleReconnectFn = useCallback(() => {
    if (reconnectAttempts.current >= MAX_RECONNECT_ATTEMPTS) return;
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    reconnectTimer.current = setTimeout(() => {
      if (!isMounted.current) return;
      reconnectAttempts.current += 1;
      connectRef.current(); // eslint-disable-line @typescript-eslint/no-use-before-define
    }, RECONNECT_DELAY_MS);
  }, []);
  const scheduleReconnectRef = useRef(scheduleReconnectFn);

  // connect como ref estable: WS_URL es constante en runtime (viene de env),
  // y el resto se accede via refs. El useEffect solo necesita [enabled].
  const connectFn = useCallback(() => {
    if (!enabled || !isMounted.current) return;

    const token = getAccessToken();
    // El token va en la URL porque la API WebSocket del browser no permite
    // headers personalizados — limitación del estándar W3C, no una elección.
    // El backend valida el token antes de aceptar la conexión (código 1008 si falla).
    const url = token ? `${WS_URL}/ws/fleet?token=${token}` : `${WS_URL}/ws/fleet`;

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;
      setStatus('connecting');

      ws.onopen = () => {
        if (!isMounted.current) return;
        setStatus('connected');
        reconnectAttempts.current = 0;
      };

      ws.onmessage = (evt) => {
        handleMessageRef.current(evt.data as string);
      };

      ws.onclose = () => {
        if (!isMounted.current) return;
        setStatus('disconnected');
        scheduleReconnectRef.current();
      };

      ws.onerror = () => {
        if (!isMounted.current) return;
        setStatus('error');
        ws.close();
      };
    } catch {
      setStatus('error');
      scheduleReconnectRef.current();
    }
  }, [enabled, WS_URL]);
  const connectRef = useRef(connectFn);
  connectRef.current = connectFn;

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    wsRef.current?.close();
    wsRef.current = null;
    setStatus('disconnected');
  }, []);

  useEffect(() => {
    isMounted.current = true;
    if (enabled) connectRef.current();

    return () => {
      isMounted.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [enabled]);

  return { status, disconnect };
}
