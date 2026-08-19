# Family Dinner

A native app (iOS + Android via Expo) for planning the week's dinners: what's for
dinner, who's cooking, who's actually going to be there, roughly what the macros
look like, and a one-tap handoff of the week's grocery list to Instacart.

Built following the build guide's prompt series (see Status below) — steps 1-9
are done: auth, household onboarding, the weekly planner, cook assignment,
attendance, ingredients, USDA macro estimation, the grocery list, and a real
Instacart handoff.

## Running it locally

You'll need [Node.js](https://nodejs.org) and the free [Expo Go](https://expo.dev/go)
app on your phone (or an iOS/Android simulator on your computer).

```bash
npm install
npx expo start
```

That prints a QR code — scan it with your phone's camera (iOS) or the Expo Go app
(Android) to open the app. Press `i` for the iOS simulator or `a` for the Android
emulator if you have one set up, or `w` for a web preview.

## Environment variables

Copy `.env.example` to `.env` and fill in real values as they become available:

- `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` — from your Supabase
  project's Settings → API page. Wired up in build guide step 3.
- `EXPO_PUBLIC_API_BASE_URL` — the deployed Vercel URL for this project's `/api`
  functions (macro estimation, Instacart handoff). Wired up in steps 7 and 9.

- `EXPO_PUBLIC_APP_SHARED_SECRET` — must match the Vercel project's
  `APP_SHARED_SECRET`; sent as the `x-app-secret` header on every call to the
  `/api` functions. Wired up in step 7.

Only variables prefixed `EXPO_PUBLIC_` belong here — anything secret (Instacart API
key, USDA API key, Supabase service role key) is a Vercel environment variable
instead, never bundled into the mobile app. See `server/README.md` for the Vercel
functions themselves and how to deploy them.

## Push notifications (dinner reminders)

Build guide step 10 adds an "Enable dinner reminders" button (Household tab)
and a Supabase Edge Function that sends a daily reminder for anyone attending
that night's planned meal. This needs setup this repo can't do for you:

1. **A real device, not a simulator, and not Expo Go.** Remote push
   notifications require a development build (`eas build --profile
development`) installed on a physical phone — see
   [Expo's dev build guide](https://docs.expo.dev/develop/development-builds/introduction/).
   `npx expo start` + Expo Go is enough for everything else in this app, but
   not for testing push.
2. **An EAS project.** Run `npx eas init` (creates/links a project on your
   Expo account and writes `extra.eas.projectId` into `app.json`). Without
   this, `registerForPushNotifications` (lib/push-notifications.ts) returns
   an "unsupported" result and the button just explains why — it won't crash.
3. **The Edge Function deployed and scheduled** — see
   `supabase/functions/README.md` for the deploy command and a `pg_cron`
   snippet to run it daily.

None of this was testable from the sandbox this app was built in (no
physical device, no Expo/Supabase account access) — the client registration
code and the Edge Function's notification-selection logic were both
validated as far as they could be without those (see
`supabase/functions/README.md` for exactly what was and wasn't checked).

## One-time Supabase auth setting

Magic-link sign-in redirects back into the app via `familydinner://auth/callback`.
Supabase rejects redirects to URLs it doesn't recognize, so before testing sign-in,
add that exact URL in the Supabase dashboard under Authentication → URL
Configuration → Redirect URLs.

## Project structure

```
app/                  Expo Router screens (file-based routing)
  (tabs)/              The three main tabs: This Week, Grocery List, Household
components/           Shared UI components (Themed Text/View, color scheme hook, etc.)
lib/                   Shared utilities — Supabase client, env access, helpers
types/                 Shared TypeScript types (mirrors the Supabase schema)
supabase/              SQL migrations + RLS policy notes
  functions/           Edge Functions (dinner reminders) — see supabase/functions/README.md
server/                Vercel serverless functions (USDA macro estimate, Instacart handoff) — separate npm project, see server/README.md
```

## Scripts

- `npm start` — start the Expo dev server
- `npm run lint` — ESLint (via `expo lint`)
- `npm run format` / `npm run format:check` — Prettier
- `npm run typecheck` — TypeScript, no emit

## Status

Following the build guide's prompt series:

- [x] 1. Scaffold the project
- [x] 2. Supabase schema + RLS
- [x] 3. Auth + household onboarding
- [x] 4. Weekly planner screen
- [x] 5. Cook assignment + attendance
- [x] 6. Ingredients + manual macros
- [x] 7. Macro auto-estimate (USDA)
- [x] 8. Weekly grocery list
- [x] 9. Instacart handoff
- [x] 10. Dinner push notifications
- [ ] 11. Polish pass
- [ ] 12. Deploy
