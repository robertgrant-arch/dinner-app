import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { Text, View } from '@/components/Themed';
import { createInviteCode, fetchHouseholdMembers } from '@/lib/household';
import { supabase } from '@/lib/supabase';
import { useAppStore } from '@/lib/store';
import type { HouseholdMember } from '@/types/database';

export default function HouseholdScreen() {
  const household = useAppStore((s) => s.household);
  const currentMember = useAppStore((s) => s.member);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!household) return;
    setLoadingMembers(true);
    try {
      const data = await fetchHouseholdMembers(household.id);
      setMembers(data);
    } finally {
      setLoadingMembers(false);
    }
  }, [household]);

  // useFocusEffect fires on initial mount too, so this alone covers both
  // "screen just opened" and "coming back to this tab after editing elsewhere".
  useFocusEffect(
    useCallback(() => {
      loadMembers();
    }, [loadMembers])
  );

  async function handleGetInviteCode() {
    if (!household) return;
    setGeneratingCode(true);
    try {
      const code = await createInviteCode(household.id);
      setInviteCode(code);
    } catch (e) {
      console.warn('[household] failed to create invite code:', e);
    } finally {
      setGeneratingCode(false);
    }
  }

  async function handleShare(code: string) {
    await Share.share({
      message: `Join our Family Dinner household! Open the app and enter this invite code: ${code}`,
    });
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  if (!household) {
    return (
      <View style={styles.container}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View style={styles.container}>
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

      <Pressable style={styles.signOutButton} onPress={handleSignOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 8,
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
});
