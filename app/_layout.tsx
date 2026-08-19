import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import 'react-native-reanimated';

import { AuthProvider, retryMembership } from '@/components/AuthProvider';
import { Text, View } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import { useAppStore } from '@/lib/store';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset + auth state is ready.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) {
    return null;
  }

  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const authLoading = useAppStore((s) => s.authLoading);
  const membershipLoading = useAppStore((s) => s.membershipLoading);
  const membershipError = useAppStore((s) => s.membershipError);
  const hasSession = useAppStore((s) => !!s.session);
  const hasHousehold = useAppStore((s) => !!s.household);
  const [retrying, setRetrying] = useState(false);

  // Auth state resolves near-instantly (it's read from local storage), but
  // membership requires a network round trip once signed in — keep the
  // native splash screen up rather than flashing sign-in/onboarding/tabs in
  // quick succession.
  const ready = !authLoading && (!hasSession || !membershipLoading);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  // A membership fetch failure must NOT fall through to the
  // hasSession && !hasHousehold onboarding route below — that would let a
  // user who already belongs to a household "create" a duplicate one just
  // because of a transient network/RLS error. Show a dedicated retry screen
  // instead until the fetch succeeds.
  if (hasSession && membershipError) {
    return (
      <View style={styles.loading}>
        <Text style={styles.errorTitle}>Couldn&apos;t load your household</Text>
        <Text style={styles.errorMessage}>{membershipError}</Text>
        <Pressable
          style={[styles.retryButton, retrying && styles.retryButtonDisabled]}
          disabled={retrying}
          onPress={async () => {
            setRetrying(true);
            await retryMembership();
            setRetrying(false);
          }}
        >
          {retrying ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.retryButtonText}>Try again</Text>
          )}
        </Pressable>
      </View>
    );
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Protected guard={hasSession && hasHousehold}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={hasSession && !hasHousehold}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!hasSession}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    opacity: 0.6,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  retryButtonDisabled: {
    opacity: 0.5,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
