/**
 * Small date helpers for the weekly planner. Deliberately not pulling in a
 * date library (date-fns, dayjs) for a handful of pure functions — these
 * only ever deal in local calendar dates (no timezone conversion needed,
 * since a household's week is always "their" week).
 */

export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function startOfWeek(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - result.getDay()); // back up to Sunday
  return result;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** The 7 dates (Sun–Sat) of the week `weekOffset` weeks from today. */
export function getWeekDates(weekOffset: number): Date[] {
  const start = addDays(startOfWeek(new Date()), weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function isToday(date: Date): boolean {
  return toISODate(date) === toISODate(new Date());
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatDayName(date: Date): string {
  return DAY_NAMES[date.getDay()];
}

export function formatShortDate(date: Date): string {
  return `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
}

export function formatWeekRange(weekDates: Date[]): string {
  const first = weekDates[0];
  const last = weekDates[weekDates.length - 1];
  if (first.getMonth() === last.getMonth()) {
    return `${MONTH_NAMES[first.getMonth()]} ${first.getDate()}–${last.getDate()}`;
  }
  return `${formatShortDate(first)} – ${formatShortDate(last)}`;
}
