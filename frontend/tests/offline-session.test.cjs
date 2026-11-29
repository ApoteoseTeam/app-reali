const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');
const { isOfflineLeaseValid, isTemporarilyUnavailable, offlineDataKey } = require('../src/offline/policy.ts');

function loadModule(path, dependencies) {
  const source = ts.transpileModule(readFileSync(require.resolve(path), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const target = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => dependencies[name], target, target.exports);
  return target.exports;
}

test('a autorização offline expira e a cópia local separa sessões, escolas e permissões', () => {
  const hour = 60 * 60 * 1000;
  const now = 72 * hour;
  assert.equal(isOfflineLeaseValid(now - 24 * hour, now), true);
  assert.equal(isOfflineLeaseValid(now - 48 * hour + 1, now), true);
  assert.equal(isOfflineLeaseValid(now - 48 * hour, now), false);
  assert.equal(isOfflineLeaseValid(now + 1, now), false);
  const key = offlineDataKey('a', 'org', 'escola', 'GESTOR', ['a', 'b']);
  assert.equal(key, offlineDataKey('a', 'org', 'escola', 'GESTOR', ['b', 'a']));
  assert.notEqual(key, offlineDataKey('b', 'org', 'escola', 'GESTOR', ['a', 'b']));
  assert.notEqual(key, offlineDataKey('a', 'org', 'outra', 'GESTOR', ['a', 'b']));
  assert.notEqual(key, offlineDataKey('a', 'org', 'escola', 'GESTOR', ['a']));
});

test('falhas de conexão permitem fallback sem mascarar revogação ou acesso negado', () => {
  assert.equal(isTemporarilyUnavailable({status:0,code:'OFFLINE'}), true);
  assert.equal(isTemporarilyUnavailable({status:503,code:'HTTP_ERROR'}), true);
  for (const status of [401, 403, 404]) assert.equal(isTemporarilyUnavailable({status,code:'HTTP_ERROR'}), false);
});

test('os períodos baixados continuam disponíveis na virada de dia, semana e mês', () => {
  const { savedPeriods, selectSavedPeriod, adjacentSavedPeriods, savedPeriodLabel } = loadModule('../src/offline/periods.ts', {
    '../services/dates': require('../src/services/dates.ts'),
  });
  const periods = savedPeriods([
    { key: 'meal-services/2026-11-23', written: 90 },
    { key: 'menu/2026-11-23/2026-11-28', written: 89 },
    { key: 'dashboard/2026-11-28', written: 88 },
    { key: 'history/2026-11-24/2026-11-28/LUNCH', written: 87 },
    { key: 'history/2026-11-23/2026-11-27/LUNCH', written: 86 },
    { key: 'history/2026-11-23/2026-11-28/DINNER', written: 85 },
    { key: 'report/2026-11', written: 84 },
    { key: 'meal-metrics/2026-11', written: 83 },
    { key: 'meal-services/2026-11-09', written: 82 },
    { key: 'meal-services/2026-99-99', written: 81 },
  ]);

  const dashboard = selectSavedPeriod(periods.filter(item => item.kind === 'dashboard'), item => item.start === '2026-12-01');
  assert.equal(dashboard.key, 'dashboard/2026-11-28');
  assert.equal(dashboard.written, 88);
  const menus = periods.filter(item => item.kind === 'menu');
  const menu = selectSavedPeriod(menus, item => item.start === '2026-11-30');
  assert.equal(savedPeriodLabel(menu), '23/11/2026 a 29/11/2026');
  const older = adjacentSavedPeriods(menus, menu).previous;
  assert.equal(older.start, '2026-11-09');
  assert.equal(selectSavedPeriod(menus, item => item.start === older.start), older);
  assert.deepEqual(periods.filter(item => item.kind === 'history').map(item => item.key), [
    'history/2026-11-24/2026-11-28/LUNCH', 'history/2026-11-23/2026-11-28/DINNER',
  ]);
  for (const kind of ['report', 'mealMetrics']) {
    const report = selectSavedPeriod(periods.filter(item => item.kind === kind), item => item.month === '2026-12');
    assert.equal(report.month, '2026-11');
    assert.match(savedPeriodLabel(report), /novembro.*2026/);
  }
  assert.equal(selectSavedPeriod([], () => true), undefined);
});

test('o inventário lê a data gravada e fica restrito à sessão, escola e permissões atuais', async t => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const { offlineStore } = loadModule('../src/offline/storage.native.ts', {
    'expo-crypto': {},
    'expo-secure-store': { getItemAsync: async () => 'f'.repeat(64) },
    'expo-sqlite': { openDatabaseAsync: async () => ({
      getFirstAsync: async query => query === 'PRAGMA cipher_version' ? { version: 'test' } : db.prepare(query).get(),
      execAsync: async query => db.exec(query),
      getAllAsync: async (query, ...params) => db.prepare(query).all(...params),
      runAsync: async (query, ...params) => db.prepare(query).run(...params),
    }) },
  });
  const active = offlineDataKey('session', 'org', '100%_A', 'COOK', ['prepare']);
  await offlineStore.entries(active);
  const insert = db.prepare('INSERT INTO offline (key, payload, written) VALUES (?, ?, ?)');
  insert.run(active + 'dashboard/2026-11-29', '{}', 5);
  insert.run(active + 'meal-services/2026-11-23', '[]', 10);
  insert.run(offlineDataKey('session', 'org', '100XXA', 'COOK', ['prepare']) + 'report/2026-11', '{}', 100);
  insert.run(offlineDataKey('session', 'org', '100%_A', 'COOK', ['indicators']) + 'report/2026-11', '{}', 101);
  insert.run(offlineDataKey('other', 'org', '100%_A', 'COOK', ['prepare']) + 'report/2026-11', '{}', 102);
  const entries = await offlineStore.entries(active);
  assert.deepEqual(entries.map(row => [row.key, row.written]), [
    ['meal-services/2026-11-23', 10], ['dashboard/2026-11-29', 5],
  ]);

  insert.run(active + 'history/2026-11-23/2026-11-29/LUNCH', '[]', 12);
  insert.run(active + 'history/2026-11-23/2026-11-29/DINNER', '[]', 13);
  for (let year = 1900; year < 2025; year++) {
    insert.run(active + `report/${year}-01`, '{}', year);
  }
  await offlineStore.write(active + 'report/2026-11', {}, active);
  const afterPruning = new Set((await offlineStore.entries(active)).map(row => row.key));
  assert.ok(afterPruning.size <= 120);
  for (const key of [
    'dashboard/2026-11-29', 'meal-services/2026-11-23',
    'history/2026-11-23/2026-11-29/LUNCH', 'history/2026-11-23/2026-11-29/DINNER',
  ]) assert.ok(afterPruning.has(key), key);

  const kitchen = loadModule('../src/offline/mealQueue.ts', {});
  const queue = kitchen.mealQueueKey('https://reali.example/api/v1', 1, 'org', '100%_A');
  const other = kitchen.mealQueueKey('https://reali.example/api/v1', 2, 'org', '100%_A');
  await offlineStore.write(queue + 'meal/start', { action: 'start' });
  await offlineStore.write(queue + 'meal/finish', { action: 'finish', confirmed: 'FINISHED' });
  await offlineStore.write(other + 'meal/start', { action: 'finish' });
  await offlineStore.clear();
  assert.deepEqual(await offlineStore.entries(active), []);
  assert.deepEqual(await offlineStore.records(queue), [{ action: 'start' }]);
  assert.deepEqual(await offlineStore.records(other), [{ action: 'finish' }]);
});

