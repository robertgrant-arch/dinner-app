# Deploying Family Dinner

Build guide step 12. This is a checklist, not something this sandbox can run
for you — it needs your own Supabase, Vercel, Apple/Google, and Expo (EAS)
accounts, plus (for push notifications and the App Store/Play Store builds)
a physical device. Everything here has been prepared and documented as far
as it can be without those; treat the exact commands as reviewed-by-reading
against Expo/EAS's current docs, not run end-to-end from this environment.

Three independent pieces get deployed, in this order (each depends on the
one before it being live so you have real URLs/keys to wire in):

1. **Supabase** — database, auth, realtime, Edge Function.
2. **Vercel** (`server/`) — the two API routes that hold the USDA and
   Instacart keys server-side.
3. **The Expo app** — either a real install via EAS Build (see §3 below),
   or a quick browser-testable preview (§0 below) if you just want to click
   through the UI without a device build.

## 0. Quick browser preview (optional, fastest way to actually click around)

This app is a native mobile app, not a website — but Expo Router can also
export it as a plain client-side web app (`app.json`'s `web.output` is set
to `"single"`, a single-page-app build, not Expo's default multi-page
static-site mode — that default tries to server-render every route at
build time, which crashes on this app's very first screen because
`AsyncStorage`'s web backend reaches for `window`, which doesn't exist
during a Node-side prerender; `"single"` skips that and renders entirely
in the browser instead, which is really what an auth-gated app like this
one wants anyway). Push notifications and a couple of native-only bits
(the Instacart handoff opens an in-app browser via `expo-web-browser`,
which falls back to a normal new tab on web) won't work here, but sign-in,
the planner, attendance, grocery list, and macros all will.

A `vercel.json` at the repo root is already set up for this:
`buildCommand: npx expo export --platform web`, `outputDirectory: dist`,
plus a catch-all rewrite to `index.html` (needed because this is a
single-page app with client-side routes like `/onboarding` — without the
rewrite, refreshing on any route but `/` would 404).

To publish it once your code is on GitHub (see §2): in the Vercel
dashboard, **Add New… → Project → Import** your repo, leave **Root
Directory** as the repo root (don't set it to `server` — that's the other
project, see §2), and it should auto-detect `vercel.json`. Set the same
four `EXPO_PUBLIC_*` environment variables described in §3 in this
project's settings before the first deploy (Metro inlines them into the
bundle at build time, so they need to be set _before_ you build, and
changing them later means triggering a redeploy, not just editing a
running server's config). Every push to your default branch then
redeploys it automatically.

## 1. Supabase

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

`db push` applies every file in `supabase/migrations/` in order. See
`supabase/README.md` for what each one does and how it was validated —
worth reading before you run this, since three of the six migrations exist
specifically because earlier ones had bugs that would've broken the app
against a real project (missing GRANTs, an RLS timing gap, a
privilege-escalation gap closed just before this checklist was written).

Then, in the Supabase dashboard:

- **Project Settings → API**: copy the Project URL and `anon` `public` key
  — these become `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`
  in the app's `.env` (step 3). Never put the `service_role` key here — it
  belongs only to the Edge Function (auto-injected, see below) and never in
  anything shipped to a device.
- **Authentication → URL Configuration**: add `familydinner://auth/callback`
  to **Redirect URLs**. This app signs in via magic link (see
  `lib/auth-linking.ts`), and Supabase refuses to redirect anywhere not on
  this allow-list — without it, tapping the email link opens the app but
  sign-in silently fails to complete.
- **Authentication → Email Templates** (optional but recommended): the
  default magic-link template's "Confirm your email" copy is written for a
  web app; consider adjusting the wording for a family meal-planning app
  your relatives will actually see in their inbox.

Deploy the dinner-reminder Edge Function and schedule it — full commands
and a `pg_cron` snippet are in `supabase/functions/README.md`:

```bash
npx supabase functions deploy send-dinner-reminders
```

Then run the `pg_cron`/`pg_net` SQL from that README (or use the dashboard's
Database → Cron Jobs page) so it actually fires daily — deploying the
function alone doesn't schedule it.

## 2. GitHub, then Vercel (`server/`)

Vercel deploys from a git repo, not from this sandbox directly, so this
repo needs to be on GitHub first:

1. Create a new (empty — no README/license/gitignore) repo on GitHub, then
   `git remote add origin <url>` and `git push -u origin master` from this
   codebase.
2. In the Vercel dashboard, **Add New… → Project → Import** that repo, and
   set **Root Directory** to `server`. This becomes its own Vercel project,
   separate from the web-preview one in §0 — one repo, two Vercel projects,
   each with a different Root Directory, both redeploying automatically on
   every push to your default branch (that's the "GitHub triggers Vercel"
   piece: no manual `vercel deploy` needed after this one-time import).
