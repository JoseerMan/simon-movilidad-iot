/**
 * dashboard/page.tsx — Dashboard principal de monitoreo de flota.
 *
 * Conecta: FleetMap, FuelChart, AlertBanner, VehicleCard,
 * useWebSocket y useOfflineCache.
 *
 * Datos: cargados desde GET /vehicles + actualización en tiempo real via WS.
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import AlertBanner from '@/components/AlertBanner';
import FuelChart from '@/components/FuelChart';
import VehicleCard, { type Vehicle, type VehicleStatus } from '@/components/VehicleCard';
import { useWebSocket, type WsEvent, type WsVehicleUpdate } from '@/hooks/useWebSocket';
import { useOfflineCache, type CachedSensorData, type CachedAlert } from '@/hooks/useOfflineCache';
import type { MapVehicle } from '@/components/FleetMap';
import { vehiclesApi, sensorsApi, type ApiVehicle, type ApiSensorLatest } from '@/lib/api';

// FleetMap importado dinámicamente (usa MapLibre que requiere window)
const FleetMap = dynamic(() => import('@/components/FleetMap'), {
  ssr: false,
  loading: () => (
    <div style={skeletonStyle(380)}>
      <span style={{ fontSize: '13px', color: 'var(--text-disabled)', fontFamily: 'JetBrains Mono, monospace' }}>
        Cargando mapa…
      </span>
    </div>
  ),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function alertLevelToStatus(level: string): VehicleStatus {
  if (level === 'critical') return 'critical';
  if (level === 'warning')  return 'warning';
  if (level === 'offline')  return 'offline';
  return 'ok';
}

function fuelToStatus(autonomyHours: number, fuelFraction: number): VehicleStatus {
  if (autonomyHours < 1.0 || fuelFraction < 0.10) return 'critical';
  if (autonomyHours < 2.0 || fuelFraction < 0.25) return 'warning';
  return 'ok';
}

function skeletonStyle(h: number): React.CSSProperties {
  return {
    height: h,
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-default)',
    borderRadius: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
}

// ─── Página ───────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [liveAlerts, setLiveAlerts] = useState<CachedAlert[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const [sensorHistory, setSensorHistory] = useState<CachedSensorData[]>([]);
  const vehicleListRef = useRef<HTMLDivElement>(null);
  const [fadeTop, setFadeTop] = useState(false);
  const [fadeBottom, setFadeBottom] = useState(false);

  // Mapa de capacidad de tanque por vehicle_id para convertir litros → fracción
  const capacityRef = useRef<Map<string, number>>(new Map());

  // Snapshot de la última lectura de cada vehículo — usado para calcular promedio de flota
  const fleetSnapshotRef = useRef<Map<string, { fuelLevel: number; speed: number; temperature: number }>>(new Map());

  // Calcula un punto promedio de flota y lo añade al historial general
  const pushFleetAverage = (): void => {
    const readings = Array.from(fleetSnapshotRef.current.values());
    if (readings.length === 0) return;
    const n = readings.length;
    const avgFuelLevel   = readings.reduce((s, r) => s + r.fuelLevel,   0) / n;
    const avgSpeed       = readings.reduce((s, r) => s + r.speed,       0) / n;
    const avgTemperature = readings.reduce((s, r) => s + r.temperature, 0) / n;
    setSensorHistory((prev) =>
      [
        ...prev,
        {
          vehicleId:   '__fleet_avg__',
          lat: 0, lng: 0,
          fuelLevel:   avgFuelLevel,
          speed:       avgSpeed,
          temperature: avgTemperature,
          timestamp:   Date.now(),
        },
      ].slice(-50)
    );
  };
  const pushFleetAverageRef = useRef(pushFleetAverage);
  pushFleetAverageRef.current = pushFleetAverage;

  // handleWsEvent se define antes de useWebSocket para poder pasarlo como prop
  const handleWsEvent = useCallback((event: WsEvent) => {
    if (event.type === 'location_update') {
      setVehicles((prev) => {
        const exists = prev.some((v) => v.id === event.vehicle_id);
        if (!exists) {
          const newVehicle: Vehicle = {
            id: event.vehicle_id,
            deviceId: event.vehicle_id.slice(0, 13).toUpperCase(),
            name: `Vehículo ${prev.length + 1}`,
            plate: '—',
            status: 'ok',
            fuelCapacityLiters: 60,
            sensorData: {
              vehicleId: event.vehicle_id,
              lat: event.lat, lng: event.lng,
              speed: 0, fuelLevel: 0, temperature: 0,
              timestamp: Date.now(),
            },
          };
          return [...prev, newVehicle];
        }
        return prev.map((v) =>
          v.id === event.vehicle_id
            ? {
                ...v,
                sensorData: v.sensorData
                  ? { ...v.sensorData, lat: event.lat, lng: event.lng, timestamp: Date.now() }
                  : { vehicleId: v.id, lat: event.lat, lng: event.lng, speed: 0, fuelLevel: 0, temperature: 0, timestamp: Date.now() },
              }
            : v
        );
      });
    }

    if (event.type === 'sensor_update') {
      setVehicles((prev) =>
        prev.map((v) => {
          if (v.id !== event.vehicle_id) return v;
          if (!v.sensorData) return v;

          const capacity = capacityRef.current.get(v.id) ?? v.fuelCapacityLiters ?? 60;
          const fuelFraction = event.fuel_level != null
            ? Math.min(1, Math.max(0, event.fuel_level / capacity))
            : v.sensorData.fuelLevel;

          const newStatus = event.alert_level
            ? alertLevelToStatus(event.alert_level)
            : v.status;

          return {
            ...v,
            status: newStatus,
            sensorData: {
              ...v.sensorData,
              speed: event.speed,
              temperature: event.temperature,
              fuelLevel: fuelFraction,
              timestamp: Date.now(),
            },
          };
        })
      );

      // Actualizar el gráfico en tiempo real cuando el evento es del vehículo seleccionado
      // o cuando no hay selección (promedio de flota)
      if (event.vehicle_id === selectedIdRef.current) {
        const capacity = capacityRef.current.get(event.vehicle_id) ?? 60;
        const fuelFraction = event.fuel_level != null
          ? Math.min(1, Math.max(0, event.fuel_level / capacity))
          : 0;
        setSensorHistory((prev) =>
          [
            ...prev,
            {
              vehicleId: event.vehicle_id,
              lat: 0, lng: 0,
              speed: event.speed,
              fuelLevel: fuelFraction,
              temperature: event.temperature,
              timestamp: Date.now(),
            },
          ].slice(-50)
        );
      } else if (selectedIdRef.current === null) {
        const capacity = capacityRef.current.get(event.vehicle_id) ?? 60;
        const fuelFraction = event.fuel_level != null
          ? Math.min(1, Math.max(0, event.fuel_level / capacity))
          : 0;
        fleetSnapshotRef.current.set(event.vehicle_id, {
          fuelLevel:   fuelFraction,
          speed:       event.speed,
          temperature: event.temperature,
        });
        pushFleetAverageRef.current();
      }
    }

    // vehicle_update — evento principal del backend desde el fix de race condition.
    // Une lo que antes eran location_update + sensor_update en un solo mensaje,
    // garantizando que el mapa recibe lat/lng + sensores completos cada tick.
    if (event.type === 'vehicle_update') {
      const e = event as WsVehicleUpdate;
      const capacity = capacityRef.current.get(e.vehicle_id) ?? 60;
      const fuelFraction = Math.min(1, Math.max(0, e.fuel_level / capacity));
      const newStatus = alertLevelToStatus(e.alert_level);

      setVehicles((prev) => {
        const exists = prev.some((v) => v.id === e.vehicle_id);
        if (!exists) {
          // Vehículo nuevo recibido por WS antes de que cargue el REST inicial
          return [
            ...prev,
            {
              id: e.vehicle_id,
              deviceId: e.vehicle_id.slice(0, 13).toUpperCase(),
              name: `Vehículo ${prev.length + 1}`,
              plate: '—',
              status: newStatus,
              fuelCapacityLiters: 60,
              sensorData: {
                vehicleId: e.vehicle_id,
                lat: e.lat, lng: e.lng,
                speed: e.speed,
                fuelLevel: fuelFraction,
                temperature: e.temperature,
                timestamp: Date.now(),
              },
            },
          ];
        }
        return prev.map((v) =>
          v.id !== e.vehicle_id ? v : {
            ...v,
            status: newStatus,
            sensorData: {
              vehicleId: v.id,
              lat:         e.lat,
              lng:         e.lng,
              speed:       e.speed,
              fuelLevel:   fuelFraction,
              temperature: e.temperature,
              timestamp:   Date.now(),
            },
          }
        );
      });

      // Actualizar el gráfico si el evento es del vehículo seleccionado
      // o si no hay selección (promedio de flota)
      if (e.vehicle_id === selectedIdRef.current) {
        setSensorHistory((prev) =>
          [
            ...prev,
            {
              vehicleId: e.vehicle_id,
              lat: e.lat, lng: e.lng,
              speed: e.speed,
              fuelLevel: fuelFraction,
              temperature: e.temperature,
              timestamp: Date.now(),
            },
          ].slice(-50)
        );
      } else if (selectedIdRef.current === null) {
        fleetSnapshotRef.current.set(e.vehicle_id, {
          fuelLevel:   fuelFraction,
          speed:       e.speed,
          temperature: e.temperature,
        });
        pushFleetAverageRef.current();
      }
    }

    if (event.type === 'fuel_alert') {
      const newAlert: CachedAlert = {
        vehicleId: event.vehicle_id,
        type: event.autonomy_hours < 1.0 ? 'critical' : 'warning',
        autonomyHours: event.autonomy_hours,
        fuelLevel: event.level,
        timestamp: Date.now(),
      };
      setLiveAlerts((prev) => [newAlert, ...prev.slice(0, 9)]);

      setVehicles((prev) =>
        prev.map((v) =>
          v.id === event.vehicle_id
            ? {
                ...v,
                status: fuelToStatus(event.autonomy_hours, event.level),
                sensorData: v.sensorData
                  ? { ...v.sensorData, fuelLevel: event.level, timestamp: Date.now() }
                  : null,
              }
            : v
        )
      );
    }
  }, []);

  // Recalcular degradados al cambiar vehículos o selección
  const updateFades = useCallback(() => {
    const el = vehicleListRef.current;
    if (!el) return;
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    if (isMobile) {
      setFadeTop(el.scrollLeft > 0);
      setFadeBottom(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    } else {
      setFadeTop(el.scrollTop > 0);
      setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    }
  }, []);

  useEffect(() => { updateFades(); }, [vehicles, selectedId, updateFades]);

  // useWebSocket primero → su status se pasa a useOfflineCache
  const { status: wsStatus } = useWebSocket({ onEvent: handleWsEvent, enabled: true });

  const {
    getSensorHistory,
    getAllLatestSensorData,
    isOffline,
  } = useOfflineCache({ wsStatus });

  // Cargar vehículos + última lectura de sensor al montar
  useEffect(() => {
    Promise.all([
      vehiclesApi.list(),
      sensorsApi.getLatestAll().catch((): ApiSensorLatest[] => []),
    ])
      .then(([apiVehicles, latestSensors]) => {
        const mapped: Vehicle[] = apiVehicles.map((av) => {
          const ls = latestSensors.find((s) => s.vehicle_id === av.id);
          const capacity = av.fuel_capacity_liters;
          const fuelFraction = ls
            ? Math.min(1, Math.max(0, ls.fuel_level_liters / capacity))
            : 0;
          const initStatus: VehicleStatus = ls
            ? fuelFraction < 0.10 ? 'critical'
              : fuelFraction < 0.25 ? 'warning'
              : 'ok'
            : 'offline';
          return {
            id: av.id,
            deviceId: av.device_id,
            name: av.name,
            plate: av.plate,
            fuelCapacityLiters: capacity,
            status: initStatus,
            sensorData: ls
              ? {
                  vehicleId: av.id,
                  lat: ls.latitude,
                  lng: ls.longitude,
                  speed: ls.speed_kmh,
                  fuelLevel: fuelFraction,
                  temperature: ls.temperature_celsius,
                  timestamp: new Date(ls.recorded_at).getTime(),
                }
              : null,
          };
        });
        setVehicles(mapped);
        for (const av of apiVehicles) {
          capacityRef.current.set(av.id, av.fuel_capacity_liters);
        }
      })
      .catch((err: unknown) => {
        if (process.env.NODE_ENV !== 'production') { console.error('[Dashboard] Error cargando vehículos:', err); }
      });
  }, []);

  // Cargar historial del vehículo seleccionado, o promedio de flota si no hay selección
  useEffect(() => {
    if (selectedId) {
      fleetSnapshotRef.current.clear();
      getSensorHistory(selectedId, 50).then(setSensorHistory);
    } else {
      setSensorHistory([]);
      getAllLatestSensorData().then((cached) => {
        // Precargar snapshot con la última lectura conocida de cada vehículo
        for (const d of cached) {
          fleetSnapshotRef.current.set(d.vehicleId, {
            fuelLevel:   d.fuelLevel,
            speed:       d.speed,
            temperature: d.temperature,
          });
        }
        // Generar el primer punto promedio si hay datos
        if (fleetSnapshotRef.current.size > 0) pushFleetAverageRef.current();
      });
    }
  }, [selectedId, getSensorHistory, getAllLatestSensorData]);

  // Cuando la conexión se pierde, rellenar vehículos con los datos cacheados
  useEffect(() => {
    if (!isOffline) return;
    getAllLatestSensorData().then((cached) => {
      if (cached.length === 0) return;
      setVehicles((prev) =>
        prev.map((v) => {
          const hit = cached.find((c) => c.vehicleId === v.id);
          return hit ? { ...v, sensorData: hit } : v;
        })
      );
    });
  }, [isOffline, getAllLatestSensorData]);

  // Vehículos para el mapa
  const mapVehicles: MapVehicle[] = vehicles
    .filter((v) => v.sensorData)
    .map((v) => ({
      id: v.id,
      lat: v.sensorData!.lat,
      lng: v.sensorData!.lng,
      status: v.status,
      label: v.name,
    }));

  const selectedVehicle = vehicles.find((v) => v.id === selectedId);

  // Métricas resumen
  const activeCount   = vehicles.filter((v) => v.status !== 'offline').length;
  const criticalCount = vehicles.filter((v) => v.status === 'critical').length;
  const avgFuel = vehicles
    .filter((v) => v.sensorData)
    .reduce((sum, v, _, arr) => sum + v.sensorData!.fuelLevel / arr.length, 0);

  return (
    <div style={styles.page}>
      {/* Encabezado */}
      <div style={styles.header}>
        <div style={styles.titleGroup}>
          <h1 style={styles.title}>Estado de la flota</h1>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 400 }}>Monitoreo en tiempo real</span>
        </div>
        <WsStatusBadge status={wsStatus} />
      </div>

      {/* Banner de modo offline */}
      {isOffline && <OfflineBanner />}

      {/* AlertBanner — solo admin */}
      <AlertBanner liveAlerts={liveAlerts} vehicles={vehicles} />

      {/* KPIs */}
      <div style={styles.kpiGrid}>
        <KpiCard label="Vehículos activos"   value={`${activeCount} / ${vehicles.length}`} color="var(--status-ok)" />
        <KpiCard label="Alertas críticas"     value={String(criticalCount)}                  color={criticalCount > 0 ? 'var(--status-critical)' : 'var(--text-secondary)'} />
        <KpiCard label="Combustible promedio" value={`${Math.round(avgFuel * 100)}%`}        color="var(--status-warning)" />
        <KpiCard label="Vehículos sin señal"  value={String(vehicles.filter((v) => v.status === 'offline').length)} color="var(--status-offline)" />
      </div>

      {/* Mapa + lista lateral */}
      <div className="dash-map-row">
        <div style={{ flex: 1, minWidth: 0 }}>
          <FleetMap
            vehicles={mapVehicles}
            selectedVehicleId={selectedId}
            onVehicleClick={(id) => setSelectedId((prev) => (prev === id ? null : id))}
            height={380}
          />
        </div>

        <div className={`dash-vehicle-list-wrapper${fadeTop ? ' fade-top' : ''}${fadeBottom ? ' fade-bottom' : ''}`}>
          <div
            className="dash-vehicle-list"
            ref={vehicleListRef}
            onScroll={updateFades}
          >
            {selectedId && (
              <button
                type="button"
                className="dash-deselect-btn"
                onClick={() => setSelectedId(null)}
                style={styles.deselectBtn}
              >
                × Deseleccionar
              </button>
            )}
            {vehicles.map((v) => (
              <VehicleCard
                key={v.id}
                vehicle={v}
                isSelected={v.id === selectedId}
                onClick={(id) => setSelectedId((prev) => (prev === id ? null : id))}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Gráfico de sensor */}
      <FuelChart
        vehicleId={selectedVehicle ? `${selectedVehicle.name} · ${selectedVehicle.deviceId}` : undefined}
        data={sensorHistory}
        height={220}
      />
    </div>
  );
}

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function OfflineBanner() {
  return (
    <div style={styles.offlineBanner} role="status" aria-live="polite">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--status-offline)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <line x1="1" y1="1" x2="23" y2="23" />
        <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
        <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
        <path d="M10.71 5.05A16 16 0 0 1 22.56 9" />
        <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <line x1="12" y1="20" x2="12.01" y2="20" />
      </svg>
      <div>
        <span style={styles.offlineBannerTitle}>Modo sin conexión</span>
        <span style={styles.offlineBannerSub}> — mostrando datos en caché</span>
      </div>
    </div>
  );
}

function KpiCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={styles.kpiCard}>
      <span style={{ fontSize: '13px', fontWeight: 700, color, lineHeight: 1, fontFamily: 'JetBrains Mono, monospace' }}>
        {value}
      </span>
      <span style={styles.kpiDivider} aria-hidden="true" />
      <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)', lineHeight: 1 }}>
        {label}
      </span>
    </div>
  );
}

function WsStatusBadge({ status }: { status: string }) {
  const color =
    status === 'connected'  ? '#22C55E' :
    status === 'connecting' ? '#F59E0B' :
    status === 'error'      ? '#EF4444' : '#6B7280';

  const label =
    status === 'connected'  ? 'En vivo' :
    status === 'connecting' ? 'Conectando…' :
    status === 'error'      ? 'Error WS' : 'Desconectado';

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      background: 'var(--bg-surface)',
      border: '1px solid var(--border-default)',
      borderRadius: '9999px',
      padding: '4px 10px',
    }}>
      <div
        style={{
          width: '7px',
          height: '7px',
          borderRadius: '9999px',
          background: color,
          flexShrink: 0,
          animation: status === 'connected' ? 'pulse 2s infinite' : 'none',
        }}
      />
      <span style={{ fontSize: '12px', color, fontWeight: 500 }}>{label}</span>
    </div>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
    width: '100%',
    maxWidth: '1400px',
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  title: {
    fontSize: '24px',
    fontWeight: 600,
    color: 'var(--text-primary)',
    margin: 0,
  },
  // Banner offline — adapta el patrón de "Alerta crítica" de DESIGN.md con status-offline
  offlineBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    background: 'rgba(107, 114, 128, 0.10)',
    borderLeft: '3px solid var(--status-offline)',
    borderRadius: '0 4px 4px 0',
    padding: '12px 16px',
  },
  offlineBannerTitle: {
    fontSize: '14px',
    fontWeight: 500,
    color: 'var(--status-offline)',
  },
  offlineBannerSub: {
    fontSize: '14px',
    fontWeight: 400,
    color: 'var(--text-secondary)',
  },
  kpiGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  kpiCard: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-default)',
    borderRadius: '9999px',
    padding: '6px 14px',
    whiteSpace: 'nowrap',
  },
  kpiDivider: {
    width: '1px',
    height: '12px',
    background: 'var(--border-default)',
    flexShrink: 0,
  },
  deselectBtn: {
    background: 'none',
    border: '1px solid var(--border-default)',
    borderRadius: '6px',
    color: 'var(--text-secondary)',
    fontSize: '11px',
    fontWeight: 500,
    padding: '5px 10px',
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px',
    fontFamily: 'Inter, system-ui, sans-serif',
    width: '100%',
    flexShrink: 0,
  },
};