test('a cozinha registra as etapas sem rede e sincroniza em ordem sem reenviar confirmações', async () => {
  const { mealOperationState, flushMealQueue, mealActions } = loadModule('../src/offline/mealQueue.ts', {});
  const step = (mealId, action) => ({ mealId, action, occurredAt: '2026-11-29T12:00:00Z' });
  const queue = [step('meal', 'finish'), step('meal', 'start'), step('meal', 'start-serving')];
  assert.equal(mealOperationState('PLANNED', queue.slice(1, 2)).action, 'start-serving');
  assert.deepEqual(mealOperationState('PLANNED', queue), {
    status: 'FINISHED', pending: 3, conflict: undefined, action: undefined,
  });
  let online = false;
  const calls = [];
  const send = async event => {
    calls.push(event.action);
    if (!online) throw new Error('offline');
    return mealActions[event.action].to;
  };
  const save = async event => { queue[queue.findIndex(item => item.action === event.action)] = event; };
  await flushMealQueue(queue, send, save, () => undefined, () => true);
  assert.equal(queue.filter(item => item.confirmed).length, 0);
  online = true;
  await flushMealQueue(queue, send, save, () => undefined, () => true);
  await flushMealQueue(queue, send, save, () => undefined, () => true);
  assert.deepEqual(calls, ['start', 'start', 'start-serving', 'finish']);
  assert.equal(mealOperationState('PLANNED', queue).status, 'FINISHED');
  assert.equal(mealOperationState('PLANNED', queue).pending, 0);
  assert.equal(mealOperationState('CANCELLED', queue).status, 'CANCELLED');
});

