/**
 * FleetMapView.tsx — Mapa de flota usando MapLibre GL JS vía WebView.
 *
 * Tiles: OpenFreeMap Liberty — gratuitos, sin API key.
 * El mapa NO se mueve automáticamente; solo centra cuando cambia selectedVehicleId.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

export interface MapVehicle {
  id: string;
  name: string;
  plate: string;
  lat: number;
  lng: number;
  status: 'ok' | 'warning' | 'critical' | 'offline';
}

interface Props {
  vehicles: MapVehicle[];
  selectedVehicleId?: string | null;
  height?: number;
}

// ─── HTML embebido ─────────────────────────────────────────────────────────────

const MAP_HTML = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link href="https://unpkg.com/maplibre-gl@4/dist/maplibre-gl.css" rel="stylesheet">
<script src="https://unpkg.com/maplibre-gl@4/dist/maplibre-gl.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; background: #1A1D27; }
  #map { width: 100%; height: 100%; }
  .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo { display: none !important; }
</style>
</head>
<body>
<div id="map"></div>
<script>
const STATUS_COLORS = {
  ok: '#22C55E', warning: '#F59E0B', critical: '#EF4444', offline: '#6B7280',
};

const map = new maplibregl.Map({
  container: 'map',
  style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  center: [-74.0721, 4.7109],
  zoom: 12,
  attributionControl: false,
});

const markers = {};

var trackingId = null; // ID del vehículo que el mapa persigue continuamente

window.updateVehicles = function(vehicles) {
  vehicles.forEach(function(v) {
    if (v.lat === 0 && v.lng === 0) return;
    var color = STATUS_COLORS[v.status] || '#6B7280';

    if (markers[v.id]) {
      markers[v.id].marker.setLngLat([v.lng, v.lat]);
      markers[v.id].el.style.background = color;
      markers[v.id].el.style.boxShadow = '0 0 0 1.5px ' + color;
      markers[v.id].popup.setHTML(
        '<div style="color:#0F1117;font-size:12px;font-weight:500">' + v.name + '</div>' +
        '<div style="color:#555;font-size:10px">' + v.plate + '</div>'
      );
    } else {
      var el = document.createElement('div');
      var isTracked = trackingId === v.id;
      el.style.cssText = 'width:14px;height:14px;border-radius:50%;background:' + color +
        ';border:2.5px solid ' + (isTracked ? '#fff' : '#0F1117') +
        ';box-shadow:0 0 0 1.5px ' + color + ';cursor:pointer';

      var popup = new maplibregl.Popup({ offset: 12, closeButton: false })
        .setHTML(
          '<div style="color:#0F1117;font-size:12px;font-weight:500">' + v.name + '</div>' +
          '<div style="color:#555;font-size:10px">' + v.plate + '</div>'
        );

      var marker = new maplibregl.Marker({ element: el })
        .setLngLat([v.lng, v.lat])
        .setPopup(popup)
        .addTo(map);

      markers[v.id] = { marker: marker, el: el, popup: popup };
    }
  });

  // Perseguir el vehículo seleccionado suavemente en cada actualización
  if (trackingId && markers[trackingId]) {
    var lngLat = markers[trackingId].marker.getLngLat();
    map.easeTo({ center: [lngLat.lng, lngLat.lat], duration: 400 });
  }
};

// Centra y activa el seguimiento del vehículo seleccionado
window.centerOnVehicle = function(id) {
  trackingId = id;
  if (!id || !markers[id]) return;
  var lngLat = markers[id].marker.getLngLat();
  map.flyTo({ center: [lngLat.lng, lngLat.lat], zoom: 14, duration: 600 });
  Object.keys(markers).forEach(function(k) {
    markers[k].el.style.border = '2.5px solid #0F1117';
  });
  markers[id].el.style.border = '2.5px solid #fff';
};

// Deseleccionar — detiene el seguimiento y vuelve al estilo neutro
window.clearSelection = function() {
  trackingId = null;
  Object.keys(markers).forEach(function(k) {
    markers[k].el.style.border = '2.5px solid #0F1117';
  });
};
</script>
</body>
</html>`;

// ─── Componente ────────────────────────────────────────────────────────────────

export default function FleetMapView({ vehicles, selectedVehicleId, height = 220 }: Props) {
  const webViewRef = useRef<WebView>(null);
  const loadedRef = useRef(false);
  const pendingRef = useRef<MapVehicle[] | null>(null);

  const inject = useCallback((js: string) => {
    webViewRef.current?.injectJavaScript(`try{${js}}catch(e){}; true;`);
  }, []);

  const pushVehicles = useCallback((list: MapVehicle[]) => {
    const mappable = list.filter((v) => v.lat !== 0 || v.lng !== 0);
    if (mappable.length === 0) return;
    inject(`window.updateVehicles(${JSON.stringify(mappable)})`);
  }, [inject]);

  // Centrar en el vehículo seleccionado
  useEffect(() => {
    if (!loadedRef.current) return;
    if (selectedVehicleId) {
      inject(`window.centerOnVehicle(${JSON.stringify(selectedVehicleId)})`);
    } else {
      inject('window.clearSelection()');
    }
  }, [selectedVehicleId, inject]);

  // Actualizar marcadores cuando cambian posiciones
  useEffect(() => {
    if (!loadedRef.current) {
      pendingRef.current = vehicles;
      return;
    }
    pushVehicles(vehicles);
  }, [vehicles, pushVehicles]);

  const handleLoadEnd = useCallback(() => {
    loadedRef.current = true;
    if (pendingRef.current) {
      pushVehicles(pendingRef.current);
      pendingRef.current = null;
    }
    if (selectedVehicleId) {
      inject(`window.centerOnVehicle(${JSON.stringify(selectedVehicleId)})`);
    }
  }, [pushVehicles, inject, selectedVehicleId]);

  return (
    <View style={[styles.container, { height }]}>
      <WebView
        ref={webViewRef}
        source={{ html: MAP_HTML }}
        style={styles.webview}
        scrollEnabled={false}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        onLoadEnd={handleLoadEnd}
        setSupportMultipleWindows={false}
        mixedContentMode="always"
        allowUniversalAccessFromFileURLs
        allowFileAccess
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: '#1A1D27',
  },
});
