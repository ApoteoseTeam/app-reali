import type { MealAction, MealService, MealStatus } from '../api/reali';

export const mealActions = {
  start: { from: 'PLANNED', to: 'PREPARING', label: 'Iniciar preparo' },
  'start-serving': { from: 'PREPARING', to: 'SERVING', label: 'Iniciar distribuição' },
  finish: { from: 'SERVING', to: 'FINISHED', label: 'Finalizar refeição' },
} as const;

const statuses: MealStatus[] = ['PLANNED', 'PREPARING', 'SERVING', 'FINISHED'];
const steps = Object.keys(mealActions) as MealAction[];

export type QueuedMealAction = {
  mealId: string;
  mealType: MealService['meal_type'];
  date: string;
  scheduledTime: string;
  action: MealAction;
  occurredAt: string;
  confirmed?: MealStatus;
  error?: string;
};

export const mealQueueKey = (base: string, user: number, organization: string, school: string) =>
  `meal-queue:${JSON.stringify([base, user, organization, school])}:`;

export const actionKey = (entry: QueuedMealAction) => `${entry.mealId}/${entry.action}`;

export function mealOperationState(status: MealStatus, entries: QueuedMealAction[]) {
  const pending = entries.filter(entry => !entry.confirmed);
  const conflict = pending.find(entry => entry.error);
  if (status === 'CANCELLED') return { status, pending: pending.length, conflict, action: undefined };

  for (const entry of entries) {
    if (entry.confirmed === 'CANCELLED') status = 'CANCELLED';
    else if (status !== 'CANCELLED' && entry.confirmed && statuses.indexOf(entry.confirmed) > statuses.indexOf(status)) {
      status = entry.confirmed;
    }
  }
  if (!conflict) {
    for (const step of steps) {
      if (status === mealActions[step].from && pending.some(entry => entry.action === step)) status = mealActions[step].to;
    }
  }
  return { status, pending: pending.length, conflict, action: conflict ? undefined : steps.find(step => mealActions[step].from === status) };
}

export async function flushMealQueue(
  entries: QueuedMealAction[],
  send: (entry: QueuedMealAction) => Promise<MealStatus>,
  save: (entry: QueuedMealAction) => Promise<void>,
  failure: (cause: unknown) => string | undefined,
  active: () => boolean,
) {
  const pending = entries.filter(entry => !entry.confirmed).sort((a, b) =>
    a.mealId.localeCompare(b.mealId) || steps.indexOf(a.action) - steps.indexOf(b.action));
  const blocked = new Set(pending.filter(entry => entry.error).map(entry => entry.mealId));
  for (const entry of pending) {
    if (!active()) return;
    if (blocked.has(entry.mealId)) continue;
    let confirmed: MealStatus;
    try {
      confirmed = await send(entry);
    } catch (cause) {
      if (!active()) return;
      const error = failure(cause);
      if (!error) return; // A conexão ou a sessão pode voltar. O registro permanece pendente.
      await save({ ...entry, error });
      blocked.add(entry.mealId);
      continue;
    }
    if (!active()) return;
    await save({ ...entry, confirmed });
  }
}
