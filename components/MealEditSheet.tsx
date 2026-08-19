import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';

import { Text, View } from '@/components/Themed';
import { setAttendance } from '@/lib/attendance';
import { formatDayName, formatShortDate, toISODate } from '@/lib/date';
import { deleteMeal, upsertMeal } from '@/lib/meals';
import { useAppStore } from '@/lib/store';
import type { AttendanceStatus, HouseholdMember, MealWithAttendance } from '@/types/database';

interface Props {
  visible: boolean;
  date: Date;
  existingMeal: MealWithAttendance | null;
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
  // Attendance edits save immediately per-toggle (see handleAttendanceChange)
  // rather than waiting for the main Save button — it's a single field per
  // person, not a form draft, so there's nothing to "cancel" back out of.
  // This local map just mirrors the DB optimistically so taps feel instant.
  const [attendance, setAttendanceMap] = useState<Record<string, AttendanceStatus>>(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const row of existingMeal?.meal_attendance ?? []) {
      map[row.member_id] = row.status;
    }
    return map;
  });
  const [savingAttendanceFor, setSavingAttendanceFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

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

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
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
            </>
          ) : (
            <Text style={styles.hint}>
              Save the meal first, then reopen it to set who&apos;s actually going to be there —
              everyone defaults to &quot;in&quot;.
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
