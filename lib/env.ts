/**
 * Typed access to the app's public runtime config.
 *
 * All of these come from `.env` (see `.env.example`) and must be prefixed
 * with EXPO_PUBLIC_ to be inlined into the client bundle by Expo. Never put
 * a secret (Instacart API key, USDA API key, Supabase service role key)
 * behind an EXPO_PUBLIC_ variable — those belong on the Vercel API only.
 */

function requireEnv(name: string, value: string | undefined, placeholder: string): string {
  if (!value) {
    // Intentionally a soft warning, not a throw: lets the app boot (e.g. for
    // UI work) before Supabase/API credentials are wired up in step 2+.
    // The placeholder is a syntactically valid value so libraries like
    // @supabase/supabase-js — which validate their constructor args eagerly
    // and throw at import time — don't crash the whole app over a missing
    // .env. Actual calls against it will fail at request time instead,
    // which every screen already handles as a normal error/loading state.
    console.warn(`[env] Missing ${name}. Set it in .env before using this feature.`);
    return placeholder;
  }
  return value;
}

export const env = {
  supabaseUrl: requireEnv(
    'EXPO_PUBLIC_SUPABASE_URL',
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    'https://placeholder.supabase.co'
  ),
  supabaseAnonKey: requireEnv(
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    'placeholder-anon-key'
  ),
  apiBaseUrl: requireEnv(
    'EXPO_PUBLIC_API_BASE_URL',
    process.env.EXPO_PUBLIC_API_BASE_URL,
    'http://localhost:3000'
  ),
  // Sent as the x-app-secret header on every call to the Vercel API — see
  // server/.env.example for what this actually protects against (not much,
  // by design; it's a speed bump, not real auth).
  appSharedSecret: requireEnv(
    'EXPO_PUBLIC_APP_SHARED_SECRET',
    process.env.EXPO_PUBLIC_APP_SHARED_SECRET,
    ''
  ),
};
