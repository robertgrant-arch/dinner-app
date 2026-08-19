import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { Text, View } from '@/components/Themed';
import { formatWeekRange, getWeekDates, toISODate } from '@/lib/date';
import { trimTrailingZero } from '@/lib/format';
import {
  applyHaveAtHome,
  type GroceryItem,
  mergeGroceryItems,
  setGroceryItemChecked,
} from '@/lib/grocery';
import { subscribeToMealIngredients } from '@/lib/ingredients';
import { createInstacartList } from '@/lib/instacart';
import { fetchMealsForRange, subscribeToMeals } from '@/lib/meals';
import { useAppStore } from '@/lib/store';
import type { MealWithDetails } from '@/types/database';

export default function GroceryListScreen() {
  const household = useAppStore((s) => s.household);
  const [weekOffset, setWeekOffset] = useState(0);
  const [meals, setMeals] = useState<MealWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [sendingToInstacart, setSendingToInstacart] = useState(false);
  const [error, setError] = useState('');

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  const items = useMemo(() => mergeGroceryItems(meals), [meals]);
  const neededItems = useMemo(() => items.filter((item) => !item.checked), [items]);
  const neededCount = neededItems.length;

  // Same out-of-order-response guard as the weekly planner (see
  // app/(tabs)/index.tsx) — needed here too since switching weeks or
  // pulling to refresh can fire overlapping fetches.
  const latestRequestId = useRef(0);

  const loadMeals = useCallback(
    async (isRefresh = false) => {
      if (!household) return;
      const requestId = ++latestRequestId.current;
      // Pull-to-refresh already shows its own native spinner via
      // RefreshControl — flipping the full-screen `loading` flag too would
      // swap the whole list out for a full-screen spinner instead of
      // refreshing in place (see the matching comment in app/(tabs)/index.tsx).
      if (!isRefresh) setLoading(true);
      try {
        const start = toISODate(weekDates[0]);
        const end = toISODate(weekDates[6]);
        const data = await fetchMealsForRange(household.id, start, end);
        if (requestId !== latestRequestId.current) return;
        setMeals(data);
      } catch (e) {
        console.warn('[grocery-list] failed to load meals:', e);
      } finally {
        if (requestId === latestRequestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [household, weekDates]
  );

  useEffect(() => {
    // Standard fetch-on-mount/dependency-change pattern — see the matching
    // comment in app/(tabs)/index.tsx for why this needs the disable.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMeals();
  }, [loadMeals]);

  // Live updates: refetch if any meal in this household changes (title,
  // servings, added/removed entirely) or if any ingredient anywhere in the
  // household changes (added, removed, edited, checked off) — on this
  // device or another family member's.
  useEffect(() => {
    if (!household) return;
    // Wrapped in arrow functions, not passed directly — see the matching
    // comment in app/(tabs)/index.tsx: Supabase calls this with a realtime
    // payload argument that would otherwise land in loadMeals's own
    // `isRefresh` parameter position.
    const unsubMeals = subscribeToMeals(household.id, () => loadMeals());
    const unsubIngredients = subscribeToMealIngredients(() => loadMeals());
    return () => {
      unsubMeals();
      unsubIngredients();
    };
  }, [household, loadMeals]);

  function handleRefresh() {
    setRefreshing(true);
    loadMeals(true);
  }

  async function handleToggleItem(item: GroceryItem) {
    const nextChecked = !item.checked;
    // Optimistic: flip have_at_home on every underlying ingredient row this
    // merged item represents, across whichever meals contributed it. Uses a
    // functional update scoped to just these ingredient ids (not a
    // before/after snapshot of the whole `meals` array) so a revert below
    // can never clobber a *different* item's concurrently in-flight toggle.
    setMeals((prev) => applyHaveAtHome(prev, item.ingredientIds, nextChecked));
    setTogglingKey(item.key);
    setError('');
    try {
      const failedIds = await setGroceryItemChecked(item, nextChecked);
      if (failedIds.length > 0) {
        // Revert only the rows that actually failed to persist — the rest
        // of this item's rows (and any other item's rows) already
        // succeeded and must stay as-is.
        setMeals((prev) => applyHaveAtHome(prev, failedIds, !nextChecked));
        setError(
          failedIds.length === item.ingredientIds.length
            ? 'Could not update that item.'
            : "Couldn't update part of that item — some rows may be out of sync."
        );
      }
    } catch (e) {
      // setGroceryItemChecked uses allSettled internally and shouldn't
      // throw, but guard anyway rather than leaving the optimistic update
      // stuck if something upstream still does.
      setMeals((prev) => applyHaveAtHome(prev, item.ingredientIds, !nextChecked));
      setError(e instanceof Error ? e.message : 'Could not update that item.');
    } finally {
      setTogglingKey(null);
    }
  }

  async function handleSendToInstacart() {
    if (!household || neededItems.length === 0) return;
    setSendingToInstacart(true);
    setError('');
    try {
      const title = `${household.name} — ${weekOffset === 0 ? 'This Week' : formatWeekRange(weekDates)}`;
      const url = await createInstacartList(title, neededItems);
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open Instacart.');
    } finally {
      setSendingToInstacart(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.weekSelector}>
        <Pressable
          onPress={() => setWeekOffset((w) => w - 1)}
          hitSlop={12}
          style={styles.weekArrow}
        >
          <Text style={styles.weekArrowText}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setWeekOffset(0)} disabled={weekOffset === 0}>
          <Text style={styles.weekLabel}>
            {weekOffset === 0 ? 'This Week' : formatWeekRange(weekDates)}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setWeekOffset((w) => w + 1)}
          hitSlop={12}
          style={styles.weekArrow}
        >
          <Text style={styles.weekArrowText}>›</Text>
        </Pressable>
      </View>

      {!loading && items.length > 0 && (
        <View style={styles.summaryRow}>
          <Text style={styles.summary}>
            {neededCount === 0
              ? 'Everything is checked off'
              : `${neededCount} item${neededCount === 1 ? '' : 's'} to buy`}
          </Text>
          {neededCount > 0 && (
            <Pressable
              style={[styles.instacartButton, sendingToInstacart && styles.disabled]}
              disabled={sendingToInstacart}
              onPress={handleSendToInstacart}
            >
              {sendingToInstacart ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.instacartButtonText}>Send to Instacart</Text>
              )}
            </Pressable>
          )}
        </View>
      )}

      {loading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        >
          {items.length === 0 ? (
            <Text style={styles.emptyText}>
              No ingredients logged for this week&apos;s dinners yet. Add some from a meal&apos;s
              ingredients list on the This Week tab.
            </Text>
          ) : (
            items.map((item) => (
              <Pressable
                key={item.key}
                style={styles.itemRow}
                disabled={togglingKey === item.key}
                onPress={() => handleToggleItem(item)}
              >
                <View style={[styles.checkbox, item.checked && styles.checkboxChecked]}>
                  {item.checked && <Text style={styles.checkboxMark}>✓</Text>}
                </View>
                <View style={styles.itemTextGroup}>
                  <Text style={[styles.itemName, item.checked && styles.itemNameMuted]}>
                    {item.quantity ? `${trimTrailingZero(item.quantity)} ` : ''}
                    {item.unit ? `${item.unit} ` : ''}
                    {item.name}
                    {item.hasUnmeasuredContribution ? ' (+ more, amount not specified)' : ''}
                  </Text>
                  <Text style={styles.itemMeta}>{item.mealTitles.join(', ')}</Text>
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  weekArrow: {
    width: 32,
    alignItems: 'center',
  },
  weekArrowText: {
    fontSize: 24,
    color: '#4F46E5',
  },
  weekLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    gap: 12,
  },
  summary: {
    fontSize: 13,
    opacity: 0.5,
    flexShrink: 1,
  },
  instacartButton: {
    backgroundColor: '#0AAD0A',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  instacartButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.5,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 4,
  },
  emptyText: {
    textAlign: 'center',
    opacity: 0.5,
    marginTop: 40,
    fontSize: 15,
    paddingHorizontal: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#4F46E5',
  },
  checkboxMark: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  itemTextGroup: {
    flex: 1,
  },
  itemName: {
    fontSize: 16,
  },
  itemNameMuted: {
    opacity: 0.4,
    textDecorationLine: 'line-through',
  },
  itemMeta: {
    fontSize: 12,
    opacity: 0.5,
    marginTop: 2,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
    textAlign: 'center',
    paddingBottom: 12,
  },
});
