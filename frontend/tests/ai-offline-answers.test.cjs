const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

function loadModule(path, dependencies) {
    const { outputText } = ts.transpileModule(readFileSync(require.resolve(path), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
    });
    const target = { exports: {} };
    new Function('require', 'module', 'exports', outputText)(name => dependencies[name], target, target.exports);
    return target.exports;
}

const dates = require('../src/services/dates.ts');
const { answerSchoolOffline } = loadModule('../src/ai/offlineAnswers.ts', {
    '../api/reali': loadModule('../src/api/reali.ts', { './client': {} }),
    '../offline/periods': loadModule('../src/offline/periods.ts', { '../services/dates': dates }),
    '../offline/policy': require('../src/offline/policy.ts'),
    '../services/dates': dates,
});

const today = '2026-11-29';
const week = dates.weekDays(today);
const prefix = 'cache:school-a:';
const workspace = {
    storagePrefix: prefix,
    school: { id: 'a', name: 'Escola Demo' },
    scope: {},
    member: { role: 'COOK', capabilities: ['realinova_limited', 'indicators', 'meal_history', 'forecast', 'prepare'] },
};

function reader(daily, meals = []) {
    const data = new Map([
        ['chat-metrics/2026-10-31/2026-11-29', daily],
        ['meal-services/2026-11-23', meals],
    ]);
    return {
        async entries(scope) {
            assert.equal(scope, prefix);
            return [...data.keys()].map(key => ({ key, written: Date.parse(today) }));
        },
        async read(key) { assert.ok(key.startsWith(prefix)); return data.get(key.slice(prefix.length)); },
    };
}

const entries = week.map(reference_date => ({
    school: 'a', reference_date, total_student_entries: 162, total_served_plates: 145, total_forecast_plates: null,
}));
const ask = (question, cache, scope = workspace, verifiedAt = Date.now()) =>
    answerSchoolOffline(question, scope, verifiedAt, cache, today);

test('o chat offline responde entradas e pratos pela escola e período selecionados', async () => {
    const store = reader([...entries, { ...entries[0], school: 'b', total_student_entries: 99999 }]);
    const weekly = await ask('Quantos alunos vieram essa semana?', store);
    assert.match(weekly.content, /1\.134 entradas registradas/);
    assert.match(weekly.content, /alunos distintos/);
    assert.deepEqual(weekly.sources, [{
        ref: 1, type: 'CACHED_STUDENT_COUNTS', period: { start_date: week[0], end_date: today },
    }]);
    assert.match((await ask('Quantos pratos foram servidos ontem?', store)).content, /145 pratos servidos/);
    assert.match((await ask('Quantos pratos foram previstos hoje?', store)).content, /Nenhum valor de pratos previstos/);
    const forecast = reader([{ ...entries[6], total_forecast_plates: 170, data_status: 'PROVISIONAL' }]);
    assert.match((await ask('Quantos pratos foram previstos hoje?', forecast)).content, /170 pratos previstos.*podiam mudar/);

    const zero = reader([{ ...entries[6], total_served_plates: 0 }]);
    assert.match((await ask('Quantos pratos foram servidos hoje?', zero)).content, /0 pratos servidos/);
    assert.match((await ask('Quantos pratos foram servidos essa semana?', zero)).content, /Total parcial: 1 de 7 dias/);
});

test('o chat offline lista preparações da escola e conserva as permissões da conta', async () => {
    const rice = { school: 'a', date: today, meal_type: 'LUNCH', status: 'PLANNED', scheduled_time: '11:30',
        preparations: [{ name: 'Arroz', quantity: '2.500', unit: 'kg' }] };
    const store = reader(entries, [rice, { ...rice, school: 'b', preparations: [{ name: 'Outra escola', quantity: '4', unit: 'kg' }] }]);
    const menu = await ask('Qual é o cardápio de hoje?', store);
    assert.match(menu.content, /Arroz \(2,5 kg\)/);
    assert.doesNotMatch(menu.content, /Outra escola/);
    assert.equal(menu.sources[0].type, 'CACHED_MENU');
    assert.match((await ask('Qual o cardápio de amanhã?', store)).content, /ainda não tem os dados/);

    const restricted = { ...workspace, member: { ...workspace.member, capabilities: ['realinova_limited'] } };
    const neverRead = { entries() { throw new Error('leitura fora do escopo'); } };
    assert.match((await ask('Quantos pratos foram previstos hoje?', neverRead, restricted)).content, /Seu perfil/);
    assert.match((await ask('Quantos alunos vieram essa semana?', neverRead, null)).content, /Entre com uma conta/);
    assert.match((await ask('Quantos alunos vieram essa semana?', neverRead, workspace, Date.now() - 49 * 3600000)).content, /acesso offline válido/);
    assert.match((await ask('Quantos alunos vieram dia 28/11?', store)).content, /Informe um período válido/);
    assert.match((await ask('Quantos alunos únicos vieram?', neverRead)).content, /não permitem identificar/);
    assert.deepEqual(await ask('Bom dia!', neverRead, null), {
        content: 'Bom dia! Como posso ajudar você a usar o Reali?',
    });
    assert.deepEqual(await ask('Quem ganhou a Copa do Mundo de 2002?', neverRead, null), {
        content: 'Posso ajudar com o app Reali. O que você quer fazer no aplicativo?',
    });
    assert.match((await ask('Onde vejo os períodos salvos para usar sem internet?', neverRead)).content, /Perfil → Acesso offline/);
    assert.match((await ask('Em que o Reali ajuda a cozinha?', neverRead)).content, /preparo, a distribuição e a finalização/);
    assert.equal(await ask('Como planejar as porções da merenda?', neverRead), undefined);
    assert.equal(await ask('Como exporto o PDF?', neverRead), undefined);
});
