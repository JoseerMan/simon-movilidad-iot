/**
 * VehicleCard.tsx — Tarjeta resumen de un vehículo de la flota.
 *
 * Muestra: nombre, estado, combustible, velocidad y temperatura.
 * Colores de estado según DESIGN.md: status-ok / warning / critical / offline.
 * Para rol 'user': device_id enmascarado (DEV-****-XXXX).
 */

'use client';

import type { CachedSensorData } from '@/hooks/useOfflineCache';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type VehicleStatus = 'ok' | 'warning' | 'critical' | 'offline';

export interface Vehicle {
  id: string;
  deviceId: string;       // puede estar enmascarado para rol 'user'
  name: string;
  plate: string;
  status: VehicleStatus;
  fuelCapacityLiters?: number;
  sensorData?: CachedSensorData | null;
}

interface VehicleCardProps {
  vehicle: Vehicle;
  isSelected?: boolean;
  onClick?: (vehicleId: string) => void;
}

// ─── Helpers de estilo de estado ──────────────────────────────────────────────

const STATUS_COLORS: Record<VehicleStatus, string> = {
  ok:       '#22C55E',
  warning:  '#F59E0B',
  critical: '#EF4444',
  offline:  '#6B7280',
};

const STATUS_LABELS: Record<VehicleStatus, string> = {
  ok:       'Operativo',
  warning:  'Advertencia',
  critical: 'Crítico',
  offline:  'Sin señal',
};

function statusBadgeStyle(status: VehicleStatus): React.CSSProperties {
  const color = STATUS_COLORS[status];
  return {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '2px 8px',
    borderRadius: '9999px',
    background: `${color}26`,       // ~15% opacidad
    border: `1px solid ${color}66`, // ~40% opacidad
    color,
    fontSize: '12px',
    fontWeight: 500,
  };
}

// ─── Barra de combustible ─────────────────────────────────────────────────────

function FuelBar({ level }: { level: number }) {
  const pct = Math.round(level * 100);
  const color =
    level < 0.15 ? '#EF4444' :
    level < 0.30 ? '#F59E0B' :
    '#22C55E';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div
        style={{
          flex: 1,
          height: '4px',
          borderRadius: '9999px',
          background: '#2E3147',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: color,
            borderRadius: '9999px',
            transition: 'width 0.4s ease',
          }}
        />
      </div>
      <span style={{ fontSize: '11px', color: '#8B90A8', minWidth: '32px', textAlign: 'right' }}>
        {pct}%
      </span>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function VehicleCard({ vehicle, isSelected = false, onClick }: VehicleCardProps) {
  const { id, deviceId, name, plate, status, sensorData } = vehicle;

  const cardStyle: React.CSSProperties = {
    background: 'var(--bg-surface)',
    border: isSelected
      ? '1px solid rgba(99,102,241,0.5)'
      : '1px solid var(--border-default)',
    borderRadius: '8px',
    padding: '16px',
    cursor: onClick ? 'pointer' : 'default',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    transition: 'border-color 0.15s ease',
  };

  return (
    <div
      style={cardStyle}
      onClick={() => onClick?.(id)}
      onMouseEnter={(e) => {
        if (!isSelected) {
          (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(99,102,241,0.3)';
        }
      }}
      onMouseLeave={(e) => {
        if (!isSelected) {
          (e.currentTarget as HTMLDivElement).style.borderColor = 'var(--border-default)';
        }
      }}
    >
      {/* Encabezado */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: '16px', fontWeight: 500, color: 'var(--text-primary)' }}>
            {name}
          </span>
          <span
            style={{
              fontSize: '11px',
              color: 'var(--text-secondary)',
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {plate} · {deviceId}
          </span>
        </div>
        <span style={statusBadgeStyle(status)}>{STATUS_LABELS[status]}</span>
      </div>

      {/* Métricas de sensor */}
      {sensorData ? (
        <>
          {/* Combustible */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-secondary)' }}>
              Combustible
            </span>
            <FuelBar level={sensorData.fuelLevel} />
          </div>

          {/* Velocidad y temperatura */}
          <div style={{ display: 'flex', gap: '16px' }}>
            <MetricChip label="Velocidad" value={`${Math.round(sensorData.speed)} km/h`} />
            <MetricChip label="Temperatura" value={`${Math.round(sensorData.temperature)}°C`} />
          </div>

          {/* Coordenadas */}
          <span
            style={{
              fontSize: '11px',
              color: 'var(--text-disabled)',
              fontFamily: 'JetBrains Mono, monospace',
            }}
          >
            {sensorData.lat.toFixed(5)}, {sensorData.lng.toFixed(5)}
          </span>
        </>
      ) : (
        <div
          style={{
            height: '48px',
            background: 'var(--bg-elevated)',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span style={{ fontSize: '12px', color: 'var(--text-disabled)' }}>Sin datos recientes</span>
        </div>
      )}
    </div>
  );
}

// ─── Sub-componente métrica ───────────────────────────────────────────────────

function MetricChip({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        flex: 1,
        background: 'var(--bg-elevated)',
        borderRadius: '4px',
        padding: '8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      }}
    >
      <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500 }}>
        {label}
      </span>
      <span style={{ fontSize: '14px', color: 'var(--text-primary)', fontWeight: 400 }}>
        {value}
      </span>
    </div>
  );
}
