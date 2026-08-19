import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { MealEditSheet } from '@/components/MealEditSheet';
import { Text, View } from '@/components/Themed';
import { formatDayName, formatWeekRange, getWeekDates, isToday, toISODate } from '@/lib/date';
import { fetchMealsForRange, subscribeToMeals } from '@/lib/meals';
import { useAppStore } from '@/lib/store';
import type { Meal } from '@/types/database';

export default function ThisWeekScreen() {
  const household = useAppStore((s) => s.household);
  const [weekOffset, setWeekOffset] = useState(0);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sheetDate, setSheetDate] = useState<Date | null>(null);

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  const mealsByDate = useMemo(() => {
    const map = new Map<string, Meal>();
    for (const meal of meals) map.set(meal.meal_date, meal);
    return map;
  }, [meals]);

  // Guards against out-of-order responses: rapidly tapping the week arrows
  // (or pull-to-refresh while a week-change fetch is in flight) can fire
  // several overlapping fetches. Without this, whichever network response
  // resolves last wins, which isn't necessarily the most recent request —
  // it could paint stale data over the week you've since navigated to.
  const latestRequestId = useRef(0);

  const loadMeals = useCallback(async () => {
    if (!household) return;
    const requestId = ++latestRequestId.current;
    setLoading(true);
    try {
      const start = toISODate(weekDates[0]);
      const end = toISODate(weekDates[6]);
      const data = await fetchMealsForRange(household.id, start, end);
      if (requestId !== latestRequestId.current) return; // a newer request has since started
      setMeals(data);
    } catch (e) {
      console.warn('[planner] failed to load meals:', e);
    } finally {
      if (requestId === latestRequestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [household, weekDates]);

  useEffect(() => {
    // This is the standard "fetch data when household/week changes" effect
    // — loadMeals sets a loading flag before its network call, which trips
    // this lint rule's static analysis even though it's the idiomatic
    // fetch-on-mount pattern (and matches React's own docs), not the
    // derived-state anti-pattern the rule is meant to catch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMeals();
  }, [loadMeals]);

  // Live updates: if another household member adds/edits/removes a meal,
  // this refetches the week so everyone stays in sync without a manual pull.
  useEffect(() => {
    if (!household) return;
    return subscribeToMeals(household.id, loadMeals);
  }, [household, loadMeals]);

  function handleRefresh() {
    setRefreshing(true);
    loadMeals();
  }

  const sheetMeal = sheetDate ? (mealsByDate.get(toISODate(sheetDate)) ?? null) : null;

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

      {loading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        >
          {weekDates.map((date) => {
            const meal = mealsByDate.get(toISODate(date));
            return (
              <Pressable
                key={toISODate(date)}
                style={[styles.dayCard, isToday(date) && styles.dayCardToday]}
                onPress={() => setSheetDate(date)}
              >
                <View style={styles.dayCardDate}>
                  <Text style={styles.dayName}>{formatDayName(date)}</Text>
                  <Text style={styles.dayNumber}>{date.getDate()}</Text>
                </View>
                <View style={styles.dayCardBody}>
                  {meal ? (
                    <>
                      <Text style={styles.mealTitle}>{meal.title}</Text>
                      {meal.notes ? (
                        <Text style={styles.mealNotes} numberOfLines={1}>
                          {meal.notes}
                        </Text>
                      ) : null}
                    </>
                  ) : (
                    <Text style={styles.addDinner}>+ Add dinner</Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {sheetDate && (
        <MealEditSheet
          key={toISODate(sheetDate)}
          visible={!!sheetDate}
          date={sheetDate}
          existingMeal={sheetMeal}
          onClose={() => setSheetDate(null)}
          onSaved={() => {
            setSheetDate(null);
            loadMeals();
          }}
          onDeleted={() => {
            setSheetDate(null);
            loadMeals();
          }}
        />
      )}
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
  list: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
  },
  dayCard: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 14,
    gap: 14,
    alignItems: 'center',
  },
  dayCardToday: {
    borderColor: '#4F46E5',
    borderWidth: 2,
  },
  dayCardDate: {
    width: 44,
    alignItems: 'center',
  },
  dayName: {
    fontSize: 12,
    fontWeight: '600',
    opacity: 0.5,
    textTransform: 'uppercase',
  },
  dayNumber: {
    fontSize: 20,
    fontWeight: '700',
  },
  dayCardBody: {
    flex: 1,
  },
  mealTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  mealNotes: {
    fontSize: 13,
    opacity: 0.5,
    marginTop: 2,
  },
  addDinner: {
    fontSize: 15,
    color: '#4F46E5',
    fontWeight: '500',
  },
});
