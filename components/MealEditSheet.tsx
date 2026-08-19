import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import { Text, TextInput, useThemeColor, View } from '@/components/Themed';
import { setAttendance } from '@/lib/attendance';
import { formatDayName, formatShortDate, toISODate } from '@/lib/date';
import { trimTrailingZero } from '@/lib/format';
import { addIngredient, deleteIngredient, updateIngredient } from '@/lib/ingredients';
import { estimateMacros } from '@/lib/macro-estimate';
import { upsertMacros } from '@/lib/macros';
import { deleteMeal, upsertMeal } from '@/lib/meals';
import { useAppStore } from '@/lib/store';
import type {
  AttendanceStatus,
  HouseholdMember,
  MacroSource,
  MealIngredient,
  MealWithDetails,
} from '@/types/database';

interface Props {
  visible: boolean;
  date: Date;
  existingMeal: MealWithDetails | null;
  members: HouseholdMember[];
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

const ATTENDANCE_OPTIONS: { status: AttendanceStatus; label: string }[] = [
  { status: 'in', label: 'In' },
  { status: 'maybe', label: 'Maybe' },
  { status: 'out', label: 'Out' },
];

export function MealEditSheet({
  visible,
  date,
  existingMeal,
  members,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const household = useAppStore((s) => s.household);
  const member = useAppStore((s) => s.member);
  // Modal content doesn't inherit the app's theme automatically the way a
  // plain screen does — without this, the sheet stayed on the platform's
  // default (light) background in dark mode while the Themed Text inside
  // it correctly switched to white, making most of the form unreadable.
  const backgroundColor = useThemeColor({}, 'background');

  // No useEffect-based reset here on purpose: the parent mounts a fresh
  // MealEditSheet (via a `key` on date/meal id) each time a different day
  // or meal is opened, so these lazy initializers already pick up the right
  // starting values without needing to resync after the fact.
  const [title, setTitle] = useState(existingMeal?.title ?? '');
  const [notes, setNotes] = useState(existingMeal?.notes ?? '');
  const [recipeUrl, setRecipeUrl] = useState(existingMeal?.recipe_url ?? '');
  const [servings, setServings] = useState(String(existingMeal?.servings ?? 4));
  const [cookMemberId, setCookMemberId] = useState<string | null>(
    existingMeal?.cook_member_id ?? null
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  // --- Attendance: saves immediately per-toggle (see handleAttendanceChange)
  // rather than waiting for the main Save button — it's a single field per
  // person, not a form draft, so there's nothing to "cancel" back out of.
  const [attendance, setAttendanceMap] = useState<Record<string, AttendanceStatus>>(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const row of existingMeal?.meal_attendance ?? []) {
      map[row.member_id] = row.status;
    }
    return map;
  });
  const [savingAttendanceFor, setSavingAttendanceFor] = useState<string | null>(null);

  // --- Ingredients: also save immediately (add/remove/edit), same reasoning
  // as attendance — each row is its own independent record, not form state.
  const [ingredients, setIngredients] = useState<MealIngredient[]>(
    existingMeal?.meal_ingredients ?? []
  );
  const [newIngredientName, setNewIngredientName] = useState('');
  const [newIngredientQty, setNewIngredientQty] = useState('');
  const [newIngredientUnit, setNewIngredientUnit] = useState('');
  const [addingIngredient, setAddingIngredient] = useState(false);

  // --- Macros: a small form of its own with an explicit Save action, since
  // partial numbers mid-typing shouldn't get written on every keystroke.
  const [calories, setCalories] = useState(existingMeal?.meal_macros?.calories?.toString() ?? '');
  const [protein, setProtein] = useState(existingMeal?.meal_macros?.protein_g?.toString() ?? '');
  const [carbs, setCarbs] = useState(existingMeal?.meal_macros?.carbs_g?.toString() ?? '');
  const [fat, setFat] = useState(existingMeal?.meal_macros?.fat_g?.toString() ?? '');
  const [macrosPerServing, setMacrosPerServing] = useState(
    existingMeal?.meal_macros?.per_serving ?? true
  );
  const [macrosSource, setMacrosSource] = useState<MacroSource>(
    existingMeal?.meal_macros?.source ?? 'manual'
  );
  const [savingMacros, setSavingMacros] = useState(false);
  const [estimatingMacros, setEstimatingMacros] = useState(false);
  const [skippedIngredients, setSkippedIngredients] = useState<string[]>([]);

  // The parent remounts this component (via `key`) per date/meal, so an
  // unmount mid-request is possible if the user closes the sheet while an
  // estimate is in flight — guard the post-await setState calls so that
  // response doesn't land on a component that's already gone.
  const isMountedRef = useRef(true);
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    []
  );

