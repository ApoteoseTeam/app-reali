import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '../api/client';
import type { MealService } from '../api/reali';
import { actionKey, flushMealQueue, mealOperationState, mealQueueKey, type QueuedMealAction } from '../offline/mealQueue';
import { isOfflineLeaseValid, isTemporarilyUnavailable } from '../offline/policy';
import { offlineStore } from '../offline/storage';
import { localDate } from '../services/dates';
import { api, getApiBase, useSession } from '../session/provider';

export function useMealOperations() {
  const { workspace, me, offline, selecting, verifiedAt, can, revalidate } = useSession();
  const school = workspace?.school?.id;
  const scope = workspace?.scope;
  const available = Boolean(school && scope && can('prepare'));
  const supportsOffline = can('prepare_offline');
  const prefix = available && offlineStore.available && me
    ? mealQueueKey(getApiBase(), me.user.id, scope!.organization, school!) : undefined;
  const [loaded, setLoaded] = useState<string>();
  const [loadingAttempt, setLoadingAttempt] = useState(0);
  const [entries, setEntries] = useState<QueuedMealAction[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const working = useRef(false);
  const records = useRef<QueuedMealAction[]>([]);
  const ready = !prefix || loaded === prefix;

  useEffect(() => {
    if (!prefix) return;
    let active = true;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    void offlineStore.records<QueuedMealAction>(prefix).then(async stored => {
      const expired = stored.filter(entry => entry.confirmed && Date.parse(entry.occurredAt) < cutoff);
      await Promise.all(expired.map(entry => offlineStore.remove(prefix + actionKey(entry))));
      if (!active || scope?.signal?.aborted) return;
      const current = stored.filter(entry => !expired.includes(entry));
      records.current = current;
      setEntries(current);
      setError('');
      setLoaded(prefix);
    }).catch(() => {
      if (active) setError('Não foi possível abrir os registros da cozinha no aparelho.');
    });
    return () => { active = false; };
  }, [prefix, scope?.signal, loadingAttempt]);

  const save = useCallback(async (entry: QueuedMealAction) => {
    const key = actionKey(entry);
    if (prefix) await offlineStore.write(prefix + key, entry);
    records.current = [...records.current.filter(item => actionKey(item) !== key), entry];
    setEntries(records.current);
  }, [prefix]);

  const run = useCallback(async (work: () => Promise<void>) => {
    if (working.current || scope?.signal?.aborted) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      if (!scope?.signal?.aborted) setError(cause instanceof ApiError ? cause.message : 'Não foi possível salvar o registro da cozinha.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, [scope?.signal]);

  const sync = useCallback(async () => {
    if (!prefix || !scope || !school || !ready || !available || !supportsOffline || offline || selecting) return;
    if (!records.current.some(entry => !entry.confirmed && !entry.error)) return;
    await run(async () => {
      await flushMealQueue(records.current, async entry => {
        const result = await api.recordMealAction(scope, entry.mealId, entry.action, school, entry.occurredAt);
        return result.status;
      }, async entry => {
        await save(entry);
        setRevision(value => value + 1);
      }, cause => {
        if (!(cause instanceof ApiError)) return undefined;
        if (isTemporarilyUnavailable(cause)) {
          void revalidate();
          return undefined;
        }
        if (cause.status >= 500 || cause.status === 429 || cause.status === 401 || cause.code === 'CANCELLED') return undefined;
        return cause.message;
      }, () => !scope.signal?.aborted);
    });
  }, [prefix, scope, school, ready, available, supportsOffline, offline, selecting, run, save, revalidate]);

  const hasPending = ready && entries.some(entry => !entry.confirmed && !entry.error);
  useEffect(() => {
    if (!hasPending || offline || !prefix || !supportsOffline) return;
    void Promise.resolve().then(sync);
    const timer = setInterval(() => void sync(), 30000);
    return () => clearInterval(timer);
  }, [hasPending, offline, prefix, supportsOffline, sync]);

  async function record(meal: MealService) {
    if (!available || !ready || selecting || !scope || !school || meal.school !== school || meal.date > localDate()) return;
    if (offline && (!prefix || !supportsOffline || !isOfflineLeaseValid(verifiedAt))) return;
    const { action, pending } = mealOperationState(meal.status, records.current.filter(entry => entry.mealId === meal.id));
    if (!action || (pending && !supportsOffline)) return;
    await run(async () => {
      const entry = { mealId: meal.id, mealType: meal.meal_type, date: meal.date,
        scheduledTime: meal.scheduled_time, action, occurredAt: new Date().toISOString() };
      if (prefix && supportsOffline) await save(entry);
      else {
        try {
          const result = await api.recordMealAction(scope, meal.id, action, school);
          await save({ ...entry, confirmed: result.status });
        } finally {
          setRevision(value => value + 1);
        }
      }
    });
    if (prefix) void sync();
  }

  async function retry(entry: QueuedMealAction) {
    if (!prefix || offline || !ready || !supportsOffline) return;
    await run(() => save({ ...entry, error: undefined }));
    void sync();
  }

  async function discard(mealId: string) {
    if (!prefix || !ready) return;
    await run(async () => {
      for (const entry of records.current.filter(item => item.mealId === mealId && !item.confirmed)) {
        const key = actionKey(entry);
        await offlineStore.remove(prefix + key);
        records.current = records.current.filter(item => actionKey(item) !== key);
        setEntries(records.current);
      }
      setRevision(value => value + 1);
    });
  }

  return {
    available, supportsOffline, ready, busy, error, revision, entries: available && ready ? entries : [],
    record, retry, discard,
    reload: () => setLoadingAttempt(value => value + 1),
  };
}
