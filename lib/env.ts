/**
 * Typed access to the app's public runtime config.
 *
 * All of these come from `.env` (see `.env.example`) and must be prefixed
 * with EXPO_PUBLIC_ to be inlined into the client bundle by Expo. Never put
 * a secret (Instacart API key, USDA API key, Supabase service role key)
 * behind an EXPO_PUBLIC_ variable — those belong on the Vercel API only.
 */

function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    // Intentionally a soft warning, not a throw: lets the app boot (e.g. for
    // UI work) before Supabase/API credentials are wired up in step 2+.
    console.warn(`[env] Missing ${name}. Set it in .env before using this feature.`);
    return '';
  }
  return value;
}

export const env = {
  supabaseUrl: requireEnv('EXPO_PUBLIC_SUPABASE_URL', process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: requireEnv(
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
  ),
  apiBaseUrl: requireEnv('EXPO_PUBLIC_API_BASE_URL', process.env.EXPO_PUBLIC_API_BASE_URL),
};
