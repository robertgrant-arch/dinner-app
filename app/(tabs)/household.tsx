import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
} from 'react-native';
import { useFocusEffect } from 'expo-router';

import { Text, useThemeColor, View } from '@/components/Themed';
import { createInviteCode, fetchHouseholdMembers } from '@/lib/household';
import { registerForPushNotifications } from '@/lib/push-notifications';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';
import type { HouseholdMember } from '@/types/database';

export default function HouseholdScreen() {
  const household = useAppStore((s) => s.household);
  const currentMember = useAppStore((s) => s.member);
  // ScrollView (unlike the Themed View it replaced as this screen's root)
  // doesn't auto-theme its background, so without this it stays on the
  // platform default (white) in dark mode while Themed Text switches to a
  // light color on top of it — same class of bug as MealEditSheet's Modal.
  const backgroundColor = useThemeColor({}, 'background');
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [registeringPush, setRegisteringPush] = useState(false);
  const [pushMessage, setPushMessage] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  const loadMembers = useCallback(
    async (isRefresh = false) => {
      if (!household) return;
      if (!isRefresh) setLoadingMembers(true);
      setMembersError('');
      try {
        const data = await fetchHouseholdMembers(household.id);
        setMembers(data);
      } catch (e) {
        console.warn('[household] failed to load members:', e);
        setMembersError(e instanceof Error ? e.message : 'Could not load household members.');
      } finally {
        setLoadingMembers(false);
        setRefreshing(false);
      }
    },
    [household]
  );

  // useFocusEffect fires on initial mount too, so this alone covers both
  // "screen just opened" and "coming back to this tab after editing elsewhere".
  useFocusEffect(
    useCallback(() => {
      loadMembers();
    }, [loadMembers])
  );

  function handleRefresh() {
    setRefreshing(true);
    loadMembers(true);
  }

  async function handleGetInviteCode() {
    if (!household) return;
    setGeneratingCode(true);
    setInviteError('');
    try {
      const code = await createInviteCode(household.id);
      setInviteCode(code);
    } catch (e) {
      setInviteError(e instanceof Error ? e.message : 'Could not create an invite code.');
    } finally {
      setGeneratingCode(false);
    }
  }

  async function handleShare(code: string) {
    try {
      await Share.share({
        message: `Join our Family Dinner household! Open the app and enter this invite code: ${code}`,
      });
    } catch (e) {
      console.warn('[household] share sheet failed:', e);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError('');
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      // On success, AuthProvider's onAuthStateChange listener clears the
      // session and the root layout redirects to sign-in — no local state
      // reset needed here.
    } catch (e) {
      setSignOutError(e instanceof Error ? e.message : 'Could not sign out. Try again.');
      setSigningOut(false);
    }
  }

  async function handleEnableReminders() {
    if (!currentMember) return;
    setRegisteringPush(true);
    setPushMessage('');
    const result = await registerForPushNotifications(currentMember.id);
    switch (result.status) {
      case 'registered':
        setPushMessage("You're all set — dinner reminders will show up on this device.");
        break;
      case 'permission-denied':
        setPushMessage(
          'Notifications are turned off for this app. Enable them in your device Settings to get dinner reminders.'
        );
        break;
      case 'unsupported':
        setPushMessage(result.reason);
        break;
      case 'error':
        setPushMessage(result.message);
        break;
    }
    setRegisteringPush(false);
  }

  if (!household) {
    return (
      <View style={[styles.container, styles.centerFill]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
    >
      <Text style={styles.householdName}>{household.name}</Text>

      <Text style={styles.sectionTitle}>Members</Text>
      {loadingMembers ? (
        <ActivityIndicator />
      ) : (
        members.map((m) => (
          <View key={m.id} style={styles.memberRow}>
            <View style={[styles.avatar, { backgroundColor: m.color }]}>
              <Text style={styles.avatarText}>{m.display_name.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={styles.memberName}>
              {m.display_name}
              {m.id === currentMember?.id ? ' (you)' : ''}
            </Text>
            {m.role === 'owner' && <Text style={styles.roleBadge}>owner</Text>}
          </View>
        ))
      )}
      {membersError ? (
        <View style={styles.errorRow}>
          <Text style={styles.errorText}>{membersError}</Text>
          <Pressable onPress={() => loadMembers()}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Invite someone</Text>
      {inviteCode ? (
        <View style={styles.inviteBox}>
          <Text style={styles.inviteCode}>{inviteCode}</Text>
          <Pressable style={styles.button} onPress={() => handleShare(inviteCode)}>
            <Text style={styles.buttonText}>Share invite code</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={[styles.button, generatingCode && styles.buttonDisabled]}
          disabled={generatingCode}
          onPress={handleGetInviteCode}
        >
          {generatingCode ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Generate invite code</Text>
          )}
        </Pressable>
      )}
      {inviteError ? <Text style={styles.errorText}>{inviteError}</Text> : null}

      <Text style={styles.sectionTitle}>Notifications</Text>
      <Pressable
        style={[styles.button, registeringPush && styles.buttonDisabled]}
        disabled={registeringPush}
        onPress={handleEnableReminders}
      >
        {registeringPush ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Enable dinner reminders</Text>
        )}
      </Pressable>
      {pushMessage ? <Text style={styles.pushMessage}>{pushMessage}</Text> : null}

      <Pressable
        style={[styles.signOutButton, signingOut && styles.buttonDisabled]}
        disabled={signingOut}
        onPress={handleSignOut}
      >
        {signingOut ? (
          <ActivityIndicator color="#DC2626" />
        ) : (
          <Text style={styles.signOutText}>Sign out</Text>
        )}
      </Pressable>
      {signOutError ? (
        <Text style={[styles.errorText, styles.signOutError]}>{signOutError}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 24,
    gap: 8,
  },
  centerFill: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  householdName: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    opacity: 0.5,
    marginTop: 20,
    marginBottom: 8,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontWeight: '700',
  },
  memberName: {
    fontSize: 16,
  },
  roleBadge: {
    fontSize: 12,
    opacity: 0.5,
    marginLeft: 'auto',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
  },
  retryText: {
    color: '#4F46E5',
    fontSize: 13,
    fontWeight: '600',
  },
  inviteBox: {
    gap: 10,
  },
  inviteCode: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  pushMessage: {
    fontSize: 13,
    opacity: 0.6,
    marginTop: 10,
  },
  signOutButton: {
    marginTop: 32,
    alignItems: 'center',
    paddingVertical: 12,
  },
  signOutText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '500',
  },
  signOutError: {
    textAlign: 'center',
  },
});
