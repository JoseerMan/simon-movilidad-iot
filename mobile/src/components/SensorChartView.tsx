/**
 * SensorChartView.tsx — Gráfico de historial de sensores vía WebView + Chart.js.
 *
 * Replica el FuelChart del frontend web:
 * - Combustible (%) en naranja (#F59E0B)
 * - Velocidad (km/h) en azul (#3B82F6)
 * - Línea de referencia en 15% (zona crítica, rojo discontinuo)
 * - Tema oscuro idéntico al web
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

export interface ChartPoint {
  fuelPercent: number;
  speed: number;
  temperature: number;
  timestamp: number;
}

interface Props {
  vehicleName: string;
  data: ChartPoint[];
  height?: number;
}

// ─── HTML embebido ─────────────────────────────────────────────────────────────

const CHART_HTML = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<script src="https://unpkg.com/chart.js@4/dist/chart.umd.min.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; background: #1A1D27; }
  .wrap { display: flex; flex-direction: column; height: 100%; padding: 12px 12px 8px; gap: 8px; }
  .legend { display: flex; gap: 14px; align-items: center; flex-shrink: 0; }
  .leg-item { display: flex; align-items: center; gap: 5px; font-size: 10px; color: #8B90A8; }
  .leg-line { width: 16px; height: 2px; border-radius: 1px; flex-shrink: 0; }
  .leg-dash { width: 16px; height: 0; border-top: 2px dashed rgba(239,68,68,0.6); flex-shrink: 0; }
  .chart-wrap { flex: 1; position: relative; min-height: 0; }
  canvas { display: block; width: 100% !important; height: 100% !important; }
</style>
</head>
<body>
<div class="wrap">
  <div class="legend">
    <div class="leg-item"><div class="leg-line" style="background:#F59E0B"></div>Combustible %</div>
    <div class="leg-item"><div class="leg-line" style="background:#3B82F6"></div>Velocidad km/h</div>
    <div class="leg-item"><div class="leg-dash"></div>Zona crítica (&lt;15%)</div>
  </div>
  <div class="chart-wrap"><canvas id="c"></canvas></div>
</div>
<script>
Chart.defaults.font.family = 'system-ui, sans-serif';

var ctx  = document.getElementById('c').getContext('2d');

// Gradiente naranja bajo la línea de combustible
var grad = ctx.createLinearGradient(0, 0, 0, 180);
grad.addColorStop(0, 'rgba(245,158,11,0.18)');
grad.addColorStop(1, 'rgba(245,158,11,0.02)');

var chart = new Chart(ctx, {
  type: 'line',
  data: {
    labels: [],
    datasets: [
      {
        label: 'Combustible',
        data: [],
        borderColor: '#F59E0B',
        backgroundColor: grad,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 4,
        borderWidth: 2,
        yAxisID: 'yFuel',
      },
      {
        label: 'Velocidad',
        data: [],
        borderColor: '#3B82F6',
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 4,
        borderWidth: 2,
        yAxisID: 'ySpeed',
      },
      {
        label: '_crit',
        data: [],
        borderColor: 'rgba(239,68,68,0.55)',
        borderDash: [4, 4],
        borderWidth: 1,
        pointRadius: 0,
        fill: { target: 'origin', above: 'rgba(239,68,68,0.07)' },
        yAxisID: 'yFuel',
      }
    ]
  },
  options: {
    responsive: false,
    maintainAspectRatio: false,
    animation: { duration: 180 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#242736',
        borderColor: '#2E3147',
        borderWidth: 1,
        titleColor: '#8B90A8',
        bodyColor: '#F0F2FF',
        padding: 10,
        callbacks: {
          label: function(c) {
            if (c.dataset.label === '_crit') return null;
            var s = c.dataset.label === 'Combustible' ? '%' : ' km/h';
            return c.dataset.label + ': ' + c.parsed.y + s;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: '#8B90A8', font: { size: 9 }, maxTicksLimit: 6, maxRotation: 0 },
      },
      yFuel: {
        position: 'left',
        min: 0, max: 100,
        grid: { color: '#2E3147', drawTicks: false },
        border: { display: false },
        ticks: { color: '#8B90A8', font: { size: 9 }, callback: function(v) { return v + '%'; }, maxTicksLimit: 5 },
      },
      ySpeed: {
        position: 'right',
        min: 0,
        grid: { display: false },
        border: { display: false },
        ticks: { color: '#3B82F6', font: { size: 9 }, maxTicksLimit: 4 },
      }
    }
  }
});

// Ajustar canvas al tamaño real del contenedor
function resize() {
  var wrap = document.querySelector('.chart-wrap');
  if (!wrap) return;
  var w = wrap.clientWidth;
  var h = wrap.clientHeight;
  if (w > 0 && h > 0) {
    chart.canvas.width  = w;
    chart.canvas.height = h;
    chart.resize();
  }
}
window.addEventListener('resize', resize);
setTimeout(resize, 100);

window.updateChart = function(data) {
  if (!data || data.length === 0) return;
  var labels = data.map(function(d) {
    var t = new Date(d.timestamp);
    return t.getHours().toString().padStart(2,'0') + ':' + t.getMinutes().toString().padStart(2,'0');
  });
  chart.data.labels               = labels;
  chart.data.datasets[0].data     = data.map(function(d) { return Math.round(d.fuelPercent); });
  chart.data.datasets[1].data     = data.map(function(d) { return Math.round(d.speed); });
  chart.data.datasets[2].data     = data.map(function() { return 15; });
  chart.update('none');
  resize();
};
</script>
</body>
</html>`;

// ─── Componente ────────────────────────────────────────────────────────────────

export default function SensorChartView({ vehicleName: _vehicleName, data, height = 220 }: Props) {
  const webViewRef = useRef<WebView>(null);
  const loadedRef  = useRef(false);
  const pendingRef = useRef<ChartPoint[] | null>(null);

  const pushData = useCallback((pts: ChartPoint[]) => {
    if (pts.length === 0) return;
    const js = `try{window.updateChart(${JSON.stringify(pts)})}catch(e){}; true;`;
    webViewRef.current?.injectJavaScript(js);
  }, []);

  useEffect(() => {
    if (!loadedRef.current) { pendingRef.current = data; return; }
    pushData(data);
  }, [data, pushData]);

  const handleLoadEnd = useCallback(() => {
    loadedRef.current = true;
    if (pendingRef.current) { pushData(pendingRef.current); pendingRef.current = null; }
  }, [pushData]);

  return (
    <View style={[styles.container, { height }]}>
      <WebView
        ref={webViewRef}
        source={{ html: CHART_HTML }}
        style={styles.webview}
        scrollEnabled={false}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        onLoadEnd={handleLoadEnd}
        setSupportMultipleWindows={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  webview: { flex: 1, backgroundColor: '#1A1D27' },
});
