import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';

import type { Household, HouseholdMember } from '@/types/database';

interface AppState {
  // Auth
  session: Session | null;
  authLoading: boolean;
  setSession: (session: Session | null) => void;
  setAuthLoading: (loading: boolean) => void;

  // Household membership (null household + membershipLoading=false +
  // membershipError='' means "signed in, but hasn't created/joined a
  // household yet" -> onboarding). A non-empty membershipError means the
  // fetch itself failed (network/RLS/etc) — that must NOT be treated as
  // "no household", or a user who already belongs to one could be routed to
  // onboarding and create a duplicate.
  household: Household | null;
  member: HouseholdMember | null;
  membershipLoading: boolean;
  membershipError: string;
  setMembership: (household: Household | null, member: HouseholdMember | null) => void;
  setMembershipLoading: (loading: boolean) => void;
  setMembershipError: (error: string) => void;

  reset: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  session: null,
  authLoading: true,
  setSession: (session) => set({ session }),
  setAuthLoading: (authLoading) => set({ authLoading }),

  household: null,
  member: null,
  membershipLoading: true,
  membershipError: '',
  setMembership: (household, member) =>
    set({ household, member, membershipLoading: false, membershipError: '' }),
  setMembershipLoading: (membershipLoading) => set({ membershipLoading }),
  setMembershipError: (membershipError) => set({ membershipError, membershipLoading: false }),

  reset: () =>
    set({
      session: null,
      household: null,
      member: null,
      membershipLoading: true,
      membershipError: '',
    }),
}));
