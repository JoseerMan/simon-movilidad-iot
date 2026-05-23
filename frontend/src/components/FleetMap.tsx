/**
 * FleetMap.tsx — Mapa interactivo de la flota con MapLibre GL JS.
 *
 * DESIGN.md:
 * - Estilo base: dark-matter (CartoDB)
 * - Marcadores: círculo 12px, color según status-{estado}
 * - Marcador activo: anillo exterior 4px al 40% de opacidad
 * - Regla CLAUDE.md: único lugar donde se renderizan componentes de mapa
 */

'use client';

import { useEffect, useRef, useCallback } from 'react';
import type { VehicleStatus } from './VehicleCard';

// MapLibre solo existe en el browser; importación dinámica evita SSR crash
let maplibregl: typeof import('maplibre-gl') | null = null;

// Inyectar CSS de maplibre una sola vez en el browser
if (typeof window !== 'undefined') {
  if (!document.querySelector('#maplibre-css')) {
    const link = document.createElement('link');
    link.id = 'maplibre-css';
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/maplibre-gl@4.3.2/dist/maplibre-gl.css';
    document.head.appendChild(link);
  }
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface MapVehicle {
  id: string;
  lat: number;
  lng: number;
  status: VehicleStatus;
  label?: string;
}

interface FleetMapProps {
  vehicles: MapVehicle[];
  selectedVehicleId?: string | null;
  onVehicleClick?: (vehicleId: string) => void;
  height?: number | string;
}

// ─── Colores de estado (DESIGN.md) ───────────────────────────────────────────

const STATUS_COLORS: Record<VehicleStatus, string> = {
  ok:       '#22C55E',
  warning:  '#F59E0B',
  critical: '#EF4444',
  offline:  '#6B7280',
};

// ─── SVG marcador ─────────────────────────────────────────────────────────────

function createMarkerSvg(color: string, isActive: boolean): string {
  const outerR = isActive ? 20 : 12;
  const innerR = 12;
  const svg = isActive
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${outerR * 2}" height="${outerR * 2}" viewBox="0 0 ${outerR * 2} ${outerR * 2}">
        <circle cx="${outerR}" cy="${outerR}" r="${outerR - 1}" fill="${color}66" stroke="none"/>
        <circle cx="${outerR}" cy="${outerR}" r="${innerR}" fill="${color}" stroke="#0F1117" stroke-width="2"/>
       </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${innerR * 2}" height="${innerR * 2}" viewBox="0 0 ${innerR * 2} ${innerR * 2}">
        <circle cx="${innerR}" cy="${innerR}" r="${innerR - 1}" fill="${color}" stroke="#0F1117" stroke-width="2"/>
       </svg>`;
  return svg;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function FleetMap({
  vehicles,
  selectedVehicleId,
  onVehicleClick,
  height = 380,
}: FleetMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markersRef = useRef<Map<string, any>>(new Map());
  const onClickRef = useRef(onVehicleClick);
  onClickRef.current = onVehicleClick;

  // Ref mutable al callback updateMarkers — permite que initMap() llame a la
  // versión más reciente sin añadir updateMarkers como dep del useEffect de init
  // (lo que reinicializaría el mapa en cada cambio de vehículos).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateMarkersRef = useRef<() => void>(() => {});

  // Inicializar mapa
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!containerRef.current) return;
    if (mapRef.current) return; // ya inicializado

    async function initMap() {
      maplibregl = await import('maplibre-gl');

      if (!containerRef.current) return;

      // Centro inicial: Bogotá (sede de Simón Movilidad)
      mapRef.current = new maplibregl.Map({
        container: containerRef.current,
        style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
        center: [-74.0721, 4.7109],
        zoom: 11,
        attributionControl: false,
      });

      mapRef.current.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        'top-right'
      );

      // Dibujar marcadores en cuanto el estilo esté listo.
      // Usa la ref para leer el callback más reciente en el momento del evento,
      // garantizando que los vehículos cargados vía REST ya están en el closure.
      mapRef.current.once('load', () => updateMarkersRef.current());
    }

    initMap();

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Actualizar marcadores cuando cambian vehículos o selección
  const updateMarkers = useCallback(() => {
    if (!mapRef.current || !maplibregl) return;

    const currentIds = new Set(vehicles.map((v) => v.id));

    // Eliminar marcadores de vehículos que ya no están
    markersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });

    vehicles.forEach((vehicle) => {
      const isActive = vehicle.id === selectedVehicleId;
      const color = STATUS_COLORS[vehicle.status];
      const svg = createMarkerSvg(color, isActive);
      const dataUrl = svgToDataUrl(svg);
      const size = isActive ? 40 : 24;

      const existing = markersRef.current.get(vehicle.id);

      if (existing) {
        // Actualizar posición y aspecto
        existing.setLngLat([vehicle.lng, vehicle.lat]);
        const el = existing.getElement() as HTMLImageElement;
        el.src = dataUrl;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
      } else {
        // Crear nuevo marcador
        const el = document.createElement('img');
        el.src = dataUrl;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.cursor = 'pointer';
        el.title = vehicle.label ?? vehicle.id;
        el.addEventListener('click', () => onClickRef.current?.(vehicle.id));

        const marker = new maplibregl!.Marker({ element: el })
          .setLngLat([vehicle.lng, vehicle.lat])
          .addTo(mapRef.current);

        markersRef.current.set(vehicle.id, marker);
      }
    });

    // Si hay un vehículo seleccionado, hacer fly-to
    if (selectedVehicleId) {
      const selected = vehicles.find((v) => v.id === selectedVehicleId);
      if (selected) {
        mapRef.current.flyTo({
          center: [selected.lng, selected.lat],
          zoom: Math.max(mapRef.current.getZoom(), 13),
          speed: 1.2,
        });
      }
    }
  }, [vehicles, selectedVehicleId]);

  // Mantener la ref siempre apuntando a la última versión del callback
  updateMarkersRef.current = updateMarkers;

  // Ejecutar updateMarkers cuando el mapa esté listo.
  // Guard doble: mapRef (instancia del mapa) + maplibregl (import dinámico).
  // Si maplibregl es null la importación aún no resolvió — el efecto volverá
  // a ejecutarse en el próximo render cuando vehicles/selectedVehicleId cambien.
  useEffect(() => {
    if (!mapRef.current || !maplibregl) return;

    if (mapRef.current.loaded()) {
      updateMarkers();
    } else {
      mapRef.current.once('load', updateMarkers);
    }
  }, [updateMarkers]);

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: '8px',
        overflow: 'hidden',
        border: '1px solid var(--border-default)',
        height,
      }}
    >
      {/* Contenedor del mapa */}
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {/* Leyenda de estados */}
      <div
        style={{
          position: 'absolute',
          bottom: '12px',
          left: '12px',
          background: 'rgba(26,29,39,0.92)',
          border: '1px solid #2E3147',
          borderRadius: '8px',
          padding: '8px 12px',
          display: 'flex',
          gap: '12px',
          pointerEvents: 'none',
        }}
      >
        {(Object.entries(STATUS_COLORS) as [VehicleStatus, string][]).map(([status, color]) => (
          <div key={status} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <div
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '9999px',
                background: color,
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: '11px', color: '#8B90A8', fontWeight: 500, textTransform: 'capitalize' }}>
              {status === 'ok' ? 'Operativo' :
               status === 'warning' ? 'Advertencia' :
               status === 'critical' ? 'Crítico' : 'Sin señal'}
            </span>
          </div>
        ))}
      </div>

      {/* Contador de vehículos */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          left: '12px',
          background: 'rgba(26,29,39,0.92)',
          border: '1px solid #2E3147',
          borderRadius: '4px',
          padding: '4px 10px',
          fontSize: '12px',
          color: '#F0F2FF',
          fontWeight: 500,
          pointerEvents: 'none',
        }}
      >
        {vehicles.length} vehículo{vehicles.length !== 1 ? 's' : ''}
      </div>
    </div>
  );
}