test('um conflito para somente as próximas etapas da mesma refeição', async () => {
  const { flushMealQueue, mealOperationState } = loadModule('../src/offline/mealQueue.ts', {});
  const queue = [
    { mealId: 'first', action: 'start' },
    { mealId: 'first', action: 'start-serving' },
    { mealId: 'second', action: 'start' },
  ];
  const calls = [];
  await flushMealQueue(queue, async entry => {
    calls.push([entry.mealId, entry.action]);
    if (entry.mealId === 'first') throw new Error('O serviço foi cancelado.');
    return 'PREPARING';
  }, async entry => {
    queue[queue.findIndex(item => item.mealId === entry.mealId && item.action === entry.action)] = entry;
  }, error => error.message, () => true);
  assert.deepEqual(calls, [['first', 'start'], ['second', 'start']]);
  const current = mealOperationState('PLANNED', queue.filter(entry => entry.mealId === 'first'));
  assert.equal(current.action, undefined);
  assert.equal(current.pending, 2);
  assert.equal(current.conflict.error, 'O serviço foi cancelado.');
});

test('o cofre restaura o vínculo local sem rede, preserva na rotação e troca no novo login', async () => {
  let sequence = 0;
  const { SessionTokens } = loadModule('../src/session/tokens.ts', {
    'expo-crypto': { randomUUID: () => `test-${++sequence}` },
    '../api/client': { ApiError: Error },
  });
  let stored = 'refresh-legado';
  const vault = { read: async () => stored, write: async value => { stored = value; } };
  let refreshCalls = 0;
  const http = { request: async () => ({access:'access',refresh:`refresh-${++refreshCalls}`}) };
  const original = new SessionTokens(vault);
  original.attach(http);
  assert.equal(await original.restore(false), true);
  assert.equal(original.offlineSession(), null);
  assert.equal(refreshCalls, 0);
  await original.refresh(original.credentials());
  const binding = original.offlineSession();
  assert.ok(binding);

  const restarted = new SessionTokens(vault);
  restarted.attach(http);
  assert.equal(await restarted.restore(false), true);
  assert.equal(restarted.offlineSession(), binding);
  assert.equal(refreshCalls, 1);
  await restarted.refresh(restarted.credentials());
  assert.equal(restarted.offlineSession(), binding);
  await restarted.accept({ access:'a',refresh:'r' }, restarted.credentials().generation, true);
  assert.notEqual(restarted.offlineSession(), binding);
  await restarted.reset().persisted;
  assert.equal(stored, null);
});
