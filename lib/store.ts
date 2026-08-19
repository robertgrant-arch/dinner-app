import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';

import type { Household, HouseholdMember } from '@/types/database';

interface AppState {
  // Auth
  session: Session | null;
  authLoading: boolean;
  setSession: (session: Session | null) => void;
  setAuthLoading: (loading: boolean) => void;

  // Household membership (null household + membershipLoading=false means
  // "signed in, but hasn't created/joined a household yet" -> onboarding).
  household: Household | null;
  member: HouseholdMember | null;
  membershipLoading: boolean;
  setMembership: (household: Household | null, member: HouseholdMember | null) => void;
  setMembershipLoading: (loading: boolean) => void;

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
  setMembership: (household, member) => set({ household, member, membershipLoading: false }),
  setMembershipLoading: (membershipLoading) => set({ membershipLoading }),

  reset: () =>
    set({
      session: null,
      household: null,
      member: null,
      membershipLoading: true,
    }),
}));
