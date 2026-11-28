const assert = require('node:assert/strict');
const { test } = require('node:test');
const { canFallback, chooseProvider } = require('../src/ai/policy.ts');

test('os modos explícitos usam somente o provedor escolhido', () => {
    for (const connection of ['connected', 'disconnected', 'unknown']) {
        for (const ready of [false, true]) {
            for (const localThread of [false, true]) {
                assert.equal(chooseProvider('offline', connection, ready, localThread), 'local');
                assert.equal(chooseProvider('online', connection, ready, localThread), 'online');
            }
        }
    }
});

test('uma conversa automática que passou ao Llama permanece local quando a rede volta', () => {
    assert.equal(chooseProvider('automatic', 'connected', true, false), 'online');
    assert.equal(chooseProvider('automatic', 'disconnected', true, false), 'local');
    assert.equal(chooseProvider('automatic', 'disconnected', false, false), 'online');
    assert.equal(chooseProvider('automatic', 'connected', true, true), 'local');
});

test('fallback automático exige um modelo instalado e uma falha transitória ou do provedor', () => {
    const intermittent = [
        { status: 0, code: 'OFFLINE' },
        { status: 0, code: 'TIMEOUT' },
        { status: 503, code: 'AI_PROVIDER_UNAVAILABLE' },
        { status: 502, code: 'AI_PROVIDER_INVALID_RESPONSE' },
        { status: 502, code: 'HTTP_ERROR' },
    ];
    for (const failure of intermittent) {
        assert.equal(canFallback('automatic', true, failure), true, failure.code);
        assert.equal(canFallback('automatic', false, failure), false, failure.code);
        assert.equal(canFallback('offline', true, failure), false, failure.code);
        assert.equal(canFallback('online', true, failure), false, failure.code);
    }
    for (const failure of [
        { status: 403, code: 'AI_PERMISSION_DENIED' },
        { status: 401, code: 'NO_SESSION' },
        { status: 429, code: 'AI_USER_QUOTA' },
        { status: 0, code: 'CANCELLED' },
    ]) {
        assert.equal(canFallback('automatic', true, failure), false, failure.code);
    }
});
