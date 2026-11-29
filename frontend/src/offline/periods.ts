import type { MealType } from '../api/reali';
import { addDays, dateLabel, weekDays } from '../services/dates';

export type OfflineEntry = { key: string; written: number };
type DateRange = { start: string; end: string };
type DailyPeriod = DateRange & ({ kind: 'dashboard' } | { kind: 'menu' } | { kind: 'menuMetrics' } | { kind: 'chatMetrics' });
type HistoryPeriod = { kind: 'history'; start: string; end: string; mealType: MealType };
type ReportPeriod = { kind: 'report' | 'mealMetrics'; month: string };
export type SavedPeriod = OfflineEntry & (DailyPeriod | HistoryPeriod | ReportPeriod);

const date = /^\d{4}-\d{2}-\d{2}$/;
const month = /^\d{4}-(0[1-9]|1[0-2])$/;
const isDate = (value: string) => date.test(value) && Number.isFinite(Date.parse(value));

export function savedPeriods(entries: OfflineEntry[]): SavedPeriod[] {
  const periods: SavedPeriod[] = [];
  const historyWeeks = new Set<string>();
  for (const entry of entries) {
    const [section, start, end, mealType, ...extra] = entry.key.split('/');
    if ((section === 'report' || section === 'meal-metrics') && !end && month.test(start)) {
      periods.push({ ...entry, kind: section === 'report' ? 'report' : 'mealMetrics', month: start });
    } else if ((section === 'dashboard' || section === 'meal-services') && !end && isDate(start)) {
      periods.push({ ...entry, kind: section === 'dashboard' ? 'dashboard' : 'menu',
        start, end: section === 'meal-services' ? addDays(start, 6) : start });
    } else if ((section === 'menu' || section === 'chat-metrics') && isDate(start) && isDate(end) && !mealType) {
      periods.push({ ...entry, kind: section === 'menu' ? 'menuMetrics' : 'chatMetrics', start, end });
    } else if (section === 'history' && isDate(start) && isDate(end) && !extra.length
      && (mealType === 'BREAKFAST' || mealType === 'LUNCH' || mealType === 'SNACK' || mealType === 'DINNER')) {
      const week = `${weekDays(start)[0]}/${mealType}`;
      if (!historyWeeks.has(week)) {
        historyWeeks.add(week);
        periods.push({ ...entry, kind: 'history', start, end, mealType });
      }
    }
  }
  return periods;
}

// The inventory is in download order (newest first). Keep an explicit selection if available.
export function selectSavedPeriod<T>(periods: readonly T[], match: (period: T) => boolean) {
  return periods.find(match) ?? periods[0];
}

export function adjacentSavedPeriods<T extends { start: string }>(periods: readonly T[], current: T | undefined) {
  const ordered = [...periods].sort((a, b) => a.start.localeCompare(b.start));
  const index = current ? ordered.indexOf(current) : -1;
  return {
    previous: index > 0 ? ordered[index - 1] : undefined,
    next: index >= 0 ? ordered[index + 1] : undefined,
  };
}

export function monthLabel(month: string) {
  return new Date(month + '-01T12:00:00Z').toLocaleDateString('pt-BR', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export function savedPeriodLabel(period: SavedPeriod) {
  if ('month' in period) return monthLabel(period.month);
  return period.start === period.end ? dateLabel(period.start) : `${dateLabel(period.start)} a ${dateLabel(period.end)}`;
}
