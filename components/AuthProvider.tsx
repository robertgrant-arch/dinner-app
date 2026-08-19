import { useEffect } from 'react';
import type { PropsWithChildren } from 'react';

import { fetchMembership } from '@/lib/household';
import { subscribeToAuthDeepLinks } from '@/lib/auth-linking';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';

/**
 * Mounted once at the app root (see app/_layout.tsx). Keeps the zustand
 * store's session + household-membership state in sync with Supabase, and
 * wires up the magic-link deep-link handler. Renders children immediately —
 * screens read `authLoading` / `membershipLoading` off the store themselves
 * to decide what to show.
 */
export function AuthProvider({ children }: PropsWithChildren) {
  const setSession = useAppStore((s) => s.setSession);
  const setAuthLoading = useAppStore((s) => s.setAuthLoading);
  const setMembership = useAppStore((s) => s.setMembership);
  const setMembershipLoading = useAppStore((s) => s.setMembershipLoading);
  const setMembershipError = useAppStore((s) => s.setMembershipError);
  const reset = useAppStore((s) => s.reset);

  useEffect(() => {
    const unsubscribeLinks = subscribeToAuthDeepLinks();

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setAuthLoading(false);
      if (!session) {
        reset();
        setAuthLoading(false);
      }
    });

    return () => {
      unsubscribeLinks();
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const session = useAppStore((s) => s.session);
  const authLoading = useAppStore((s) => s.authLoading);

  useEffect(() => {
    if (authLoading) return;

    if (!session) {
      setMembership(null, null);
      return;
    }

    setMembershipLoading(true);
    fetchMembership()
      .then(({ household, member }) => {
        setMembership(household, member);
      })
      .catch((e) => {
        console.warn('[AuthProvider] failed to fetch membership:', e);
        setMembershipError(
          e instanceof Error ? e.message : 'Could not load your household. Try again.'
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, authLoading]);

  return children;
}

/** Call after creating/joining a household so the store reflects it right away. */
export async function refreshMembership() {
  const setMembership = useAppStore.getState().setMembership;
  const { household, member } = await fetchMembership();
  setMembership(household, member);
}

/**
 * Call to retry after a membership fetch failure (see membershipError in the
 * store). Mirrors the effect in AuthProvider above but is callable on demand
 * from a retry button rather than only on session change.
 */
export async function retryMembership() {
  const { setMembership, setMembershipLoading, setMembershipError } = useAppStore.getState();
  setMembershipLoading(true);
  try {
    const { household, member } = await fetchMembership();
    setMembership(household, member);
  } catch (e) {
    console.warn('[AuthProvider] retry membership fetch failed:', e);
    setMembershipError(
      e instanceof Error ? e.message : 'Could not load your household. Try again.'
    );
  }
}
