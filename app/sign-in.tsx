import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
} from 'react-native';

import { Text, TextInput, View } from '@/components/Themed';
import { supabase } from '@/lib/supabase';

/**
 * TESTING SHORTCUT, not the intended long-term auth flow — see
 * app/onboarding.tsx / lib/auth-linking.ts for the real magic-link flow
 * this temporarily replaces. One shared family password, backed by one
 * real Supabase account (not a fake client-side gate), so RLS/auth.uid()
 * keep working exactly as they do for any other signed-in user. Everyone
 * who enters the password signs into the *same* account, so they'll all
 * show up as the same household member — fine for quickly clicking
 * through the app, not fine for testing multi-member features like invite
 * codes or "who's actually in tonight." Switch back to sign-in.tsx's
 * magic-link version (see git history) once real email delivery is set up.
 *
 * This account must already exist in Supabase (Authentication → Users →
 * Add user, with "Auto Confirm User" checked so no email round-trip is
 * needed) — this screen only signs in, it doesn't create the account.
 */
const FAMILY_ACCOUNT_EMAIL = 'family@familydinner.app';

export default function SignInScreen() {
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSignIn() {
    if (!password) return;
    setStatus('submitting');
    setErrorMessage('');

    const { error } = await supabase.auth.signInWithPassword({
      email: FAMILY_ACCOUNT_EMAIL,
      password,
    });

    if (error) {
      setStatus('error');
      setErrorMessage(
        error.message === 'Invalid login credentials' ? 'Wrong password.' : error.message
      );
      return;
    }
    // On success, AuthProvider's onAuthStateChange listener picks up the
    // new session and the root layout redirects onward — no local state
    // reset needed here.
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.container}>
        <Text style={styles.title}>Family Dinner</Text>
        <Text style={styles.subtitle}>Enter the family password to continue.</Text>

        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor="#9BA1A6"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="password"
          value={password}
          onChangeText={setPassword}
          editable={status !== 'submitting'}
          onSubmitEditing={handleSignIn}
        />

        {status === 'error' ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <Pressable
          style={[styles.button, (!password || status === 'submitting') && styles.buttonDisabled]}
          disabled={!password || status === 'submitting'}
          onPress={handleSignIn}
        >
          {status === 'submitting' ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Sign in</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    opacity: 0.6,
    textAlign: 'center',
    marginBottom: 24,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  button: {
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
  },
});
