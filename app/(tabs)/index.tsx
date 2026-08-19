import { StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';

// Placeholder for the weekly dinner planner.
// Real content (week selector, day cards, add/edit meal sheet) lands in
// build guide step 4: "Weekly planner screen".
export default function ThisWeekScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>This Week</Text>
      <Text style={styles.subtitle}>The weekly dinner planner will live here.</Text>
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
