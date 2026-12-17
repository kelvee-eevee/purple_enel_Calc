// 実行: node --test _tests/enel.test.cjs（通信・外部依存なし）
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(match => match[1].includes('function calculate('))[1];

function harness(values = {}, random = () => 0.9999) {
    const elements = new Map();
    const get = id => {
        if (!elements.has(id)) {
            const raw = values[id] ?? { targetCount: 8, drawCharCount: 16, drawEventCount: 20, turnType: 'second', mulliganLogic: 'none' }[id];
            const n = Number(raw);
            elements.set(id, {
                value: String(raw), valueAsNumber: n, textContent: '',
                checkValidity: () => raw !== '' && Number.isInteger(n) && n >= 0 && n <= 50,
                reportValidity() {}, classList: { add() {}, remove() {}, toggle() {} },
            });
        }
        return elements.get(id);
    };
    const context = {
        window: {}, lucide: { createIcons() {} }, document: { getElementById: get },
        Math: { random, floor: Math.floor, min: Math.min }, setTimeout: fn => fn(),
    };
    runInNewContext(script, context);
    return { context, get };
}

test('負・小数・空・合計50枚超過の入力は実行しない', () => {
    for (const values of [
        { targetCount: -10, drawCharCount: 50, drawEventCount: 10 },
        { drawCharCount: 2.5 }, { drawEventCount: '' }, { targetCount: 31 },
    ]) {
        const { context, get } = harness(values);
        const costs = [];
        context.runVerifiedSimulation = cfg => { costs.push(cfg); return []; };
        context.updateUI = () => {};
        context.calculate();
        assert.deepEqual(costs, []);
        assert.match(get('errorMsg').textContent, /50/);
        assert.equal(get('calcBtn').disabled, true);
    }
});

test('合計50枚ちょうどを受理。対象0枚は成立率0%、条件付き割合なし', () => {
    const { context, get } = harness({ targetCount: 0, drawCharCount: 30, drawEventCount: 20 });
    let stats;
    context.updateUI = results => { stats = results; };
    context.calculate();
    assert.equal(get('remainingCount').textContent, '0');
    assert.equal(stats[2].prob1, '0.0');
    assert.equal(stats[4].strictProb, '0.0');
    assert.equal(stats[4].conditionalProb, null);
});

test('追加ドローなしの3T・4Tは先攻7・8枚、後攻8・9枚', () => {
    const { context } = harness();
    for (const [turnType, third, fourth] of [['first', '7.0', '8.0'], ['second', '8.0', '9.0']]) {
        const stats = context.runVerifiedSimulation({
            deckSize: 50, target: 4, drawChar: 0, drawEvent: 0, turnType, mulligan: 'none', iterations: 1,
        });
        assert.equal(stats[2].depth, third);
        assert.equal(stats[4].depth, fourth);
    }
});

function shuffleFor(desired, original) {
    const d = [...original];
    let j = d.length - 1;
    return () => {
        const k = d.slice(0, j + 1).indexOf(desired[j]);
        assert.ok(k >= 0);
        [d[j], d[k]] = [d[k], d[j]];
        return (k + 0.1) / (j-- + 1);
    };
}

test('3T開始時を外し4T開始時に2枚あっても、連続確保には数えない', () => {
    const initial = 'TTEX' + 'X'.repeat(46);
    const lateTargets = 'XXXXXXXETT' + 'X'.repeat(40);
    const { context } = harness({}, shuffleFor(lateTargets, initial));
    const stats = context.runVerifiedSimulation({
        deckSize: 50, target: 2, drawChar: 0, drawEvent: 1, turnType: 'second', mulligan: 'none', iterations: 1,
    });
    assert.equal(stats[2].prob1, '0.0');
    assert.equal(stats[4].prob2, '100.0');
    assert.equal(stats[4].strictProb, '0.0');
    assert.equal(stats[4].conditionalProb, null);
});
