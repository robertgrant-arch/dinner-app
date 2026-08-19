# Supabase

Schema and Row Level Security for Family Dinner. Six migrations so far:

- `migrations/20260819162414_init_schema.sql` — creates all seven core
  tables, the `is_household_member()` helper, the `redeem_invite_code()`
  join RPC, RLS policies scoped to household membership, and adds the
  live-updating tables to the `supabase_realtime` publication (used by
  build guide step 4).
- `migrations/20260819183425_meal_attendance_defaults.sql` — a trigger that
  seeds every current household member's attendance to `'in'` when a meal
  is created (build guide step 5).
- `migrations/20260819192601_push_tokens.sql` — the `push_tokens` table and
  `register_push_token()` RPC used by the dinner-reminder notifications
  (build guide step 10).
- `migrations/20260819194506_grants.sql` — **fixes a bug affecting the
  entire app, not just push notifications**: none of the migrations above
  ever GRANTed base table privileges to the `authenticated` role. This
  went unnoticed through steps 1-9 because every local validation pass
  used a test-harness stub that manually granted blanket table access
  (matching Supabase's old "legacy" auto-expose behavior). This project's
  own `config.toml` documents that new Supabase Cloud projects default the
  other way now — nothing reachable through the Data API without an
  explicit GRANT, regardless of RLS policies. Caught by re-checking
  `config.toml` during step 10's review, then reproduced locally (a fresh
  stub database with _no_ blanket grants gave a flat "permission denied
  for table X" on every query, RLS policies notwithstanding) before being
  fixed. See that migration's own comments for exactly what's granted and
  why.
- `migrations/20260819194913_household_members_select_own_row.sql` —
  fixes a second bug found while re-validating end-to-end after the grants
  fix above: `household_members`'s SELECT policy only allowed
  `is_household_member(household_id)`, a `stable` function that isn't
  guaranteed to see a row inserted earlier in the _same_ statement. That
  broke `lib/household.ts`'s `createHousehold()` — its
  `.insert({...}).select().single()` for a household's very first member
  (the creator) failed with "new row violates row-level security policy"
  once the missing grant above was fixed and this policy gap was actually
  reachable. Same root cause and same shape of fix as the `households`
  table's own creation-time policy gap (see the note further down this
  file) — a member can now always see their own row directly via
  `user_id = auth.uid()`, independent of the helper function's snapshot
  timing.
- `migrations/20260819201155_household_members_role_column_lockdown.sql` —
  found during the step 12 pre-deploy security review, not by app testing:
  the "a member can edit their own row" UPDATE policy on `household_members`
  only checks `user_id = auth.uid()`, with no restriction on which columns
  change. Combined with the table-level UPDATE grant, any signed-in member
  could self-promote `role` from `'member'` to `'owner'` via a direct
  PostgREST call — no app code path does this, but nothing stops a raw
  request with a valid anon key + session token. `role` is display-only
  today (see the "owner" badge in `app/(tabs)/household.tsx`), so this had
  no exploitable effect yet, but it's a privilege-escalation hole waiting to
  activate the moment anything checks `role`. Fixed with column-level
  GRANTs — `authenticated` can now only UPDATE `display_name` and `color` on
  this table, never `role`/`household_id`/`user_id`, regardless of what RLS
  would otherwise allow.

Each was validated against a real Postgres 16 instance (a stub `auth`
schema plus role-switching to simulate multiple signed-in users) before
being committed, not just read over as SQL:

- **init_schema**: a user can create a household and see it back
  immediately; a second user sees nothing until they redeem a valid invite
  code, after which they see exactly that household's meals and can set
  their own attendance; a third, uninvited user sees nothing anywhere and
  can't read another household's data even by guessing a meal's UUID
  directly; a direct (non-invite) attempt to add yourself to someone else's
  household is rejected by RLS; a bogus invite code is rejected with a
  clear error.
- **push_tokens**: a member can register their own device token via the
  RPC and see it back; a second household member can't see the first
  member's token row (RLS); a member can't register a token under a
  _different_ member's id (the RPC's own ownership check, independent of
  RLS); a member signing into a device another family member previously
  used correctly reassigns that device's token to them (delete-then-insert
  inside the RPC, not two separate client calls that could race); an
  uninvited user with no household membership at all is rejected cleanly;
  a direct client-side `insert`/`update` that bypasses the RPC is rejected
  by RLS (there's deliberately no INSERT/UPDATE policy — only the RPC path
  is allowed to write); the service role (used by the reminder-sending
  Edge Function, see `functions/README.md`) can read every household's
  tokens, bypassing RLS as intended.
- **grants + household_members_select_own_row (re-validated together)**:
  after finding the missing-grants bug, every earlier scenario above was
  re-run end to end against a _fresh_ stub database seeded with only the
  app's own migrations — no test-harness shortcut grants — to confirm the
  app's migrations are self-sufficient against a real project: household
  creation (insert + immediate select-back, matching
  `lib/household.ts`), the creator adding themselves as owner (insert +
  select-back — this is what caught the second bug), invite code
  creation, a second user redeeming it and then seeing the roster, meal
  creation, attendance auto-seeding via the trigger, a member updating
  their own attendance, adding an ingredient, logging macros, registering
  a push token and reading it back, a third uninvited user seeing nothing
  anywhere, cascade delete on removing a meal, and a member removing
  themselves from the household. All 15 steps passed only after both
  fixes were in place.
- **household_members_role_column_lockdown**: re-validated against a fresh
  local Postgres instance seeded with all six migrations. A non-owner
  member updating their own `display_name` or `color` alone still
  succeeds; updating `role` alone, or `display_name` and `role` together in
  one statement, is rejected with a permission error (Postgres rejects the
  whole statement, not just the disallowed column) and leaves the row
  unchanged; updating a _different_ member's row still fails via RLS as
  before. Also re-ran the two earlier critical-bug regression scenarios
  (household create-then-select-back, first-member create-then-select-back)
  on top of this migration to confirm neither broke.

## Applying this to your project

You'll need the [Supabase CLI](https://supabase.com/docs/guides/cli) logged
in (`npx supabase login`) and your project's ref (Project Settings →
General → Reference ID in the Supabase dashboard).

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

That applies every migration in `migrations/` (in filename/timestamp order)
to your live project. If you'd rather not install/link the CLI, you can
instead open the Supabase dashboard's SQL Editor and paste each file's
contents in directly, oldest timestamp first — each is a single idempotent
script.

After it's applied, go to Project Settings → API and copy the Project URL
and anon/public key into this repo's `.env` (see `.env.example` at the
project root) as `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY`.

## A note on the `households` SELECT policy

It reads `is_household_member(id) or created_by = auth.uid()` rather than
just the membership check. That second clause isn't optional polish — when
a client creates a household with `.insert(...).select()`, Supabase
re-checks the new row against the SELECT policy before returning it, and at
that exact instant the creator's own `household_members` row doesn't exist
yet (that's a second, separate insert the app makes right after). Without
it, creating a household from the app would fail outright. This was caught
by testing against a real database rather than just reading the SQL.
