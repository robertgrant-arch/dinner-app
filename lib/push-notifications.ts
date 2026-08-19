import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

// Foreground presentation: show a banner + add to the notification list,
// no custom sound/badge. This only affects notifications that arrive while
// the app is open — background/killed-state presentation is controlled by
// the OS using the notification's own payload.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export type PushRegistrationResult =
  | { status: 'registered' }
  | { status: 'unsupported'; reason: string }
  | { status: 'permission-denied' }
  | { status: 'error'; message: string };

/**
 * Requests notification permission (if not already granted/denied),
 * fetches this device's Expo push token, and registers it against the
 * given household member via the register_push_token() RPC (see the step
 * 10 migration for why this has to be an RPC rather than a plain upsert —
 * it needs to be able to reassign a token away from a different member's
 * row when someone else signs in on the same physical device).
 *
 * Safe to call from a UI action (e.g. an "Enable dinner reminders" button)
 * — it never throws, it reports what happened via the return value, since
 * every failure mode here (no physical device, permission denied, no EAS
 * project configured, network error) is a normal, expected outcome the
 * caller should show to the user rather than a bug to crash over.
 */
export async function registerForPushNotifications(
  memberId: string
): Promise<PushRegistrationResult> {
  // Remote push doesn't work in the iOS/Android simulator, or (as of the
  // SDK this app targets) in Expo Go — only in a real development/
  // production build running on a physical device. See this repo's
  // README for how to create a dev build with EAS.
  if (!Device.isDevice) {
    return {
      status: 'unsupported',
      reason: 'Push notifications require a physical device, not a simulator.',
    };
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) {
    // Expected until the app owner runs `eas init` and configures an EAS
    // project — see README.md. Not a crash: the rest of the app works
    // fine without this.
    return {
      status: 'unsupported',
      reason: 'No EAS project is configured for this app yet (extra.eas.projectId is unset).',
    };
  }

  if (Platform.OS === 'android') {
    // Required on Android 8+ before permission/token calls, or delivered
    // notifications silently fail to display.
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }
  if (finalStatus !== 'granted') {
    return { status: 'permission-denied' };
  }

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', {
      p_member_id: memberId,
      p_token: token,
    });
    if (error) throw error;
    return { status: 'registered' };
  } catch (e) {
    return {
      status: 'error',
      message: e instanceof Error ? e.message : 'Could not register for push notifications.',
    };
  }
}
