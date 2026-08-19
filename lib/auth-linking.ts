import * as Linking from 'expo-linking';

import { supabase } from '@/lib/supabase';

/**
 * Completes a magic-link sign-in when the app is opened via the
 * `familydinner://` deep link Supabase redirects to after the user taps the
 * link in their email. With flowType: 'pkce', that link looks like
 * `familydinner://auth/callback?code=...`; exchangeCodeForSession trades
 * that code for a real session, which fires the onAuthStateChange listener
 * in auth-provider.tsx.
 */
async function handleUrl(url: string | null) {
  if (!url) return;
  if (!url.includes('code=')) return; // not an auth callback link

  const { error } = await supabase.auth.exchangeCodeForSession(url);
  if (error) {
    console.warn('[auth] failed to exchange code for session:', error.message);
  }
}

/**
 * Call once near the app root. Handles both "app was already running and a
 * deep link arrived" and "app was launched cold by tapping the email link".
 */
export function subscribeToAuthDeepLinks(): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => {
    handleUrl(url);
  });

  Linking.getInitialURL().then(handleUrl);

  return () => subscription.remove();
}

/** Where Supabase should redirect back to after the user taps the magic link. */
export const authRedirectTo = Linking.createURL('auth/callback');
