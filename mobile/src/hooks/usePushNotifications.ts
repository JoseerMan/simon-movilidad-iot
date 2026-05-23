/**
 * usePushNotifications.ts — Hook para gestión de push notifications con Expo.
 *
 * Responsabilidades:
 * - Solicitar permisos de notificaciones al montarse.
 * - Registrar el token de push de Expo (para envío remoto).
 * - Escuchar notificaciones entrantes en foreground.
 * - Exponer helpers para emitir notificaciones locales de alerta de combustible.
 */

import { useEffect, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';

// Configurar cómo se muestran las notificaciones en foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface PushNotificationState {
  expoPushToken: string | null;
  hasPermission: boolean;
  lastNotification: Notifications.Notification | null;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function usePushNotifications(): PushNotificationState & {
  scheduleFuelAlert: (vehicleId: string, autonomyHours: number, level: 'critical' | 'warning', vehicleName?: string) => Promise<void>;
} {
  const [expoPushToken, setExpoPushToken] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState(false);
  const [lastNotification, setLastNotification] = useState<Notifications.Notification | null>(null);

  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    registerForPushNotifications();

    // Escuchar notificaciones recibidas en foreground
    notificationListener.current = Notifications.addNotificationReceivedListener(
      (notification) => {
        setLastNotification(notification);
      }
    );

    // Escuchar interacciones del usuario con notificaciones
    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (_response) => {
        // Navegación futura: ir a la pantalla del vehículo afectado
      }
    );

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, []);

  async function registerForPushNotifications(): Promise<void> {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    const granted = finalStatus === 'granted';
    setHasPermission(granted);

    if (!granted) return;

    // getExpoPushTokenAsync requiere un projectId de EAS configurado.
    // En desarrollo local se omite; las notificaciones locales funcionan
    // sin este token (scheduleFuelAlert usa scheduleNotificationAsync).
    setExpoPushToken(null);
  }

  /**
   * Emite una notificación local de alerta de combustible.
   * Usada cuando el dashboard mobile recibe un fuel_alert por WS.
   */
  async function scheduleFuelAlert(
    vehicleId: string,
    autonomyHours: number,
    level: 'critical' | 'warning',
    vehicleName?: string
  ): Promise<void> {
    if (!hasPermission) return;

    const isCritical = level === 'critical';
    const title = isCritical
      ? '🚨 Alerta crítica de combustible'
      : '⚠️ Alerta preventiva de combustible';
    const displayName = vehicleName && vehicleName !== vehicleId ? vehicleName : vehicleId;
    const body = `Vehículo ${displayName} — autonomía estimada: ${autonomyHours.toFixed(1)}h`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { vehicleId, autonomyHours, level },
        color: isCritical ? '#EF4444' : '#F59E0B',
      },
      trigger: null, // inmediata
    });
  }

  return {
    expoPushToken,
    hasPermission,
    lastNotification,
    scheduleFuelAlert,
  };
}
