import { mealTypes, weeklyMealsKey } from '../api/reali';
import { addDays, localDate, monthRange, weekDays } from '../services/dates';
import { api, type Workspace } from '../session/provider';
import { offlineStore } from './storage';

export async function prepareOfflineData(workspace: Workspace, signal: AbortSignal) {
  const { school, scope, storagePrefix, member } = workspace;
  if (!storagePrefix || !school) return false;
  const capabilities = member.capabilities ?? [];
  const today = localDate();
  const month = today.slice(0,7);
  const week = weekDays(today);
  const start = week[0];
  const dayQuery = { school: school.id, date: today };
  const monthQuery = { ...monthRange(month), school: school.id, end_date: today };
  const meals = (query: typeof monthQuery) => api.all(() => api.mealMetrics(scope, query, signal), { scope, signal });
  const save = (key: string, value: unknown) => signal.aborted || scope.signal?.aborted
    ? Promise.resolve() : offlineStore.write(storagePrefix+key, value, storagePrefix);
  const jobs: Promise<unknown>[] = [];

  if (capabilities.includes('indicators')) jobs.push(api.dashboard(scope, dayQuery, signal).then(data => save('dashboard/'+today,data)));
  if (capabilities.includes('indicators') && (capabilities.includes('realinova_full') || capabilities.includes('realinova_limited'))) {
    const start_date = addDays(today, -29);
    jobs.push(api.dailyMetrics(scope, { school: school.id, start_date, end_date: today }, signal)
      .then(data => save(`chat-metrics/${start_date}/${today}`, data)));
  }
  if (capabilities.includes('meal_history')) {
    jobs.push(meals({ school: school.id, start_date: start, end_date: today }).then(data => Promise.all([
      save(`menu/${start}/${today}`,data),
      ...Object.keys(mealTypes).map(type => save(`history/${start}/${today}/${type}`,data.filter(meal => meal.meal_type === type))),
    ])));
  }
  if (capabilities.includes('manage_meals') || capabilities.includes('prepare')) {
    const query = { school: school.id, start_date: start, end_date: week[6] };
    jobs.push(api.mealServices(scope, query, signal).then(data => save(weeklyMealsKey(start), data)));
  }
  if (capabilities.includes('analytics_reports')) {
    jobs.push(api.summary(scope,monthQuery,signal).then(data => save('report/'+month,data)));
    if (capabilities.includes('meal_history')) jobs.push(meals(monthQuery).then(data => save('meal-metrics/'+month,data)));
  }
  const results = await Promise.allSettled(jobs);
  return results.length > 0 && results.every(result => result.status === 'fulfilled');
}
