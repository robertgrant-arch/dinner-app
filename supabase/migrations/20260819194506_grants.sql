-- Fixes a real gap in every migration before this one: none of them ever
-- GRANTed base table privileges to the `authenticated` role.
--
-- This went unnoticed through steps 1-9 because every local validation
-- pass in this build (a stub Postgres instance simulating multiple signed-
-- in users) manually granted blanket table access to `authenticated` as
-- part of its own test setup, which matches Supabase's *old* "legacy"
-- project behavior — new tables auto-exposed to the Data API roles unless
-- you opt out. This project's own supabase/config.toml documents that new
-- Supabase Cloud projects now default the other way: nothing is reachable
-- through the Data API without an explicit GRANT, RLS policies or not.
-- Row Level Security only ever *narrows* which rows a query can touch —
-- the role still needs the underlying GRANT before it can attempt the
-- query at all, or every request fails with a flat "permission denied for
-- table X" regardless of what any policy says. Caught by re-checking this
-- project's own config.toml during step 10's review, not by the earlier
-- per-step local Postgres validations, since those all had the same blind
-- spot baked into their own test setup.
--
-- Granted only to `authenticated` (never `anon`) — every policy in this
-- schema keys off auth.uid(), which is null for an unauthenticated
-- request, so an anon grant would never resolve to an accessible row or a
-- permitted write anyway; this app requires sign-in for all of it.
--
-- Each line below grants exactly the operations that table actually has a
-- policy for (matching init_schema.sql and push_tokens.sql) — no more.
-- push_tokens deliberately gets no insert/update grant: writes are
-- RPC-only (register_push_token(), SECURITY DEFINER, bypasses grants
-- entirely), and there's no INSERT/UPDATE policy for a direct client
-- write to fall back on even if it were granted.
--
-- IMPORTANT for future migrations: adding a new table needs a matching
-- GRANT line here (or in that migration) for any RLS policy on it to ever
-- be reachable — RLS alone is not sufficient.

grant select, insert, update on households to authenticated;
grant select, insert, update, delete on household_members to authenticated;
grant select, insert, delete on invite_codes to authenticated;
grant select, insert, update, delete on meals to authenticated;
grant select, insert, update, delete on meal_attendance to authenticated;
grant select, insert, update, delete on meal_ingredients to authenticated;
grant select, insert, update, delete on meal_macros to authenticated;
grant select, delete on push_tokens to authenticated;
