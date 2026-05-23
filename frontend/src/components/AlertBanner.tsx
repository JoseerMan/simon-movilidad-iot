/**
 * AlertBanner.tsx — Banner de alertas críticas de combustible.
 *
 * La decisión de visibilidad se toma aquí: getCurrentUser().role === 'admin'
 * antes de renderizar cualquier cosa. El usuario de rol 'user' nunca ve este
 * componente — ni siquiera recibe los eventos fuel_alert en su dashboard.
 *
 * Flujo de la alerta hasta esta pantalla:
 *   POST /sensors/ingest → fuel_predictor → ws_manager.broadcast(fuel_alert)
 *   → useWebSocket → writeAlert(IndexedDB) → getRecentAlerts() → aquí
 *
 * Estilo: DESIGN.md — bg status-critical 10%, border-left 3px solid status-critical.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import { getCurrentUser } from '@/lib/auth';
import { useOfflineCache, type CachedAlert } from '@/hooks/useOfflineCache';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTimeAgo(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'hace un momento';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  return `hace ${diffH}h`;
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface VehicleRef {
  id: string;
  name: string;
  plate: string;
  deviceId: string;
}

// ─── Componente ───────────────────────────────────────────────────────────────

interface AlertBannerProps {
  /** Alertas extra recibidas en tiempo real via WS (se fusionan con la caché) */
  liveAlerts?: CachedAlert[];
  /** Vehículos de la flota para mostrar nombre, placa y device ID en cada alerta */
  vehicles?: VehicleRef[];
}