3. Set these in that project's Environment Variables (never in the Expo
   app's `.env` — see `server/README.md` for the full explanation of why):
   `USDA_API_KEY` (free key from
   [api.data.gov](https://api.data.gov/signup/)), `INSTACART_API_KEY` and
   `INSTACART_ENVIRONMENT` (`development` until Instacart grants production
   access — see `server/lib/instacart.ts`'s header comment), and
   `APP_SHARED_SECRET` (any long random string you generate yourself).
4. Deploy. Copy the resulting URL (e.g.
   `https://family-dinner-api.vercel.app`).

## 3. Wire the app to both, and build with EAS

Copy `.env.example` to `.env` at the repo root and fill in:

- `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` — from step 1.
- `EXPO_PUBLIC_API_BASE_URL` — the Vercel URL from step 2.
- `EXPO_PUBLIC_APP_SHARED_SECRET` — the same `APP_SHARED_SECRET` value you
  set in Vercel.

This `.env` is enough for `npx expo start` (Expo Go or a dev build) to talk
to both live backends. For an EAS-built binary, EAS's build servers don't
see this local `.env` file — set the same four variables again via
`eas env:create` (or the EAS dashboard's Environment Variables page) so
they're inlined into the bundle at build time. Confirm the exact current
flag/subcommand names against `eas env:create --help` or
[Expo's EAS environment variables docs](https://docs.expo.dev/eas/environment-variables/)
before running it — EAS CLI's env-var commands have changed shape across
versions and this sandbox couldn't verify the exact current syntax against
a real EAS project.

```bash
npx eas login
npx eas init              # links this repo to a project in your Expo account,
                           # and writes extra.eas.projectId into app.json —
                           # lib/push-notifications.ts reads this to register
                           # for push, so push silently no-ops without it
npx eas build:configure    # writes eas.json with development/preview/production profiles
```

**Development build** (required for testing push notifications — Expo Go
does not support remote push on SDK 57):

```bash
npx eas device:create                                  # register your iPhone, once
npx eas build --profile development --platform ios      # or --platform android
```

Install the resulting build on your device, then `npx expo start
--dev-client` to run against it.

**Production build + store submission**, once you've verified everything on
a development build:

```bash
npx eas build --profile production --platform ios
npx eas build --profile production --platform android
npx eas submit --platform ios
npx eas submit --platform android
```

Prerequisites this sandbox can't set up for you: an active Apple Developer
Program membership and an App Store Connect app record (iOS), and a Google
Play Console account with the app created there plus a service account key
for automated submission (Android). `eas submit` will prompt for what it
needs interactively the first time.

## 4. Final security review

Done as part of preparing this checklist, re-verified against a local
Postgres 16 instance (not the sandbox's earlier test harness — a fresh
database seeded with only the app's own migrations, same standard used for
the two critical bugs documented in `supabase/README.md`):

- **RLS is enabled on every table**, every table has base GRANTs matching
  exactly the operations its policies support (not blanket
  `grant all`), and every policy was re-checked for the specific class of
  bug already found twice this build (a `stable` SECURITY DEFINER helper
  not seeing same-statement inserts) — no other policy in the schema
  follows the insert-then-select-back pattern that triggered it, so no
  further instances were found.
- **Found and fixed**: `household_members`'s UPDATE policy allowed any
  member to change any column on their own row, including `role` — a
  latent privilege-escalation path (self-promote to `'owner'`) with no
  current in-app effect but no defense either. Closed with column-level
  GRANTs restricting `authenticated` to `display_name`/`color` only. See
  `supabase/migrations/20260819201155_household_members_role_column_lockdown.sql`
  and `supabase/README.md` for the fix and its validation.
- **Secrets stay server-side**: USDA and Instacart API keys live only in
  Vercel's environment variables, never in the Expo app's `.env` (which
  ships inside the app bundle and is trivially extractable). The
  `x-app-secret` header (`APP_SHARED_SECRET`/`EXPO_PUBLIC_APP_SHARED_SECRET`)
  is explicitly documented in `server/README.md` as a low-effort abuse
  deterrent, not real security, since it's also shipped in the app bundle —
  don't mistake it for protecting the USDA/Instacart keys themselves; RLS
  and the server-side-only key placement do that.
- **Service role key** is used in exactly one place — the
  `send-dinner-reminders` Edge Function, where Supabase auto-injects it as
  an environment variable. It's never in the Expo app, never in `server/`,
  and never in any migration.
- **Any new table added later needs its own GRANT** — this project's
  Supabase Cloud default is "nothing reachable via the Data API without an
  explicit GRANT," regardless of RLS policy content (see the comment at the
  top of `supabase/migrations/20260819194506_grants.sql`). This is easy to
  forget and was in fact forgotten for the first nine build-guide steps —
  budget time to re-verify with the fresh-database method in
  `supabase/README.md` after any schema change, not just a quick "the
  policy looks right" read.
- **Not reviewed here, worth your own pass before wide release**: rate
  limiting on the Vercel endpoints (currently none beyond the shared-secret
  header), and Supabase's own project-level rate limits / abuse protection
  settings (Authentication → Rate Limits in the dashboard) for the
  magic-link sign-in flow.

## 5. Post-deploy smoke test

Once all three pieces are live, before handing the app to your family:

1. Sign in via magic link on a real device — confirms the Supabase Auth
   redirect URL is configured correctly.
2. Create a household, generate an invite code, redeem it from a second
   account — confirms RLS + grants are correct against your real project
   (this is exactly the scenario the two critical bugs in
   `supabase/README.md` broke).
3. Add a meal, log an ingredient, hit "Estimate macros from ingredients" —
   confirms the Vercel USDA endpoint and its API key are wired correctly.
4. Check a grocery item, tap "Send to Instacart" — confirms the Vercel
   Instacart endpoint and its API key.
5. Enable dinner reminders on the development build, manually fire the
   Edge Function (`npx supabase functions invoke send-dinner-reminders`, or
   trigger the `pg_cron` job early once from the dashboard) with a meal
   dated today — confirms the push notification path end-to-end, the one
   piece that genuinely could not be tested from this sandbox at all.