  // Any hand-edit to a macro field means whatever's currently in the boxes
  // is no longer purely the USDA estimate — relabel it "manual" so Save
  // doesn't persist a stale "Estimated" tag over numbers the user tweaked.
  function editMacroField(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setMacrosSource('manual');
    };
  }

  async function handleSave() {
    if (!household || !member || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await upsertMeal({
        id: existingMeal?.id,
        household_id: household.id,
        meal_date: existingMeal?.meal_date ?? toISODate(date),
        title: title.trim(),
        notes: notes.trim() || null,
        recipe_url: recipeUrl.trim() || null,
        servings: Math.max(1, parseInt(servings, 10) || 4),
        cook_member_id: cookMemberId,
        created_by: member.id,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this meal.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existingMeal) return;
    setDeleting(true);
    try {
      await deleteMeal(existingMeal.id);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete this meal.');
      setDeleting(false);
    }
  }

  async function handleAttendanceChange(memberId: string, status: AttendanceStatus) {
    if (!existingMeal) return;
    const previous = attendance[memberId];
    setAttendanceMap((prev) => ({ ...prev, [memberId]: status })); // optimistic
    setSavingAttendanceFor(memberId);
    try {
      await setAttendance(existingMeal.id, memberId, status);
    } catch (e) {
      setAttendanceMap((prev) => ({ ...prev, [memberId]: previous })); // revert on failure
      setError(e instanceof Error ? e.message : 'Could not update attendance.');
    } finally {
      setSavingAttendanceFor(null);
    }
  }

  async function handleAddIngredient() {
    if (!existingMeal || !newIngredientName.trim()) return;
    setAddingIngredient(true);
    setError('');
    try {
      const row = await addIngredient(
        existingMeal.id,
        newIngredientName.trim(),
        parseFloatOrNull(newIngredientQty),
        newIngredientUnit.trim() || null
      );
      setIngredients((prev) => [...prev, row]);
      setNewIngredientName('');
      setNewIngredientQty('');
      setNewIngredientUnit('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that ingredient.');
    } finally {
      setAddingIngredient(false);
    }
  }

  async function handleRemoveIngredient(id: string) {
    const previous = ingredients;
    setIngredients((prev) => prev.filter((i) => i.id !== id)); // optimistic
    try {
      await deleteIngredient(id);
    } catch (e) {
      setIngredients(previous); // revert on failure
      setError(e instanceof Error ? e.message : 'Could not remove that ingredient.');
    }
  }

  async function handleToggleHaveAtHome(ingredient: MealIngredient) {
    const nextValue = !ingredient.have_at_home;
    setIngredients((prev) =>
      prev.map((i) => (i.id === ingredient.id ? { ...i, have_at_home: nextValue } : i))
    );
    try {
      await updateIngredient(ingredient.id, { have_at_home: nextValue });
    } catch (e) {
      setIngredients((prev) =>
        prev.map((i) => (i.id === ingredient.id ? { ...i, have_at_home: !nextValue } : i))
      );
      setError(e instanceof Error ? e.message : 'Could not update that ingredient.');
    }
  }

  async function handleSaveMacros() {
    if (!existingMeal) return;
    setSavingMacros(true);
    setError('');
    try {
      await upsertMacros({
        meal_id: existingMeal.id,
        calories: parseIntOrNull(calories),
        protein_g: parseFloatOrNull(protein),
        carbs_g: parseFloatOrNull(carbs),
        fat_g: parseFloatOrNull(fat),
        per_serving: macrosPerServing,
        source: macrosSource,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save macros.');
    } finally {
      setSavingMacros(false);
    }
  }

  async function handleEstimateMacros() {
    if (!existingMeal || ingredients.length === 0) return;
    setEstimatingMacros(true);
    setError('');
    setSkippedIngredients([]);
    try {
      const estimate = await estimateMacros(
        ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
        Math.max(1, parseInt(servings, 10) || existingMeal.servings || 4)
      );
      if (!isMountedRef.current) return;
      // The API always returns per-serving numbers, so flip the toggle to
      // match — otherwise these values would get divided by servings again
      // when displayed/saved as "whole recipe".
      setMacrosPerServing(true);
      setCalories(estimate.calories?.toString() ?? '');
      setProtein(estimate.protein_g?.toString() ?? '');
      setCarbs(estimate.carbs_g?.toString() ?? '');
      setFat(estimate.fat_g?.toString() ?? '');
      setMacrosSource('usda_estimate');
      setSkippedIngredients(estimate.skippedIngredients);
    } catch (e) {
      if (isMountedRef.current) {
        setError(e instanceof Error ? e.message : 'Could not estimate macros.');
      }
    } finally {
      if (isMountedRef.current) {
        setEstimatingMacros(false);
      }
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.headerAction}>Cancel</Text>
          </Pressable>
          <Text style={styles.headerTitle}>
            {formatDayName(date)}, {formatShortDate(date)}
          </Text>
          <Pressable onPress={handleSave} disabled={saving || !title.trim()} hitSlop={12}>
            {saving ? (
              <ActivityIndicator />
            ) : (
              <Text
                style={[
                  styles.headerAction,
                  styles.headerActionPrimary,
                  !title.trim() && styles.disabled,
                ]}
              >
                Save
              </Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.label}>What&apos;s for dinner?</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Tacos"
            placeholderTextColor="#9BA1A6"
            value={title}
            onChangeText={setTitle}
            autoFocus={!existingMeal}
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Optional — swap in ground turkey, kids skip the salsa, etc."
            placeholderTextColor="#9BA1A6"
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <Text style={styles.label}>Recipe link</Text>
          <TextInput
            style={styles.input}
            placeholder="Optional URL"
            placeholderTextColor="#9BA1A6"
            autoCapitalize="none"
            keyboardType="url"
            value={recipeUrl}
            onChangeText={setRecipeUrl}
          />

          <Text style={styles.label}>Servings</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={servings}
            onChangeText={setServings}
          />

          <Text style={styles.label}>Who&apos;s cooking?</Text>
          <View style={styles.chipRow}>
            <Pressable
              style={[styles.chip, cookMemberId === null && styles.chipSelected]}
              onPress={() => setCookMemberId(null)}
            >
              <Text style={[styles.chipText, cookMemberId === null && styles.chipTextSelected]}>
                Unassigned
              </Text>
            </Pressable>
            {members.map((m) => (
              <Pressable
                key={m.id}
                style={[styles.chip, cookMemberId === m.id && styles.chipSelected]}
                onPress={() => setCookMemberId(m.id)}
              >
                <Text style={[styles.chipText, cookMemberId === m.id && styles.chipTextSelected]}>
                  {m.display_name}
                </Text>
              </Pressable>
            ))}
          </View>

          {existingMeal ? (
            <>
              <Text style={styles.label}>Who&apos;s in?</Text>
              {members.map((m) => (
                <View key={m.id} style={styles.attendanceRow}>
                  <Text style={styles.attendanceName}>{m.display_name}</Text>
                  <View style={styles.segmentedControl}>
                    {ATTENDANCE_OPTIONS.map((opt) => {
                      const selected = (attendance[m.id] ?? 'in') === opt.status;
                      return (
                        <Pressable
                          key={opt.status}
                          style={[styles.segment, selected && styles.segmentSelected]}
                          disabled={savingAttendanceFor === m.id}
                          onPress={() => handleAttendanceChange(m.id, opt.status)}
                        >
                          <Text
                            style={[styles.segmentText, selected && styles.segmentTextSelected]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}

              <Text style={styles.label}>Ingredients</Text>
              {ingredients.map((ing) => (
                <View key={ing.id} style={styles.ingredientRow}>
                  <Pressable
                    style={[styles.checkbox, ing.have_at_home && styles.checkboxChecked]}
                    onPress={() => handleToggleHaveAtHome(ing)}
                    hitSlop={8}
                  >
                    {ing.have_at_home && <Text style={styles.checkboxMark}>✓</Text>}
                  </Pressable>
                  <Text
                    style={[styles.ingredientText, ing.have_at_home && styles.ingredientTextMuted]}
                  >
                    {ing.quantity ? `${trimTrailingZero(ing.quantity)} ` : ''}
                    {ing.unit ? `${ing.unit} ` : ''}
                    {ing.name}
                  </Text>
                  <Pressable onPress={() => handleRemoveIngredient(ing.id)} hitSlop={8}>
                    <Text style={styles.removeText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
              {ingredients.length > 0 && (
                <Text style={styles.hint}>
                  Checked = already have it, skip on the grocery list.
                </Text>
              )}

              <View style={styles.addIngredientRow}>
                <TextInput
                  style={[styles.input, styles.ingredientNameInput]}
                  placeholder="Ingredient"
                  placeholderTextColor="#9BA1A6"
                  value={newIngredientName}
                  onChangeText={setNewIngredientName}
                  onSubmitEditing={handleAddIngredient}
                />
                <TextInput
                  style={[styles.input, styles.ingredientSmallInput]}
                  placeholder="Qty"
                  placeholderTextColor="#9BA1A6"
                  keyboardType="decimal-pad"
                  value={newIngredientQty}
                  onChangeText={setNewIngredientQty}
                />
                <TextInput
                  style={[styles.input, styles.ingredientSmallInput]}
                  placeholder="Unit"
                  placeholderTextColor="#9BA1A6"
                  value={newIngredientUnit}
                  onChangeText={setNewIngredientUnit}
                />
              </View>
              <Pressable
                style={[
                  styles.secondaryButton,
                  (addingIngredient || !newIngredientName.trim()) && styles.disabled,
                ]}
                disabled={addingIngredient || !newIngredientName.trim()}
                onPress={handleAddIngredient}
              >
                {addingIngredient ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={styles.secondaryButtonText}>+ Add ingredient</Text>
                )}
              </Pressable>

              <View style={styles.macrosHeaderRow}>
                <Text style={[styles.label, styles.macrosHeaderLabel]}>Macros</Text>
                {macrosSource === 'usda_estimate' && (
                  <View style={styles.estimatedBadge}>
                    <Text style={styles.estimatedBadgeText}>Estimated</Text>
                  </View>
                )}
              </View>
              {ingredients.length > 0 && (
                <Pressable
                  style={[styles.secondaryButton, estimatingMacros && styles.disabled]}
                  disabled={estimatingMacros}
                  onPress={handleEstimateMacros}
                >
                  {estimatingMacros ? (
                    <ActivityIndicator />
                  ) : (
                    <Text style={styles.secondaryButtonText}>Estimate macros from ingredients</Text>
                  )}
                </Pressable>
              )}
              {skippedIngredients.length > 0 && (
                <Text style={styles.hint}>
                  Couldn&apos;t estimate: {skippedIngredients.join(', ')}
                </Text>
              )}
              <View style={styles.segmentedControl}>
                <Pressable
                  style={[styles.segment, macrosPerServing && styles.segmentSelected]}
                  onPress={() => setMacrosPerServing(true)}
                >
                  <Text
                    style={[styles.segmentText, macrosPerServing && styles.segmentTextSelected]}
                  >
                    Per serving
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.segment, !macrosPerServing && styles.segmentSelected]}
                  onPress={() => setMacrosPerServing(false)}
                >
                  <Text
                    style={[styles.segmentText, !macrosPerServing && styles.segmentTextSelected]}
                  >
                    Whole recipe
                  </Text>
                </Pressable>
              </View>
              <View style={styles.macrosGrid}>
                <View style={styles.macroField}>
                  <Text style={styles.macroLabel}>Calories</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={calories}
                    onChangeText={editMacroField(setCalories)}
                  />
                </View>
                <View style={styles.macroField}>
                  <Text style={styles.macroLabel}>Protein (g)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={protein}
                    onChangeText={editMacroField(setProtein)}
                  />
                </View>
                <View style={styles.macroField}>
                  <Text style={styles.macroLabel}>Carbs (g)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={carbs}
                    onChangeText={editMacroField(setCarbs)}
                  />
                </View>
                <View style={styles.macroField}>
                  <Text style={styles.macroLabel}>Fat (g)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="decimal-pad"
                    value={fat}
                    onChangeText={editMacroField(setFat)}
                  />
                </View>
              </View>
              <Pressable
                style={[styles.secondaryButton, savingMacros && styles.disabled]}
                disabled={savingMacros}
                onPress={handleSaveMacros}
              >
                {savingMacros ? (
                  <ActivityIndicator />
                ) : (
                  <Text style={styles.secondaryButtonText}>Save macros</Text>
                )}
              </Pressable>
            </>
          ) : (
            <Text style={styles.hint}>
              Save the meal first, then reopen it to set who&apos;s in, add ingredients, and log
              macros.
            </Text>
          )}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {existingMeal ? (
            <Pressable
              style={[styles.deleteButton, deleting && styles.disabled]}
              disabled={deleting}
              onPress={handleDelete}
            >
              {deleting ? (
                <ActivityIndicator color="#DC2626" />
              ) : (
                <Text style={styles.deleteButtonText}>Remove this dinner</Text>
              )}
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Negative calories/grams/quantities aren't meaningful — reject rather than
// silently store and later display something like "-500 cal".
function parseIntOrNull(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = parseInt(trimmed, 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function parseFloatOrNull(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = parseFloat(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#D1D5DB',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerAction: {
    fontSize: 16,
    color: '#4F46E5',
  },
  headerActionPrimary: {
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.4,
  },
  form: {
    padding: 16,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    opacity: 0.6,
    marginTop: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipSelected: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  chipTextSelected: {
    color: '#fff',
  },
  attendanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  attendanceName: {
    fontSize: 15,
  },
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignSelf: 'flex-start',
  },
  segment: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  segmentSelected: {
    backgroundColor: '#4F46E5',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '500',
  },
  segmentTextSelected: {
    color: '#fff',
  },
  hint: {
    fontSize: 13,
    opacity: 0.5,
    marginTop: 8,
    fontStyle: 'italic',
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  ingredientText: {
    flex: 1,
    fontSize: 15,
  },
  ingredientTextMuted: {
    opacity: 0.4,
    textDecorationLine: 'line-through',
  },
  removeText: {
    fontSize: 13,
    color: '#DC2626',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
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
    fontSize: 13,
    fontWeight: '700',
  },
  addIngredientRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  ingredientNameInput: {
    flex: 1,
  },
  ingredientSmallInput: {
    width: 64,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#4F46E5',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#4F46E5',
    fontSize: 14,
    fontWeight: '600',
  },
  macrosHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  macrosHeaderLabel: {
    marginTop: 0,
  },
  estimatedBadge: {
    backgroundColor: '#E0E7FF',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  estimatedBadgeText: {
    color: '#4F46E5',
    fontSize: 11,
    fontWeight: '600',
  },
  macrosGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  macroField: {
    width: '47%',
  },
  macroLabel: {
    fontSize: 12,
    opacity: 0.5,
    marginBottom: 4,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
    marginTop: 12,
  },
  deleteButton: {
    marginTop: 28,
    alignItems: 'center',
    paddingVertical: 12,
  },
  deleteButtonText: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '500',
  },
});
