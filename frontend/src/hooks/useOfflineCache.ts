/**
 * useOfflineCache.ts — Hook de caché offline con IndexedDB (via idb).
 *
 * Regla CLAUDE.md: toda lectura/escritura de datos de sensores pasa por aquí.
 * No acceder a IndexedDB directamente fuera de este hook.
 */

import { useCallback, useEffect, useState } from 'react';
import { openDB, type IDBPDatabase } from 'idb';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface CachedSensorData {
  vehicleId: string;
  lat: number;
  lng: number;
  speed: number;
  fuelLevel: number;       // 0–1 (porcentaje normalizado)
  temperature: number;
  timestamp: number;       // Unix ms
}

export interface CachedAlert {
  vehicleId: string;
  type: 'critical' | 'warning';
  autonomyHours: number;
  fuelLevel: number;
  timestamp: number;
}

type WsStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface UseOfflineCacheOptions {
  wsStatus?: WsStatus;
}

// ─── Constantes de la DB ──────────────────────────────────────────────────────

const DB_NAME = 'simon-fleet-cache';
const DB_VERSION = 1;
const STORE_SENSORS = 'sensor_data';
const STORE_ALERTS = 'alerts';
const MAX_ENTRIES_PER_VEHICLE = 100; // límite para no llenar IndexedDB

// ─── Inicialización de la DB ──────────────────────────────────────────────────

let dbInstance: IDBPDatabase | null = null;

async function getDB(): Promise<IDBPDatabase> {
  if (dbInstance) return dbInstance;

  dbInstance = await openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // Store de datos de sensores — key: `${vehicleId}:${timestamp}`
      if (!db.objectStoreNames.contains(STORE_SENSORS)) {
        const sensorStore = db.createObjectStore(STORE_SENSORS, {
          keyPath: ['vehicleId', 'timestamp'],
        });
        sensorStore.createIndex('by_vehicle', 'vehicleId');
        sensorStore.createIndex('by_timestamp', 'timestamp');
      }

      // Store de alertas — key: `${vehicleId}:${timestamp}`
      if (!db.objectStoreNames.contains(STORE_ALERTS)) {
        const alertStore = db.createObjectStore(STORE_ALERTS, {
          keyPath: ['vehicleId', 'timestamp'],
        });
        alertStore.createIndex('by_vehicle', 'vehicleId');
      }
    },
  });

  return dbInstance;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useOfflineCache(options?: UseOfflineCacheOptions) {
  const wsStatus = options?.wsStatus;

  // Estado de red a nivel de navegador
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Evita mostrar "offline" durante la conexión inicial del WS
  const [hasConnectedOnce, setHasConnectedOnce] = useState(false);

  useEffect(() => {
    const handleOnline  = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online',  handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (wsStatus === 'connected') setHasConnectedOnce(true);
  }, [wsStatus]);

  // Offline si: red caída  OR  WS falló (solo después de haber conectado al menos una vez)
  // wsStatus === 'error' aplica incluso sin conexión previa (backend nunca arrancó)
  const isOffline =
    !isOnline ||
    wsStatus === 'error' ||
    (hasConnectedOnce && wsStatus === 'disconnected');

  // ─── Operaciones de sensor ──────────────────────────────────────────────────

  /**
   * Escribe un dato de sensor en la caché.
   * Elimina entradas antiguas si supera MAX_ENTRIES_PER_VEHICLE.
   */
  const writeSensorData = useCallback(async (data: CachedSensorData): Promise<void> => {
    try {
      const db = await getDB();
      const tx = db.transaction(STORE_SENSORS, 'readwrite');
      const store = tx.objectStore(STORE_SENSORS);

      await store.put(data);

      // Limpiar entradas antiguas del mismo vehículo
      const idx = store.index('by_vehicle');
      const all = await idx.getAll(data.vehicleId);
      if (all.length > MAX_ENTRIES_PER_VEHICLE) {
        const sorted = all.sort((a, b) => a.timestamp - b.timestamp);
        const toDelete = sorted.slice(0, all.length - MAX_ENTRIES_PER_VEHICLE);
        for (const entry of toDelete) {
          await store.delete([entry.vehicleId, entry.timestamp]);
        }
      }

      await tx.done;
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error escribiendo sensor data:', err); }
    }
  }, []);

  /**
   * Lee el último dato de sensor para un vehículo.
   */
  const getLatestSensorData = useCallback(
    async (vehicleId: string): Promise<CachedSensorData | null> => {
      try {
        const db = await getDB();
        const idx = db.transaction(STORE_SENSORS, 'readonly')
          .objectStore(STORE_SENSORS)
          .index('by_vehicle');
        const all = await idx.getAll(vehicleId);
        if (!all.length) return null;
        return all.sort((a, b) => b.timestamp - a.timestamp)[0] as CachedSensorData;
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error leyendo sensor data:', err); }
        return null;
      }
    },
    []
  );

  /**
   * Lee el historial de datos de sensor para un vehículo (últimas N entradas).
   */
  const getSensorHistory = useCallback(
    async (vehicleId: string, limit = 50): Promise<CachedSensorData[]> => {
      try {
        const db = await getDB();
        const idx = db.transaction(STORE_SENSORS, 'readonly')
          .objectStore(STORE_SENSORS)
          .index('by_vehicle');
        const all = await idx.getAll(vehicleId);
        return (all as CachedSensorData[])
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, limit);
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error leyendo historial:', err); }
        return [];
      }
    },
    []
  );

  /**
   * Devuelve el último dato conocido de cada vehículo (fallback offline).
   */
  const getAllLatestSensorData = useCallback(async (): Promise<CachedSensorData[]> => {
    try {
      const db = await getDB();
      const all = await db.getAll(STORE_SENSORS) as CachedSensorData[];
      const byVehicle = new Map<string, CachedSensorData>();
      for (const entry of all) {
        const existing = byVehicle.get(entry.vehicleId);
        if (!existing || entry.timestamp > existing.timestamp) {
          byVehicle.set(entry.vehicleId, entry);
        }
      }
      return Array.from(byVehicle.values());
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error leyendo datos de todos los vehículos:', err); }
      return [];
    }
  }, []);

  // ─── Operaciones de alertas ─────────────────────────────────────────────────

  /**
   * Escribe una alerta en la caché.
   */
  const writeAlert = useCallback(async (alert: CachedAlert): Promise<void> => {
    try {
      const db = await getDB();
      await db.put(STORE_ALERTS, alert);
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error escribiendo alerta:', err); }
    }
  }, []);

  /**
   * Lee todas las alertas activas (últimas 24h).
   */
  const getRecentAlerts = useCallback(async (): Promise<CachedAlert[]> => {
    try {
      const db = await getDB();
      const all = await db.getAll(STORE_ALERTS);
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      return (all as CachedAlert[])
        .filter((a) => a.timestamp > cutoff)
        .sort((a, b) => b.timestamp - a.timestamp);
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error leyendo alertas:', err); }
      return [];
    }
  }, []);

  /**
   * Limpia toda la caché (útil en logout).
   */
  const clearCache = useCallback(async (): Promise<void> => {
    try {
      const db = await getDB();
      await db.clear(STORE_SENSORS);
      await db.clear(STORE_ALERTS);
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') { console.error('[useOfflineCache] Error limpiando caché:', err); }
    }
  }, []);

  return {
    // Datos
    writeSensorData,
    getLatestSensorData,
    getSensorHistory,
    getAllLatestSensorData,
    writeAlert,
    getRecentAlerts,
    clearCache,
    // Estado de conectividad
    isOffline,
  };
}
