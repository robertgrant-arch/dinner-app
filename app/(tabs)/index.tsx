import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { MealEditSheet } from '@/components/MealEditSheet';
import { Text, View } from '@/components/Themed';
import { formatDayName, formatWeekRange, getWeekDates, isToday, toISODate } from '@/lib/date';
import { fetchHouseholdMembers } from '@/lib/household';
import { fetchMealsForRange, subscribeToMealAttendance, subscribeToMeals } from '@/lib/meals';
import { toPerServingDisplay } from '@/lib/macros';
import { useAppStore } from '@/lib/store';
import type { HouseholdMember, MealWithDetails } from '@/types/database';

export default function ThisWeekScreen() {
  const household = useAppStore((s) => s.household);
  const currentMember = useAppStore((s) => s.member);
  const [weekOffset, setWeekOffset] = useState(0);
  const [meals, setMeals] = useState<MealWithDetails[]>([]);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sheetDate, setSheetDate] = useState<Date | null>(null);
  const [myDinnersOnly, setMyDinnersOnly] = useState(false);

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  const mealsByDate = useMemo(() => {
    const map = new Map<string, MealWithDetails>();
    for (const meal of meals) map.set(meal.meal_date, meal);
    return map;
  }, [meals]);
  const membersById = useMemo(() => {
    const map = new Map<string, HouseholdMember>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  // Guards against out-of-order responses: rapidly tapping the week arrows
  // (or pull-to-refresh while a week-change fetch is in flight) can fire
  // several overlapping fetches. Without this, whichever network response
  // resolves last wins, which isn't necessarily the most recent request —
  // it could paint stale data over the week you've since navigated to.
  const latestRequestId = useRef(0);

  const loadMeals = useCallback(
    async (isRefresh = false) => {
      if (!household) return;
      const requestId = ++latestRequestId.current;
      // Pull-to-refresh already shows its own native spinner via
      // RefreshControl — flipping the full-screen `loading` flag too would
      // unmount the ScrollView (and that spinner with it) and swap in the
      // full-screen ActivityIndicator instead, replacing an in-place refresh
      // with a jarring "whole list disappears" flash.
      if (!isRefresh) setLoading(true);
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
    },
    [household, weekDates]
  );

  useEffect(() => {
    // This is the standard "fetch data when household/week changes" effect
    // — loadMeals sets a loading flag before its network call, which trips
    // this lint rule's static analysis even though it's the idiomatic
    // fetch-on-mount pattern (and matches React's own docs), not the
    // derived-state anti-pattern the rule is meant to catch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMeals();
  }, [loadMeals]);

  useEffect(() => {
    if (!household) return;
    // Not surfaced as a visible error banner: this only degrades the
    // "who's cooking" picker/attendance names, and the household tab has
    // its own retry-able member list for the primary view of this data.
    fetchHouseholdMembers(household.id)
      .then(setMembers)
      .catch((e) => console.warn('[planner] failed to load household members:', e));
  }, [household]);

  // Live updates: if another household member adds/edits/removes a meal (or
  // changes attendance/cook), this refetches the week so everyone stays in
  // sync without a manual pull.
  useEffect(() => {
    if (!household) return;
    // Wrapped in arrow functions rather than passed directly: Supabase
    // calls this callback with a realtime payload argument, which would
    // otherwise land in loadMeals's own `isRefresh` parameter position —
    // an unrelated object being truthy would silently (and wrongly) skip
    // the loading indicator for every realtime-triggered refetch.
    const unsubMeals = subscribeToMeals(household.id, () => loadMeals());
    // meal_attendance doesn't carry household_id directly, so this can't be
    // filtered server-side the way subscribeToMeals is — it just refetches
    // the whole visible week on any attendance change anywhere in the
    // household, which is cheap enough at family scale.
    const unsubAttendance = subscribeToMealAttendance(() => loadMeals());
    return () => {
      unsubMeals();
      unsubAttendance();
    };
  }, [household, loadMeals]);

  function handleRefresh() {
    setRefreshing(true);
    loadMeals(true);
  }

  const sheetMeal = sheetDate ? (mealsByDate.get(toISODate(sheetDate)) ?? null) : null;

  const visibleDates = myDinnersOnly
    ? weekDates.filter((date) => {
        const meal = mealsByDate.get(toISODate(date));
        if (!meal || !currentMember) return false;
        const myStatus = meal.meal_attendance.find((a) => a.member_id === currentMember.id)?.status;
        return (myStatus ?? 'in') === 'in';
      })
    : weekDates;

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

      <Pressable style={styles.filterRow} onPress={() => setMyDinnersOnly((v) => !v)}>
        <View style={[styles.checkbox, myDinnersOnly && styles.checkboxChecked]}>
          {myDinnersOnly && <Text style={styles.checkboxMark}>✓</Text>}
        </View>
        <Text style={styles.filterLabel}>Just my dinners</Text>
      </Pressable>

      {loading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        >
          {visibleDates.length === 0 ? (
            <Text style={styles.emptyText}>No dinners this week where you&apos;re in — yet.</Text>
          ) : (
            visibleDates.map((date) => {
              const meal = mealsByDate.get(toISODate(date));
              const cook = meal?.cook_member_id ? membersById.get(meal.cook_member_id) : undefined;
              // A member with no meal_attendance row (e.g. they joined the
              // household after this meal was created, so the seed trigger
              // never ran for them) defaults to "in" — same convention the
              // myDinnersOnly filter below already uses. Filtering the raw
              // rows instead would undercount them here.
              const inCount = meal
                ? members.filter(
                    (m) =>
                      (meal.meal_attendance.find((a) => a.member_id === m.id)?.status ?? 'in') ===
                      'in'
                  ).length
                : 0;
              const totalCount = members.length;
              const macroBadgeText = meal ? formatMacroBadge(meal) : '';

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
                        <View style={styles.mealMetaRow}>
                          {cook && (
                            <View style={styles.metaChip}>
                              <View style={[styles.avatar, { backgroundColor: cook.color }]}>
                                <Text style={styles.avatarText}>
                                  {cook.display_name.charAt(0).toUpperCase()}
                                </Text>
                              </View>
                              <Text style={styles.metaChipText}>{cook.display_name}</Text>
                            </View>
                          )}
                          {totalCount > 0 && (
                            <Text style={styles.attendanceSummary}>
                              {inCount}/{totalCount} in
                            </Text>
                          )}
                        </View>
                        {macroBadgeText ? (
                          <Text style={styles.macroBadge}>{macroBadgeText}</Text>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.addDinner}>+ Add dinner</Text>
                    )}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      {sheetDate && (
        // Keyed on date only, not on the meal's content — so a realtime
        // update to whatever meal is currently open (someone else edits it
        // on another device while you have it open) won't remount and blow
        // away in-progress typing. The tradeoff: the sheet can briefly show
        // a stale snapshot of that one meal until it's closed and reopened.
        // That's judged safe rather than a data-integrity risk, because
        // every write the sheet makes is either an explicit per-field
        // operation (attendance, ingredients — never a full-state diff) or
        // an intentional overwrite consistent with the "last write wins"
        // behavior already documented in lib/meals.ts's upsertMeal.
        <MealEditSheet
          key={toISODate(sheetDate)}
          visible={!!sheetDate}
          date={sheetDate}
          existingMeal={sheetMeal}
          members={members}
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

function formatMacroBadge(meal: MealWithDetails): string {
  if (!meal.meal_macros) return '';
  const perServing = toPerServingDisplay(meal.meal_macros, meal.servings);
  const parts: string[] = [];
  if (perServing.calories !== null) parts.push(`${perServing.calories} cal`);
  if (perServing.protein_g !== null) parts.push(`${perServing.protein_g}p`);
  if (perServing.carbs_g !== null) parts.push(`${perServing.carbs_g}c`);
  if (perServing.fat_g !== null) parts.push(`${perServing.fat_g}f`);
  return parts.join(' · ');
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
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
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
    fontSize: 12,
    fontWeight: '700',
  },
  filterLabel: {
    fontSize: 14,
    opacity: 0.7,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
  },
  emptyText: {
    textAlign: 'center',
    opacity: 0.5,
    marginTop: 40,
    fontSize: 15,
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
  mealMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  avatar: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
  metaChipText: {
    fontSize: 12,
    opacity: 0.6,
  },
  attendanceSummary: {
    fontSize: 12,
    opacity: 0.5,
  },
  macroBadge: {
    fontSize: 12,
    opacity: 0.5,
    marginTop: 3,
  },
  addDinner: {
    fontSize: 15,
    color: '#4F46E5',
    fontWeight: '500',
  },
});
