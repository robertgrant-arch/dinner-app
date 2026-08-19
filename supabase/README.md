# Supabase

Schema and Row Level Security for Family Dinner. One migration so far:
`migrations/20260819162414_init_schema.sql` — creates all seven tables, the
`is_household_member()` helper, the `redeem_invite_code()` join RPC, RLS
policies scoped to household membership, and adds the live-updating tables
to the `supabase_realtime` publication (used by build guide step 4).

This migration was validated against a real Postgres 16 instance before
being committed here: applies cleanly end to end, and a simulated
multi-household RLS test confirmed — a user can create a household and see
it back immediately; a second user sees nothing until they redeem a valid
invite code, after which they see exactly that household's meals and can
set their own attendance; a third, uninvited user sees nothing anywhere and
can't read another household's data even by guessing a meal's UUID
directly; a direct (non-invite) attempt to add yourself to someone else's
household is rejected by RLS; a bogus invite code is rejected with a clear
error.

## Applying this to your project

You'll need the [Supabase CLI](https://supabase.com/docs/guides/cli) logged
in (`npx supabase login`) and your project's ref (Project Settings →
General → Reference ID in the Supabase dashboard).

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

That applies `migrations/20260819162414_init_schema.sql` to your live
project. If you'd rather not install/link the CLI, you can instead open the
Supabase dashboard's SQL Editor and paste the contents of that file in
directly — it's a single idempotent script.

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
