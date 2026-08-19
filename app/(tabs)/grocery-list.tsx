import { StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';

// Placeholder for the weekly grocery list + Instacart handoff.
// Real content lands in build guide step 8 ("Weekly grocery list") and
// step 9 ("Instacart handoff").
export default function GroceryListScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Grocery List</Text>
      <Text style={styles.subtitle}>
        This week&apos;s merged ingredient list, and the Instacart handoff button, will live here.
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
