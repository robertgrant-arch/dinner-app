import { supabase } from '@/lib/supabase';
import type { Household, HouseholdMember } from '@/types/database';

/**
 * Looks up the signed-in user's household membership. A user can only ever
 * belong to one household in this MVP, so `.limit(1).maybeSingle()` is
 * enough — if that changes later (e.g. supporting two households, a
 * co-parenting split schedule), this needs a picker instead.
 */
export async function fetchMembership(): Promise<{
  household: Household | null;
  member: HouseholdMember | null;
}> {
  const { data, error } = await supabase
    .from('household_members')
    .select('*, households(*)')
    .limit(1)
    .maybeSingle();

  // Deliberately NOT swallowed into `{ household: null, member: null }` here.
  // That shape is how the app root distinguishes "signed in, never onboarded"
  // (-> show onboarding) from a real fetch failure. A signed-in user who
  // already belongs to a household but hits a transient network/RLS error
  // would otherwise land on the onboarding screen and risk creating a
  // duplicate household. Callers must catch this and show a retry state.
  if (error) {
    throw error;
  }

  if (!data) {
    return { household: null, member: null };
  }

  const { households, ...member } = data as HouseholdMember & { households: Household };
  return { household: households, member: member as HouseholdMember };
}

export async function createHousehold(
  householdName: string,
  displayName: string
): Promise<{ household: Household; member: HouseholdMember }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not signed in');

  const { data: household, error: householdError } = await supabase
    .from('households')
    .insert({ name: householdName, created_by: user.id })
    .select()
    .single();
  if (householdError) throw householdError;

  const { data: member, error: memberError } = await supabase
    .from('household_members')
    .insert({
      household_id: household.id,
      user_id: user.id,
      display_name: displayName,
      role: 'owner',
    })
    .select()
    .single();
  if (memberError) throw memberError;

  return { household, member };
}

export async function joinHousehold(
  inviteCode: string,
  displayName: string
): Promise<HouseholdMember> {
  const { data, error } = await supabase.rpc('redeem_invite_code', {
    invite_code: inviteCode.trim().toUpperCase(),
    member_display_name: displayName,
  });
  if (error) throw error;
  return data as HouseholdMember;
}

export async function createInviteCode(householdId: string): Promise<string> {
  const { data, error } = await supabase
    .from('invite_codes')
    .insert({ household_id: householdId })
    .select('code')
    .single();
  if (error) throw error;
  return data.code as string;
}

export async function fetchHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
  const { data, error } = await supabase
    .from('household_members')
    .select('*')
    .eq('household_id', householdId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data as HouseholdMember[];
}
