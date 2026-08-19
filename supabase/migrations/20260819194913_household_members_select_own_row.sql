-- Fixes a real bug caught while validating the step 10 grants migration
-- against a fresh local Postgres instance: household_members's SELECT
-- policy only allowed `is_household_member(household_id)`, and that
-- helper is marked `stable`, meaning Postgres doesn't guarantee it sees a
-- row inserted earlier in the *same* statement. That matters because
-- lib/household.ts's createHousehold() does exactly
-- `.insert({...}).select().single()` on household_members for the very
-- first member (the household's creator) — the same
-- insert-then-immediately-select-back pattern that required the analogous
-- fix on `households` in the init migration (see supabase/README.md's
-- note on that policy). Reproduced directly: an insert without `.select()`
-- succeeds, the identical insert with `.select()`/`RETURNING` fails with
-- "new row violates row-level security policy for table household_members"
-- — meaning every new user's very first "create a household" action was
-- broken against a real project, not just a hypothetical edge case.
--
-- Fix is the same shape as the households one: let a member always see
-- their own row directly via `user_id = auth.uid()`, which doesn't depend
-- on is_household_member()'s snapshot timing at all.
drop policy "household_members: members can view roster" on household_members;

create policy "household_members: members can view roster" on household_members
  for select using (is_household_member(household_id) or user_id = auth.uid());
