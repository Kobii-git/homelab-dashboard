export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
export type TimesheetDays = [string, string, string, string, string];
export const emptyTimesheetDays = (): TimesheetDays => ["", "", "", "", ""];

// Calendar dates are stored without a timezone. UTC arithmetic avoids DST shifts.
export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function localWeekStart(now: Date): string {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return shiftDate(date, -((now.getDay() + 6) % 7));
}

export type TimesheetDraft = { weekStart: string; base: TimesheetDays; days: TimesheetDays };

// Merge untouched days, but require a deliberate choice for edits to the same day.
export function mergeTimesheetDays(draft: TimesheetDraft, saved: TimesheetDays) {
  const conflicts: number[] = [];
  const days = draft.days.map((text, index) => {
    if (text === draft.base[index]) return saved[index];
    if (saved[index] !== draft.base[index] && saved[index] !== text) conflicts.push(index);
    return text;
  }) as TimesheetDays;
  return { days, conflicts };
}
