import { StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';

// Placeholder for household settings: sign-in, create/join household,
// member list, invite code, notification mute toggle.
// Real content lands in build guide step 3 ("Auth + household onboarding").
export default function HouseholdScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Household</Text>
      <Text style={styles.subtitle}>
        Sign-in, household members, and the invite code will live here.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    opacity: 0.6,
    textAlign: 'center',
  },
});
