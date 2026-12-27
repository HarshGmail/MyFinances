import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { apiRequest } from '@myfinances/core/api/client';
import { useSession } from './session';

const GRANTED = 'granted';
const PRICE_ALERTS_CHANNEL_ID = 'price-alerts';
const PRICE_ALERTS_CHANNEL_NAME = 'Price alerts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function obtainExpoPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;
  const existing = await Notifications.getPermissionsAsync();
  const status =
    existing.status === GRANTED
      ? existing.status
      : (await Notifications.requestPermissionsAsync()).status;
  if (status !== GRANTED) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

async function ensurePriceAlertsChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(PRICE_ALERTS_CHANNEL_ID, {
    name: PRICE_ALERTS_CHANNEL_NAME,
    importance: Notifications.AndroidImportance.MAX,
  });
}

function triggerIdOf(response: Notifications.NotificationResponse): string | null {
  const triggerId = response.notification.request.content.data?.triggerId;
  return typeof triggerId === 'string' ? triggerId : null;
}

export function usePushRegistration() {
  const token = useSession((state) => state.token);

  useEffect(() => {
    if (!token) return;
    ensurePriceAlertsChannel().catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const triggerId = triggerIdOf(response);
      if (!triggerId) return;
      apiRequest({ endpoint: `/stocks/triggers/${triggerId}/ack`, method: 'POST' }).catch(
        () => undefined
      );
    });
    obtainExpoPushToken()
      .then((pushToken) =>
        pushToken
          ? apiRequest({
              endpoint: '/push/expo-token',
              method: 'POST',
              body: { token: pushToken, platform: Platform.OS },
            })
          : null
      )
      .catch(() => undefined);
    return () => subscription.remove();
  }, [token]);
}
