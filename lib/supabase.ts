import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { createClient } from '@supabase/supabase-js';

import { env } from '@/lib/env';

// AsyncStorage (not expo-secure-store) is the storage adapter Supabase's own
// docs recommend for Expo apps — a session blob (access + refresh token)
// can exceed the ~2KB per-item limit some secure-storage backends enforce.
// The session itself isn't especially sensitive on a single-user device;
// it's a bearer token scoped to whatever this family's RLS policies allow.
//
// Not using createClient<Database>(...) yet — types/database.ts is
// hand-written for now (see its header comment) rather than the
// `{ public: { Tables: ... } }` shape `supabase gen types` produces. Swap
// this to a generated Database type once the schema is applied for real.
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // We're not running in a browser, so there's no URL to auto-detect a
    // session from — the deep-link handler in lib/auth-linking.ts does that
    // manually via exchangeCodeForSession().
    detectSessionInUrl: false,
    // PKCE (rather than the implicit flow) is what Supabase's own Expo/React
    // Native guide recommends: the magic-link email links to a `?code=...`
    // param we exchange for a session, instead of tokens riding in a URL
    // fragment that can behave inconsistently across native deep-link
    // handlers.
    flowType: 'pkce',
  },
});

// Supabase's refresh timer only ticks while something calls tick() — on
// mobile, that means pausing/resuming it as the app backgrounds/foregrounds,
// otherwise a session can silently expire while the app was backgrounded.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
