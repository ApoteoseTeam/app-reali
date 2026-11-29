const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');
const { isOfflineLeaseValid, isTemporarilyUnavailable, offlineDataKey } = require('../src/offline/policy.ts');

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

test('o cofre restaura o vínculo local sem rede, preserva na rotação e troca no novo login', async () => {
  const source = ts.transpileModule(readFileSync(require.resolve('../src/session/tokens.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const target = { exports: {} };
  let sequence = 0;
  const dependencies = {
    'expo-crypto': { randomUUID: () => `test-${++sequence}` },
    '../api/client': { ApiError: Error },
  };
  new Function('require','module','exports',source)(name => dependencies[name], target, target.exports);
  const { SessionTokens } = target.exports;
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
