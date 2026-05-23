/**
 * DashboardScreen.tsx — Dashboard principal de flota (mobile).
 *
 * Como saber cuánto le queda de gasolina al carro desde el celular:
 * cuando el backend detecta que un vehículo tiene menos de 1h de autonomía,
 * emite un fuel_alert por WS → scheduleFuelAlert lo convierte en una
 * push notification local que aparece aunque la app esté en segundo plano.
 *
 * El estado offline se detecta combinando tres condiciones:
 *   hasAttemptedConnect && wsStatus !== 'connected'
 * Mientras no se haya intentado conectar al menos una vez, no se muestra
 * el banner de sin conexión (evita el flash en el arranque inicial).
 *
 * Datos offline: el último estado de cada vehículo vive en AsyncStorage.
 * Si se pierde la conexión en ruta, la lista sigue mostrando los últimos
 * datos conocidos. Lo que pasó durante el período offline no se recupera
 * — es una limitación conocida; en producción habría un endpoint de sync.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import FleetMapView, { type MapVehicle } from '../components/FleetMapView';
import SensorChartView, { type ChartPoint } from '../components/SensorChartView';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { usePushNotifications } from '../hooks/usePushNotifications';

// ─── Constantes de caché ─────────────────────────────────────────────────────

const CACHE_KEY_VEHICLES = 'vehicles_cache';

// ─── Config ───────────────────────────────────────────────────────────────────
// API_BASE se lee de mobile/.env → EXPO_PUBLIC_API_URL (configurable por entorno
// sin tocar código). WS_BASE se deriva del esquema, sin duplicar la URL.

const API_BASE: string = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000';
const WS_BASE: string  = API_BASE.replace('http', 'ws');
const RECONNECT_DELAY_MS     = 3000;
const MAX_RECONNECT_ATTEMPTS = 8;
const MAX_HISTORY_POINTS     = 30;

type Props = NativeStackScreenProps<RootStackParamList, 'Dashboard'>;

// ─── Tipos ────────────────────────────────────────────────────────────────────

type VehicleStatus = 'ok' | 'warning' | 'critical' | 'offline';
type WsStatus      = 'connecting' | 'connected' | 'disconnected' | 'error';

interface VehicleState {
  id: string;
  name: string;
  plate: string;
  deviceId: string;
  fuelCapacityLiters: number;
  status: VehicleStatus;
  lat: number;
  lng: number;
  speed: number;
  fuelLevelLiters: number;
  temperature: number;
  autonomyHours: number | null;
  lastUpdate: number;
}

interface VehicleMeta {
  id: string;
  name: string;
  plate: string;
  device_id: string;
  fuel_capacity_liters: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<VehicleStatus, string> = {
  ok: '#22C55E', warning: '#F59E0B', critical: '#EF4444', offline: '#6B7280',
};

const WS_STATUS_LABELS: Record<WsStatus, string> = {
  connecting: 'Conectando…', connected: 'En vivo',
  disconnected: 'Desconectado', error: 'Error de conexión',
};

function alertLevelToStatus(level: string): VehicleStatus {
  if (level === 'critical') return 'critical';
  if (level === 'warning')  return 'warning';
  return 'ok';
}

// ─── Pantalla ─────────────────────────────────────────────────────────────────

export default function DashboardScreen({ route, navigation }: Props) {
  const { token } = route.params;

  // Decodificar el rol del JWT sin librería externa.
  // atob no está garantizado en todos los entornos RN; se decodifica manualmente.
  const userRole = (() => {
    try {
      const payload = token.split('.')[1];
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded  = base64 + '=='.slice(0, (4 - base64.length % 4) % 4);
      const chars   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      let binary = '';
      for (let i = 0; i < padded.length; i += 4) {
        const b0 = chars.indexOf(padded[i]);
        const b1 = chars.indexOf(padded[i + 1]);
        const b2 = chars.indexOf(padded[i + 2]);
        const b3 = chars.indexOf(padded[i + 3]);
        binary += String.fromCharCode((b0 << 2) | (b1 >> 4));
        if (padded[i + 2] !== '=') binary += String.fromCharCode(((b1 & 0xf) << 4) | (b2 >> 2));
        if (padded[i + 3] !== '=') binary += String.fromCharCode(((b2 & 0x3) << 6) | b3);
      }
      const decoded = JSON.parse(decodeURIComponent(
        binary.split('').map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
      )) as { role?: string };
      return decoded.role ?? null;
    } catch {
      return null;
    }
  })();

  const [vehicles, setVehicles]           = useState<Map<string, VehicleState>>(new Map());
  const [wsStatus, setWsStatus]           = useState<WsStatus>('disconnected');
  const [selectedId, setSelectedId]       = useState<string | null>(null);
  const [sensorHistory, setSensorHistory] = useState<Map<string, ChartPoint[]>>(new Map());

  const wsRef              = useRef<WebSocket | null>(null);
  const reconnectCount     = useRef(0);
  const reconnectTimer     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMounted          = useRef(true);
  const hasAttemptedConnect = useRef(false);
  const vehicleMetaRef     = useRef<Map<string, VehicleMeta>>(new Map());

  // isOffline: true cuando ya se intentó conectar y el WS no está activo.
  const isOffline = hasAttemptedConnect.current && wsStatus !== 'connected';

  const { scheduleFuelAlert } = usePushNotifications();

  // ── Logout ────────────────────────────────────────────────────────────────
  const handleLogout = useCallback(() => {
    wsRef.current?.close();
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  }, [navigation]);

  // ── Persistencia en AsyncStorage ──────────────────────────────────────────
  // AsyncStorage es como un localStorage de React Native: clave-valor simple,
  // síncrono en apariencia pero async por debajo. Suficiente para guardar el
  // último estado de la flota entre sesiones.
  const saveVehiclesCache = useCallback(async (map: Map<string, VehicleState>) => {
    try {
      await AsyncStorage.setItem(CACHE_KEY_VEHICLES, JSON.stringify(Array.from(map.entries())));
    } catch {
      // Fallo silencioso — la caché es best-effort, no crítica
    }
  }, []);

  // ── Restaurar caché al montar ─────────────────────────────────────────────
  useEffect(() => {
    AsyncStorage.getItem(CACHE_KEY_VEHICLES)
      .then((raw) => {
        if (!raw || !isMounted.current) return;
        const entries = JSON.parse(raw) as [string, VehicleState][];
        setVehicles(new Map(entries));
      })
      .catch(() => {}); // caché corrupta → ignorar, el WS la sobreescribirá
  }, []);

  // ── Metadata de vehículos ─────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${API_BASE}/vehicles`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: VehicleMeta[]) => {
        vehicleMetaRef.current = new Map(list.map((v) => [v.id, v]));
        if (!isMounted.current) return;
        // Enriquecer el state con la metadata recién obtenida, sin importar
        // si ya había vehículos o no — cubre el caso en que el WS llegó primero
        // y creó entries con name = uuid antes de que el fetch resolviera.
        setVehicles((prev) => {
          const updated = new Map(prev);
          for (const [id, state] of updated) {
            const meta = vehicleMetaRef.current.get(id);
            if (meta) {
              updated.set(id, {
                ...state,
                name: meta.name,
                plate: meta.plate,
                deviceId: meta.device_id,
                fuelCapacityLiters: meta.fuel_capacity_liters,
              });
            }
          }
          return updated;
        });
      })
      .catch(() => {});
  }, [token]);

  // ── upsertVehicle ─────────────────────────────────────────────────────────
  const upsertVehicle = useCallback((id: string, patch: Partial<VehicleState>) => {
    setVehicles((prev) => {
      const meta = vehicleMetaRef.current.get(id);
      const existing: VehicleState = prev.get(id) ?? {
        id,
        name: meta?.name ?? id,
        plate: meta?.plate ?? '—',
        deviceId: meta?.device_id ?? id.slice(0, 13).toUpperCase(),
        fuelCapacityLiters: meta?.fuel_capacity_liters ?? 60,
        status: 'ok',
        lat: 0, lng: 0, speed: 0,
        fuelLevelLiters: 0, temperature: 0,
        autonomyHours: null, lastUpdate: Date.now(),
      };
      const updated = new Map(prev);
      updated.set(id, { ...existing, ...patch, lastUpdate: Date.now() });
      saveVehiclesCache(updated);
      return updated;
    });
  }, [saveVehiclesCache]);

  // ── handleMessage ─────────────────────────────────────────────────────────
  const handleMessage = useCallback((raw: string) => {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }

    const type = msg.type as string;
    const vid  = msg.vehicle_id as string | undefined;
    if (!vid) return;

    if (type === 'vehicle_update') {
      const alertLevel = (msg.alert_level as string) || 'ok';
      const lat   = msg.lat   as number;
      const lng   = msg.lng   as number;
      const speed = msg.speed as number;
      const temp  = msg.temperature as number;
      const cap   = vehicleMetaRef.current.get(vid)?.fuel_capacity_liters ?? 60;

      const patch: Partial<VehicleState> = {
        lat,
        lng,
        speed,
        temperature: temp,
        status: alertLevelToStatus(alertLevel),
      };
      if (typeof msg.fuel_level === 'number') patch.fuelLevelLiters = msg.fuel_level as number;
      if (typeof msg.autonomy_hours === 'number') patch.autonomyHours = msg.autonomy_hours as number;
      upsertVehicle(vid, patch);

      const fuelLiters = typeof msg.fuel_level === 'number' ? msg.fuel_level as number : 0;
      const fuelPercent = Math.min(100, Math.max(0, (fuelLiters / cap) * 100));
      const point: ChartPoint = {
        fuelPercent,
        speed,
        temperature: temp,
        timestamp: Date.now(),
      };
      setSensorHistory((prev) => {
        const history = [...(prev.get(vid) ?? []), point].slice(-MAX_HISTORY_POINTS);
        const updated = new Map(prev);
        updated.set(vid, history);
        return updated;
      });
    }

    if (type === 'location_update') {
      upsertVehicle(vid, { lat: msg.lat as number, lng: msg.lng as number });
    }

    if (type === 'sensor_update') {
      const alertLevel = (msg.alert_level as string) || 'ok';
      const patch: Partial<VehicleState> = {
        speed: msg.speed as number,
        temperature: msg.temperature as number,
        status: alertLevelToStatus(alertLevel),
      };
      if (typeof msg.fuel_level === 'number') patch.fuelLevelLiters = msg.fuel_level;
      if (typeof msg.autonomy_hours === 'number') patch.autonomyHours = msg.autonomy_hours;
      upsertVehicle(vid, patch);

      if (typeof msg.fuel_level === 'number') {
        const cap = vehicleMetaRef.current.get(vid)?.fuel_capacity_liters ?? 60;
        const fuelPercent = Math.min(100, Math.max(0, (msg.fuel_level as number) / cap * 100));
        const point: ChartPoint = {
          fuelPercent,
          speed: (msg.speed as number) ?? 0,
          temperature: (msg.temperature as number) ?? 0,
          timestamp: Date.now(),
        };
        setSensorHistory((prev) => {
          const history = [...(prev.get(vid) ?? []), point].slice(-MAX_HISTORY_POINTS);
          const updated = new Map(prev);
          updated.set(vid, history);
          return updated;
        });
      }
    }

    if (type === 'fuel_alert') {
      // Como saber cuánto le queda de gasolina al carro:
      // si tienes 5L en el tanque y el motor consume 8L/hora,
      // en 0.625h te quedas varado — menos de 1h activa CRITICAL.
      // scheduleFuelAlert lo convierte en push notification local.
      const autonomyHours = msg.autonomy_hours as number;
      const level = (msg.alert_level as string) === 'critical' ? 'critical' : 'warning';
      upsertVehicle(vid, { fuelLevelLiters: msg.level as number, autonomyHours, status: level });
      const vName = vehicleMetaRef.current.get(vid)?.name;
      scheduleFuelAlert(vid, autonomyHours, level, vName);
    }
  }, [upsertVehicle, scheduleFuelAlert]);

  const handleMessageRef = useRef(handleMessage);
  handleMessageRef.current = handleMessage;

  // ── WebSocket ──────────────────────────────────────────────────────────────
  // El token viaja en la URL (?token=...) porque la API WebSocket del browser
  // no permite headers personalizados — misma razón que en el frontend web.
  const connect = useCallback(() => {
    if (!isMounted.current) return;
    hasAttemptedConnect.current = true;
    const ws = new WebSocket(`${WS_BASE}/ws/fleet?token=${token}`);
    wsRef.current = ws;
    setWsStatus('connecting');
    ws.onopen    = () => { if (isMounted.current) { setWsStatus('connected'); reconnectCount.current = 0; } };
    ws.onmessage = (evt) => handleMessageRef.current(evt.data as string);
    ws.onclose   = () => { if (isMounted.current) { setWsStatus('disconnected'); scheduleReconnect(); } };
    ws.onerror   = () => { if (isMounted.current) { setWsStatus('error'); ws.close(); } };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  function scheduleReconnect() {
    if (reconnectCount.current >= MAX_RECONNECT_ATTEMPTS) return;
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    reconnectTimer.current = setTimeout(() => {
      if (!isMounted.current) return;
      reconnectCount.current += 1;
      connect();
    }, RECONNECT_DELAY_MS);
  }

  useEffect(() => {
    isMounted.current = true;
    connect();
    return () => {
      isMounted.current = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  // ── Datos derivados ────────────────────────────────────────────────────────
  const vehicleList = Array.from(vehicles.values()).sort((a, b) => {
    const order: Record<VehicleStatus, number> = { critical: 0, warning: 1, ok: 2, offline: 3 };
    return order[a.status] - order[b.status];
  });

  const activeCount = vehicleList.filter((v) => v.status !== 'offline').length;

  const mapVehicles: MapVehicle[] = vehicleList.map((v) => ({
    id: v.id,
    name: v.name !== v.id ? v.name : v.id,
    plate: v.plate, lat: v.lat, lng: v.lng, status: v.status,
  }));

  const selectedVehicle = selectedId ? vehicles.get(selectedId) ?? null : null;
  const selectedHistory = selectedId ? (sensorHistory.get(selectedId) ?? []) : [];

  function handleVehiclePress(id: string) {
    setSelectedId((prev) => (prev === id ? null : id));
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Barra superior: WS status + Rol + Logout */}
      <View style={styles.topBar}>
        <View style={styles.wsGroup}>
          <View style={[styles.wsDot, { backgroundColor: STATUS_COLORS[wsStatus === 'connected' ? 'ok' : wsStatus === 'connecting' ? 'warning' : 'critical'] }]} />
          <Text style={[styles.wsLabel, { color: STATUS_COLORS[wsStatus === 'connected' ? 'ok' : wsStatus === 'connecting' ? 'warning' : 'critical'] }]}>
            {WS_STATUS_LABELS[wsStatus]}
          </Text>
        </View>
        <View style={styles.topBarRight}>
          {userRole && (
            <View style={[
              styles.roleBadge,
              userRole === 'admin'
                ? { backgroundColor: 'rgba(99,102,241,0.15)', borderColor: 'rgba(99,102,241,0.4)' }
                : { backgroundColor: 'rgba(59,130,246,0.15)', borderColor: 'rgba(59,130,246,0.4)' },
            ]}>
              <Text style={[
                styles.roleBadgeText,
                { color: userRole === 'admin' ? '#6366F1' : '#3B82F6' },
              ]}>
                {userRole === 'admin' ? 'Admin' : 'Operador'}
              </Text>
            </View>
          )}
          <Pressable onPress={handleLogout} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Salir →</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

      {/* Banner de modo offline */}
        {isOffline && <OfflineBanner />}

        {/* Mapa + overlay de conteo */}
        <View style={styles.mapWrapper}>
          <FleetMapView
            vehicles={mapVehicles}
            selectedVehicleId={selectedId}
            height={220}
          />
          {/* Overlay: vehículos activos */}
          <View style={styles.mapOverlay} pointerEvents="none">
            <View style={styles.mapBadge}>
              <View style={[styles.mapBadgeDot, { backgroundColor: activeCount > 0 ? '#22C55E' : '#6B7280' }]} />
              <Text style={styles.mapBadgeText}>
                {activeCount} activo{activeCount !== 1 ? 's' : ''}
              </Text>
            </View>
          </View>
        </View>

        {/* Barra de selección */}
        {selectedVehicle ? (
          <View style={styles.selectionBar}>
            <Text style={styles.selectionLabel} numberOfLines={1}>
              {selectedVehicle.name !== selectedVehicle.id ? selectedVehicle.name : selectedVehicle.id}
            </Text>
            <Pressable onPress={() => setSelectedId(null)} style={styles.deselectBtn}>
              <Text style={styles.deselectText}>✕ Deseleccionar</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Lista de vehículos */}
        {vehicleList.length === 0 ? (
          <EmptyState wsStatus={wsStatus} />
        ) : (
          <View style={styles.list}>
            {vehicleList.map((v, i) => (
              <React.Fragment key={v.id}>
                {i > 0 && <View style={styles.separator} />}
                <VehicleRow vehicle={v} isSelected={v.id === selectedId} onPress={handleVehiclePress} />
              </React.Fragment>
            ))}
          </View>
        )}

        {/* Gráfico de historial */}
        {selectedVehicle && (
          <View style={styles.chartSection}>
            <Text style={styles.chartSectionTitle}>
              Historial de sensores — {selectedVehicle.name !== selectedVehicle.id ? selectedVehicle.name : selectedVehicle.id}
            </Text>
            <SensorChartView
              vehicleName={selectedVehicle.name}
              data={selectedHistory}
              height={220}
            />
          </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Sub-componentes ──────────────────────────────────────────────────────────

function OfflineBanner() {
  return (
    <View style={styles.offlineBanner}>
      <Text style={styles.offlineBannerText}>Sin conexión</Text>
      <Text style={styles.offlineBannerSub}> — mostrando datos en caché</Text>
    </View>
  );
}

function VehicleRow({
  vehicle,
  isSelected,
  onPress,
}: {
  vehicle: VehicleState;
  isSelected: boolean;
  onPress: (id: string) => void;
}) {
  const statusColor = STATUS_COLORS[vehicle.status];
  const fuelPercent = Math.min(100, Math.max(0,
    (vehicle.fuelLevelLiters / vehicle.fuelCapacityLiters) * 100));
  const displayName = vehicle.name !== vehicle.id ? vehicle.name : vehicle.id;

  return (
    <Pressable
      onPress={() => onPress(vehicle.id)}
      style={({ pressed }) => [
        styles.card,
        isSelected && styles.cardSelected,
        pressed && styles.cardPressed,
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <View style={{ flex: 1 }}>
            <Text style={styles.vehicleName}>{displayName}</Text>
            {vehicle.plate !== '—' && (
              <Text style={styles.vehicleSubtitle}>{vehicle.plate} · {vehicle.deviceId}</Text>
            )}
          </View>
        </View>
        <View style={[styles.badge, { backgroundColor: `${statusColor}22`, borderColor: `${statusColor}66` }]}>
          <Text style={[styles.badgeText, { color: statusColor }]}>{vehicle.status.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.fuelRow}>
        <Text style={styles.fuelLabel}>Combustible</Text>
        <Text style={[styles.fuelValue, { color: statusColor }]}>{fuelPercent.toFixed(0)}%</Text>
      </View>
      <View style={styles.fuelBarBg}>
        <View style={[styles.fuelBarFill, { width: `${fuelPercent}%` as any, backgroundColor: statusColor }]} />
      </View>

      <View style={styles.metricsRow}>
        <MetricChip label="Velocidad"  value={`${vehicle.speed.toFixed(0)} km/h`} />
        <MetricChip label="Temp."      value={`${vehicle.temperature.toFixed(0)} °C`} />
        {vehicle.autonomyHours !== null && (
          <MetricChip label="Autonomía" value={`${vehicle.autonomyHours.toFixed(1)} h`} color={statusColor} />
        )}
      </View>
    </Pressable>
  );
}

function MetricChip({ label, value, color = '#8B90A8' }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipLabel}>{label}</Text>
      <Text style={[styles.chipValue, { color }]}>{value}</Text>
    </View>
  );
}

function EmptyState({ wsStatus }: { wsStatus: WsStatus }) {
  if (wsStatus === 'connecting') {
    return (
      <View style={styles.emptyState}>
        <ActivityIndicator color="#6366F1" size="large" />
        <Text style={styles.emptyText}>Conectando al servidor…</Text>
      </View>
    );
  }
  if (wsStatus === 'connected') {
    return (
      <View style={styles.emptyState}>
        <View style={styles.emptyIconRow}>
          <View style={[styles.emptyDot, { backgroundColor: '#22C55E' }]} />
          <Text style={[styles.emptyText, { color: '#22C55E' }]}>Conectado</Text>
        </View>
        <Text style={styles.emptyText}>Sin vehículos activos</Text>
        <Text style={styles.emptySubtext}>
          Ingesta una lectura en POST /sensors/ingest{'\n'}para ver vehículos aquí
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyText}>Sin conexión al servidor</Text>
      <Text style={styles.emptySubtext}>Reintentando automáticamente…</Text>
    </View>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F1117' },
  scroll:    { flexGrow: 1, paddingBottom: 32 },

  // Barra superior
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#1A1D27',
    borderBottomWidth: 1, borderBottomColor: '#2E3147',
  },
  wsGroup:  { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wsDot:    { width: 7, height: 7, borderRadius: 9999 },
  wsLabel:  { fontSize: 12, fontWeight: '500' },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 9999,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  logoutBtn: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 6, borderWidth: 1,
    borderColor: 'rgba(107,114,128,0.4)',
  },
  logoutText: { fontSize: 11, color: '#8B90A8', fontWeight: '500' },

  // Mapa + overlay
  mapWrapper: { position: 'relative' },
  mapOverlay: {
    position: 'absolute', top: 10, left: 10,
  },
  mapBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(15,17,23,0.75)',
    borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(46,49,71,0.9)',
  },
  mapBadgeDot:  { width: 6, height: 6, borderRadius: 9999 },
  mapBadgeText: { fontSize: 11, color: '#F0F2FF', fontWeight: '500' },

  // Selección
  selectionBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: 'rgba(99,102,241,0.08)',
    borderBottomWidth: 1, borderBottomColor: 'rgba(99,102,241,0.2)',
  },
  selectionLabel: { fontSize: 13, fontWeight: '500', color: '#6366F1', flex: 1 },
  deselectBtn: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 6, borderWidth: 1, borderColor: 'rgba(99,102,241,0.4)',
  },
  deselectText: { fontSize: 11, color: '#6366F1', fontWeight: '500' },

  // Lista
  list:      { padding: 16 },
  separator: { height: 8 },

  // Cards
  card: {
    backgroundColor: '#1A1D27', borderWidth: 1,
    borderColor: '#2E3147', borderRadius: 8, padding: 16, gap: 10,
  },
  cardSelected: { borderColor: 'rgba(99,102,241,0.6)', backgroundColor: 'rgba(99,102,241,0.05)' },
  cardPressed:  { borderColor: 'rgba(99,102,241,0.4)' },
  cardHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  statusDot:    { width: 8, height: 8, borderRadius: 9999, flexShrink: 0 },
  vehicleName:  { fontSize: 14, fontWeight: '500', color: '#F0F2FF' },
  vehicleSubtitle: { fontSize: 11, color: '#4A4F6A', marginTop: 1 },
  badge:        { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9999, borderWidth: 1, flexShrink: 0 },
  badgeText:    { fontSize: 10, fontWeight: '500', letterSpacing: 0.5 },

  fuelRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fuelLabel:  { fontSize: 11, color: '#8B90A8' },
  fuelValue:  { fontSize: 12, fontWeight: '500' },
  fuelBarBg:  { height: 4, backgroundColor: '#2E3147', borderRadius: 9999, overflow: 'hidden' },
  fuelBarFill: { height: '100%', borderRadius: 9999 },

  metricsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip:        { backgroundColor: '#242736', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, gap: 2 },
  chipLabel:  { fontSize: 10, color: '#4A4F6A' },
  chipValue:  { fontSize: 12, fontWeight: '500' },

  // Gráfico
  chartSection: { marginHorizontal: 16, marginTop: 8, gap: 8 },
  chartSectionTitle: {
    fontSize: 11, fontWeight: '500', color: '#8B90A8',
    textTransform: 'uppercase', letterSpacing: 0.5,
  },

  // Offline banner
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(107,114,128,0.12)',
    borderLeftWidth: 3,
    borderLeftColor: '#6B7280',
  },
  offlineBannerText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  offlineBannerSub: {
    fontSize: 13,
    fontWeight: '400',
    color: '#4A4F6A',
  },

  // Empty
  emptyState:   { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 48 },
  emptyText:    { fontSize: 14, color: '#8B90A8' },
  emptySubtext: { fontSize: 12, color: '#4A4F6A', textAlign: 'center', lineHeight: 18 },
  emptyIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emptyDot:     { width: 8, height: 8, borderRadius: 9999 },
});