export default function AlertBanner({ liveAlerts = [], vehicles = [] }: AlertBannerProps) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [alerts, setAlerts] = useState<CachedAlert[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { getRecentAlerts } = useOfflineCache();

  const vehicleMap = useMemo(() => {
    const map = new Map<string, VehicleRef>();
    for (const v of vehicles) map.set(v.id, v);
    return map;
  }, [vehicles]);

  // Verificar rol — solo admins ven este componente
  useEffect(() => {
    const user = getCurrentUser();
    setIsAdmin(user?.role === 'admin');
  }, []);

  // Cargar alertas de caché + fusionar con las live
  useEffect(() => {
    if (!isAdmin) return;

    async function loadAlerts() {
      // Pequeño delay para garantizar que writeAlert() en useWebSocket
      // haya terminado de persistir antes de leer IndexedDB
      await new Promise(r => setTimeout(r, 50));
      const cached = await getRecentAlerts();

      // Deduplicar liveAlerts contra cached por ventana de 10s:
      // Si la alerta ya está en IndexedDB (escrita por useWebSocket),
      // descartar la copia de liveAlerts para evitar duplicados visuales.
      const cachedKeys = new Set(
        cached.map(a => `${a.vehicleId}:${Math.floor(a.timestamp / 10_000)}`)
      );
      const onlyLive = liveAlerts.filter(
        a => !cachedKeys.has(`${a.vehicleId}:${Math.floor(a.timestamp / 10_000)}`)
      );

      const all = [...onlyLive, ...cached];
      all.sort((a, b) => b.timestamp - a.timestamp);
      setAlerts(all);
    }

    loadAlerts();
  }, [isAdmin, liveAlerts, getRecentAlerts]);

  if (!isAdmin) return null;

  const visibleAlerts = alerts.filter(
    (a) => !dismissed.has(`${a.vehicleId}:${a.timestamp}`)
  );

  if (visibleAlerts.length === 0) return null;

  const criticalCount = visibleAlerts.filter((a) => a.type === 'critical').length;
  const warningCount  = visibleAlerts.filter((a) => a.type === 'warning').length;

  return (
    <div style={styles.wrapper}>
      {/* Cabecera — clickeable para colapsar */}
      <div
        style={styles.header}
        onClick={() => setIsCollapsed((p) => !p)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && setIsCollapsed((p) => !p)}
        aria-expanded={!isCollapsed}
      >
        <div style={styles.headerLeft}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <span style={styles.headerTitle}>
            {criticalCount > 0 && (
              <span style={styles.criticalPill}>{criticalCount} crítica{criticalCount > 1 ? 's' : ''}</span>
            )}
            {warningCount > 0 && (
              <span style={styles.warningPill}>{warningCount} preventiva{warningCount > 1 ? 's' : ''}</span>
            )}
            <span style={styles.headerText}>— Solo visible para administradores</span>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            style={styles.dismissAllBtn}
            onClick={(e) => {
              e.stopPropagation();
              setDismissed(new Set(alerts.map((a) => `${a.vehicleId}:${a.timestamp}`)));
            }}
            type="button"
          >
            Descartar todas
          </button>
          <span style={styles.collapseChevron} aria-hidden="true">
            {isCollapsed ? '▶' : '▼'}
          </span>
        </div>
      </div>

      {/* Lista de alertas — animación suave al colapsar */}
      <div style={{
        overflow: 'hidden',
        maxHeight: isCollapsed ? '0px' : '320px',
        transition: 'max-height 0.3s ease',
      }}>
        <div style={styles.list}>
          {visibleAlerts.map((alert) => {
            const isCritical = alert.type === 'critical';
            const accentColor = isCritical ? '#EF4444' : '#F59E0B';
            const key = `${alert.vehicleId}:${alert.timestamp}`;
            const vInfo = vehicleMap.get(alert.vehicleId);

            return (
              <div
                key={key}
                style={{ ...styles.alertRow, borderLeftColor: accentColor }}
              >
                <div style={styles.alertInfo}>
                  <span style={{ ...styles.alertType, color: accentColor }}>
                    {isCritical ? '⚠ CRÍTICO' : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" height="13px" viewBox="0 -960 960 960" width="13px" fill="#F59E0B" aria-hidden="true">
                          <path d="m422-232 207-248H469l29-227-185 267h139l-30 208ZM320-80l40-280H160l360-520h80l-40 320h240L400-80h-80Zm151-390Z"/>
                        </svg>
                        Preventiva
                      </span>
                    )}
                  </span>

                  {/* Nombre del vehículo */}
                  <span style={styles.alertVehicle}>
                    {vInfo?.name ?? `Vehículo ${alert.vehicleId.slice(0, 8)}`}
                  </span>

                  {/* Badges: placa + device ID */}
                  {vInfo && (
                    <div style={styles.badgeRow}>
                      <span style={styles.badge}>{vInfo.plate}</span>
                      <span style={{ ...styles.badge, fontFamily: 'JetBrains Mono, monospace' }}>
                        {vInfo.deviceId}
                      </span>
                    </div>
                  )}

                  <span style={styles.alertDetail}>
                    Autonomía:{' '}
                    <strong style={{ color: accentColor }}>
                      {alert.autonomyHours.toFixed(1)}h
                    </strong>
                  </span>
                </div>
                <div style={styles.alertRight}>
                  <span style={styles.alertTime}>{formatTimeAgo(alert.timestamp)}</span>
                  <button
                    style={styles.dismissBtn}
                    onClick={() =>
                      setDismissed((prev) => {
                        const next = new Set(prev);
                        next.add(key);
                        return next;
                      })
                    }
                    type="button"
                    aria-label="Descartar alerta"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Estilos (DESIGN.md) ──────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    background: 'rgba(239,68,68,0.08)',
    border: '1px solid rgba(239,68,68,0.25)',
    borderLeft: '3px solid #EF4444',
    borderRadius: '8px',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 16px',
    borderBottom: '1px solid rgba(239,68,68,0.15)',
    cursor: 'pointer',
    userSelect: 'none',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  headerTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
  },
  headerText: {
    color: 'var(--text-secondary)',
    fontWeight: 400,
  },
  criticalPill: {
    background: 'rgba(239,68,68,0.15)',
    color: '#EF4444',
    border: '1px solid rgba(239,68,68,0.4)',
    borderRadius: '9999px',
    padding: '1px 8px',
    fontSize: '11px',
    fontWeight: 600,
  },
  warningPill: {
    background: 'rgba(245,158,11,0.15)',
    color: '#F59E0B',
    border: '1px solid rgba(245,158,11,0.4)',
    borderRadius: '9999px',
    padding: '1px 8px',
    fontSize: '11px',
    fontWeight: 600,
  },
  dismissAllBtn: {
    background: 'none',
    border: '1px solid var(--border-default)',
    borderRadius: '4px',
    color: 'var(--text-secondary)',
    fontSize: '11px',
    fontWeight: 500,
    padding: '3px 10px',
    cursor: 'pointer',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  collapseChevron: {
    fontSize: '10px',
    color: 'var(--text-disabled)',
    width: '16px',
    textAlign: 'center',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '8px',
    maxHeight: '280px',
    overflowY: 'auto',
  },
  alertRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '10px 14px',
    borderLeft: '3px solid',
    borderRadius: '0 6px 6px 0',
    background: 'rgba(15,17,23,0.4)',
    border: '1px solid rgba(239,68,68,0.10)',
  },
  alertInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  alertType: {
    fontSize: '11px',
    fontWeight: 600,
    letterSpacing: '0.05em',
  },
  alertVehicle: {
    fontSize: '13px',
    color: 'var(--text-primary)',
    fontWeight: 500,
  },
  alertCode: {
    fontFamily: 'JetBrains Mono, monospace',
    fontSize: '12px',
    color: 'var(--text-primary)',
    background: 'var(--bg-elevated)',
    padding: '1px 4px',
    borderRadius: '3px',
  },
  badgeRow: {
    display: 'flex',
    gap: '5px',
    flexWrap: 'wrap' as const,
    marginTop: '1px',
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '1px 7px',
    borderRadius: '4px',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border-default)',
    color: 'var(--text-secondary)',
    fontSize: '10px',
    fontWeight: 500,
    letterSpacing: '0.02em',
  },
  alertDetail: {
    fontSize: '12px',
    color: 'var(--text-secondary)',
    marginTop: '2px',
  },
  alertRight: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
    flexShrink: 0,
    marginLeft: '12px',
  },
  alertTime: {
    fontSize: '11px',
    color: 'var(--text-disabled)',
    fontFamily: 'JetBrains Mono, monospace',
  },
  dismissBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-disabled)',
    fontSize: '16px',
    cursor: 'pointer',
    padding: '0 4px',
    lineHeight: 1,
    fontFamily: 'Inter, system-ui, sans-serif',
  },
};
