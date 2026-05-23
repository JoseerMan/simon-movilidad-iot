/**
 * FuelChart.tsx — Gráfico histórico de combustible y velocidad.
 *
 * Usa Recharts con tema oscuro según DESIGN.md:
 * - Fondo: transparente sobre bg-surface
 * - Grid: border-default (#2E3147), solo horizontal
 * - Línea combustible: status-warning (#F59E0B)
 * - Línea velocidad: status-info (#3B82F6)
 * - Zona crítica combustible (<15%): fill status-critical al 10%
 * - Tooltip: bg-elevated, border-default, texto text-primary
 * - Sin datos mock: cuando no hay datos muestra estado vacío real
 */

'use client';

import { useState, useEffect } from 'react';

import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  type TooltipProps,
} from 'recharts';
import type { CachedSensorData } from '@/hooks/useOfflineCache';

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface ChartDataPoint {
  time: string;       // label de eje X
  fuel: number;       // 0–100 (%)
  speed: number;      // km/h
  timestamp: number;
}

interface FuelChartProps {
  vehicleId?: string;
  data: CachedSensorData[];
  height?: number;
}

// ─── Transformación de datos ──────────────────────────────────────────────────

function toChartData(rawData: CachedSensorData[]): ChartDataPoint[] {
  return [...rawData]
    .filter((d) => d.fuelLevel > 0 || d.speed > 0)
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((d) => ({
      time: new Date(d.timestamp).toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      fuel: Math.min(100, Math.max(0, Math.round(d.fuelLevel * 100))),
      speed: Math.round(d.speed),
      timestamp: d.timestamp,
    }));
}

// ─── Tick personalizado del eje X ─────────────────────────────────────────────

interface CustomTickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
  isMobile?: boolean;
}

function XTick({ x = 0, y = 0, payload, isMobile = false }: CustomTickProps) {
  if (isMobile) {
    return (
      <g transform={`translate(${x},${y})`}>
        <text
          x={0}
          y={0}
          dy={4}
          textAnchor="end"
          fill="#8B90A8"
          fontSize={10}
          fontFamily="JetBrains Mono, monospace"
          transform="rotate(-40)"
        >
          {payload?.value}
        </text>
      </g>
    );
  }
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill="#8B90A8"
        fontSize={11}
        fontFamily="JetBrains Mono, monospace"
      >
        {payload?.value}
      </text>
    </g>
  );
}

// ─── Tooltip personalizado ────────────────────────────────────────────────────

function CustomTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;

  return (
    <div
      style={{
        background: '#242736',
        border: '1px solid #2E3147',
        borderRadius: '8px',
        padding: '10px 14px',
        fontSize: '12px',
        color: '#F0F2FF',
      }}
    >
      <p style={{ margin: '0 0 6px', color: '#8B90A8', fontFamily: 'JetBrains Mono, monospace' }}>
        {label}
      </p>
      {payload.map((entry) => (
        <p key={entry.dataKey} style={{ margin: '2px 0', color: entry.color }}>
          {entry.dataKey === 'fuel' ? 'Combustible' : 'Velocidad'}:{' '}
          <strong>
            {entry.value}
            {entry.dataKey === 'fuel' ? '%' : ' km/h'}
          </strong>
        </p>
      ))}
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function FuelChart({ vehicleId, data, height = 220 }: FuelChartProps) {
  const chartData = toChartData(data);
  const isEmpty = chartData.length === 0;

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    setIsMobile(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const chartWidth = isMobile ? 340 : 860;
  const tickInterval = (() => {
    if (isEmpty) return 0;
    if (isMobile) {
      return Math.max(1, Math.ceil((chartData.length - 1) / 4));
    }
    const maxTicks = Math.floor(chartWidth / 64);
    if (chartData.length <= maxTicks) return 0;
    return Math.ceil(chartData.length / maxTicks) - 1;
  })();

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-default)',
        borderRadius: '8px',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      {/* Cabecera */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Historial de sensores
          </span>
          {vehicleId && (
            <span
              style={{
                fontSize: '11px',
                color: 'var(--text-secondary)',
                fontFamily: 'JetBrains Mono, monospace',
              }}
            >
              {vehicleId}
            </span>
          )}
        </div>
        {!vehicleId && !isEmpty && (
          <span
            style={{
              background: 'rgba(59,130,246,0.12)',
              color: '#3B82F6',
              border: '1px solid rgba(59,130,246,0.3)',
              borderRadius: '9999px',
              padding: '2px 8px',
              fontSize: '11px',
              fontWeight: 500,
            }}
          >
            Toda la flota
          </span>
        )}
      </div>

      {/* Leyenda manual */}
      <div style={{ display: 'flex', gap: '16px' }}>
        <LegendItem color="#F59E0B" label="Combustible (%)" />
        <LegendItem color="#3B82F6" label="Velocidad (km/h)" />
        <LegendItem color="rgba(239,68,68,0.3)" label="Zona crítica (<15%)" dashed />
      </div>

      {/* Estado vacío */}
      {isEmpty ? (
        <div
          style={{
            height,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            color: 'var(--text-disabled)',
          }}
        >
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" opacity={0.4}>
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
          </svg>
          <span style={{ fontSize: '13px', fontWeight: 500 }}>
            {vehicleId ? 'Sin datos de sensores para este vehículo' : 'Selecciona un vehículo o espera datos en tiempo real'}
          </span>
          <span style={{ fontSize: '11px' }}>
            Los datos aparecerán cuando el backend envíe lecturas vía WebSocket
          </span>
        </div>
      ) : (
        /* Gráfico */
        <ResponsiveContainer width="100%" height={height}>
          <ComposedChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="0" stroke="#2E3147" vertical={false} />
            <XAxis
              dataKey="time"
              tick={<XTick isMobile={isMobile} />}
              axisLine={false}
              tickLine={false}
              interval={tickInterval}
              height={isMobile ? 52 : undefined}
            />
            <YAxis
              yAxisId="fuel"
              domain={[0, 100]}
              tick={{ fill: '#8B90A8', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v}%`}
            />
            <YAxis
              yAxisId="speed"
              orientation="right"
              domain={[0, 'auto']}
              tick={{ fill: '#8B90A8', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => `${v}`}
            />
            <ReferenceLine
              yAxisId="fuel"
              y={15}
              stroke="#EF4444"
              strokeDasharray="4 4"
              strokeOpacity={0.5}
            />
            <Area
              yAxisId="fuel"
              type="monotone"
              dataKey="fuel"
              fill="rgba(239,68,68,0.08)"
              stroke="none"
              activeDot={false}
              legendType="none"
            />
            <Line
              yAxisId="fuel"
              type="monotone"
              dataKey="fuel"
              stroke="#F59E0B"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: '#F59E0B', stroke: '#1A1D27', strokeWidth: 2 }}
            />
            <Line
              yAxisId="speed"
              type="monotone"
              dataKey="speed"
              stroke="#3B82F6"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, fill: '#3B82F6', stroke: '#1A1D27', strokeWidth: 2 }}
            />
            <Tooltip content={<CustomTooltip />} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

// ─── Sub-componente leyenda ───────────────────────────────────────────────────

function LegendItem({
  color,
  label,
  dashed = false,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <div
        style={{
          width: '20px',
          height: '2px',
          background: dashed ? 'none' : color,
          borderTop: dashed ? `2px dashed ${color}` : 'none',
          borderRadius: '1px',
          flexShrink: 0,
        }}
      />
      <span style={{ fontSize: '11px', color: '#8B90A8', fontWeight: 500 }}>{label}</span>
    </div>
  );
}
