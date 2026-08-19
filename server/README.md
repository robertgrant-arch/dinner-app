# family-dinner-api

Small Vercel serverless functions that sit between the Expo app and two
third-party APIs whose keys must stay server-side (USDA FoodData Central,
Instacart Developer Platform) — see the root README and build guide for why.
Zero-config: any file under `api/` becomes a function automatically, no
framework needed.

## Endpoints

- `POST /api/macros/estimate` — build guide step 7. Takes a meal's
  ingredients + servings, looks each ingredient up in USDA FoodData Central,
  converts quantity/unit to grams with a rough conversion table, sums
  nutrients, and returns per-serving calorie/protein/carb/fat estimates plus
  a list of any ingredients it couldn't confidently estimate.
- `POST /api/instacart/create-list` — build guide step 9. Takes a grocery
  list and returns an Instacart-hosted URL with those items pre-filled into
  a cart, ready for the shopper to pick a store and check out.

Both require an `x-app-secret` header matching `APP_SHARED_SECRET` (see the
note in `.env.example` — this is a low-effort abuse deterrent, not real
security, since anything shipped in the mobile app can be extracted).

## Local development

```bash
npm install
cp .env.example .env   # fill in real values
npm run typecheck
npx vercel dev          # requires `npx vercel login` first
```

## Deploying

This folder is meant to be its own Vercel project within this repo (a
common monorepo pattern): when creating the project in the Vercel
dashboard, point it at this repo and set **Root Directory** to `server`.
Add `USDA_API_KEY`, `INSTACART_API_KEY`, `INSTACART_ENVIRONMENT` (`development`
until you have Production Instacart access), and `APP_SHARED_SECRET` in the
project's Environment Variables — never in the Expo app's `.env`. Once
deployed, put the resulting URL (e.g. `https://family-dinner-api.vercel.app`)
in the Expo app's `.env` as `EXPO_PUBLIC_API_BASE_URL`, and the same
`APP_SHARED_SECRET` value as `EXPO_PUBLIC_APP_SHARED_SECRET`.
