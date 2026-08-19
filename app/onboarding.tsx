import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput } from 'react-native';

import { refreshMembership } from '@/components/AuthProvider';
import { Text, View } from '@/components/Themed';
import { createHousehold, joinHousehold } from '@/lib/household';

type Mode = 'choose' | 'create' | 'join';

export default function OnboardingScreen() {
  const [mode, setMode] = useState<Mode>('choose');
  const [householdName, setHouseholdName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleCreate() {
    if (!householdName.trim() || !displayName.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await createHousehold(householdName.trim(), displayName.trim());
      await refreshMembership();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoin() {
    if (!inviteCode.trim() || !displayName.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await joinHousehold(inviteCode.trim(), displayName.trim());
      await refreshMembership();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That invite code didn’t work.');
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === 'choose') {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Welcome!</Text>
        <Text style={styles.subtitle}>
          Create a household to start planning, or join one with an invite code from a family
          member.
        </Text>

        <Pressable style={styles.button} onPress={() => setMode('create')}>
          <Text style={styles.buttonText}>Create a household</Text>
        </Pressable>

        <Pressable style={styles.buttonSecondary} onPress={() => setMode('join')}>
          <Text style={styles.buttonSecondaryText}>Join with an invite code</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {mode === 'create' ? 'Create a household' : 'Join a household'}
      </Text>

      {mode === 'create' && (
        <TextInput
          style={styles.input}
          placeholder="Household name (e.g. The Smiths)"
          placeholderTextColor="#9BA1A6"
          value={householdName}
          onChangeText={setHouseholdName}
        />
      )}

      {mode === 'join' && (
        <TextInput
          style={styles.input}
          placeholder="Invite code (e.g. 4XUGWF)"
          placeholderTextColor="#9BA1A6"
          autoCapitalize="characters"
          value={inviteCode}
          onChangeText={setInviteCode}
        />
      )}

      <TextInput
        style={styles.input}
        placeholder="Your name"
        placeholderTextColor="#9BA1A6"
        value={displayName}
        onChangeText={setDisplayName}
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        style={[styles.button, submitting && styles.buttonDisabled]}
        disabled={submitting}
        onPress={mode === 'create' ? handleCreate : handleJoin}
      >
        {submitting ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>{mode === 'create' ? 'Create' : 'Join'}</Text>
        )}
      </Pressable>

      <Pressable style={styles.linkButton} onPress={() => setMode('choose')} disabled={submitting}>
        <Text style={styles.linkButtonText}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    opacity: 0.6,
    textAlign: 'center',
    marginBottom: 24,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  button: {
    backgroundColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonSecondary: {
    borderWidth: 1,
    borderColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonSecondaryText: {
    color: '#4F46E5',
    fontSize: 16,
    fontWeight: '600',
  },
  linkButton: {
    marginTop: 8,
    alignItems: 'center',
  },
  linkButtonText: {
    color: '#4F46E5',
    fontSize: 15,
    fontWeight: '500',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
    textAlign: 'center',
  },
});
