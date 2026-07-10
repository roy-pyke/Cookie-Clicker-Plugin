'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('./core.js');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function close(actual, expected, epsilon = 1e-15) {
  assert.ok(Math.abs(actual - expected) <= epsilon,
    `expected ${actual} to be within ${epsilon} of ${expected}`);
}

const saveState = Object.freeze({
  seed: 'nmoqq',
  spellsCastTotal: 25,
  season: '',
  buildingsOwned: 11840,
  dragonflightActive: false,
  magicAdept: false,
  magicInept: false,
  supremeIntellectAuraMult: 0.1,
  goldenCookies: 0,
  version: '2.058'
});

test('exports CommonJS API and exposes the same API through the browser UMD path', () => {
  assert.equal(typeof core.predictFtHoF, 'function');
  assert.equal(typeof core.predictFtHoF.queue, 'function');
  assert.equal(typeof core.planGrowthPurchase, 'function');
  assert.equal(typeof core.planGodzamokSales, 'function');
  assert.equal(typeof core.planPurchaseCandidates, 'function');

  const source = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8');
  const context = {};
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'core.js' });
  assert.equal(typeof context.CPSOptimizer3Core.predictFtHoF, 'function');
  assert.equal(context.CPSOptimizer3Core.version, '3.0.0');
});

test('private ARC4 matches save seed nmoqq total 25: backfire Ruin', () => {
  const originalRandom = Math.random;
  const prediction = core.predictFtHoF(saveState, 0);
  assert.strictEqual(Math.random, originalRandom, 'prediction must not replace Math.random');
  assert.equal(prediction.seedKey, 'nmoqq/25');
  assert.equal(prediction.success, false);
  assert.equal(prediction.backfire, true);
  assert.equal(prediction.effect, 'ruin cookies');
  assert.equal(prediction.name, 'Ruin');
  assert.equal(prediction.confidence, 'exact');
  close(prediction.failChance, 0.1515);
  assert.deepEqual(prediction.randomTrace.map(entry => entry.purpose), [
    'fail-roll',
    'shimmer-x',
    'shimmer-y',
    'backfire-cursed-or-blood-pool',
    'backfire-free-sugar-lump',
    'backfire-blab',
    'backfire-choice'
  ]);
  const expected = [
    0.9482461252259066,
    0.051701315612568924,
    0.4204642492264599,
    0.7264805514120813,
    0.2599207295382538,
    0.8971543916556846,
    0.5456774444084878
  ];
  prediction.randomTrace.forEach((entry, index) => close(entry.value, expected[index]));
  assert.ok(prediction.branchTrace.some(entry =>
    entry.branch === 'backfire-blab-override' && entry.taken === false));
  assert.ok(prediction.cacheKey.includes('nmoqq'));
});

test('save seed totals 26 and 27 predict Frenzy then Click Frenzy', () => {
  const total26 = core.predictFtHoF(saveState, 1);
  const total27 = core.predictFtHoF(saveState, 2);
  assert.equal(total26.spellsCastTotal, 26);
  assert.equal(total26.effect, 'frenzy');
  assert.equal(total26.name, 'Frenzy');
  close(total26.randomTrace[0].value, 0.36622951942441395);
  close(total26.randomTrace[7].value, 0.23879904361987928);
  assert.equal(total27.spellsCastTotal, 27);
  assert.equal(total27.effect, 'click frenzy');
  assert.equal(total27.name, 'Click Frenzy');
  assert.equal(total27.buffType, 'click frenzy');
  close(total27.randomTrace[7].value, 0.9144516114959894);
});

test('prediction queue advances spellsCastTotal without mutating its input', () => {
  const snapshot = JSON.stringify(saveState);
  const queue = core.predictFtHoFQueue(saveState, { count: 3, startOffset: 0 });
  assert.deepEqual(queue.map(item => item.spellsCastTotal), [25, 26, 27]);
  assert.deepEqual(queue.map(item => item.name), ['Ruin', 'Frenzy', 'Click Frenzy']);
  assert.equal(JSON.stringify(saveState), snapshot);
  assert.notEqual(queue[0].cacheKey, queue[1].cacheKey);
});

test('Valentines, Business Day, Easter and Halloween consume a sprite roll', () => {
  for (const season of ['valentines', 'fools', 'easter', 'halloween']) {
    const prediction = core.predictFtHoF({ ...saveState, spellsCastTotal: 26, season });
    assert.equal(prediction.effect, 'multiply cookies', `${season} should shift to Lucky`);
    assert.equal(prediction.name, 'Lucky');
    assert.equal(prediction.randomTrace[1].purpose, 'season-sprite');
    assert.equal(prediction.sprite.frames, season === 'valentines' ? 8 : 4);
    close(prediction.position.randomX, 0.7158254410939362);
  }
  const christmas = core.predictFtHoF({
    ...saveState, spellsCastTotal: 26, season: 'christmas'
  });
  assert.equal(christmas.effect, 'frenzy');
  assert.equal(christmas.randomTrace[1].purpose, 'shimmer-x');
});

test('x/y rolls become exact official pixel coordinates when bounds are supplied', () => {
  const bounds = { left: 10, right: 1010, top: 20, bottom: 820 };
  const prediction = core.predictFtHoF({
    ...saveState, spellsCastTotal: 26, bounds
  });
  const expectedX = Math.floor(0.8281788501856535 * 572 + 74) - 64;
  const expectedY = Math.floor(0.7158254410939362 * 672 + 84) - 64;
  assert.equal(prediction.position.x, expectedX);
  assert.equal(prediction.position.y, expectedY);
  assert.equal(prediction.position.exactPixels, true);
});

test('active Dragonflight removes Click Frenzy from total 27 pool and yields Lucky', () => {
  const without = core.predictFtHoF({ ...saveState, spellsCastTotal: 27 });
  const withDragonflight = core.predictFtHoF({
    ...saveState, spellsCastTotal: 27, dragonflightActive: true
  });
  assert.equal(without.effect, 'click frenzy');
  assert.equal(withDragonflight.effect, 'multiply cookies');
  assert.equal(withDragonflight.name, 'Lucky');
  assert.ok(withDragonflight.branchTrace.some(entry =>
    entry.branch === 'click-frenzy-in-pool' && entry.taken === false));
  assert.notEqual(without.cacheKey, withDragonflight.cacheKey);
});

test('BuildingsOwned below 10 skips a random call and changes total 26 result', () => {
  const enough = core.predictFtHoF({
    ...saveState, spellsCastTotal: 26, buildingsOwned: 10
  });
  const tooFew = core.predictFtHoF({
    ...saveState, spellsCastTotal: 26, buildingsOwned: 9
  });
  assert.equal(enough.effect, 'frenzy');
  assert.equal(tooFew.effect, 'click frenzy');
  assert.equal(enough.randomTrace.length, tooFew.randomTrace.length + 1);
  assert.ok(tooFew.branchTrace.some(entry =>
    entry.branch === 'building-special-pool' && entry.evaluated === false));
  assert.notEqual(enough.cacheKey, tooFew.cacheKey);
});

test('fail roll incorporates magic buffs, Supreme Intellect auraMult and golden count', () => {
  const adept = core.predictFtHoF({
    ...saveState,
    magicAdept: true,
    magicInept: false,
    supremeIntellectAuraMult: 1,
    goldenCookies: 2
  });
  close(adept.failChance, 0.3165);
});

test('findComplementaryBuff uses type.name and multipliers, and excludes same type', () => {
  const prediction = core.predictFtHoF({ ...saveState, spellsCastTotal: 27 });
  const buffs = {
    fps: 30,
    buffs: {
      same: {
        type: { name: 'click frenzy' }, name: 'Click frenzy',
        time: 900, multClick: 777
      },
      short: {
        type: { name: 'building buff' }, name: 'Localized building power',
        time: 60, multCpS: 51
      },
      frenzy: {
        type: { name: 'frenzy' }, name: 'Localized frenzy',
        time: 300, multCpS: 7
      }
    }
  };
  const match = core.findComplementaryBuff(buffs, prediction, 5);
  assert.ok(match);
  assert.equal(match.typeName, 'frenzy');
  assert.equal(match.remainingSeconds, 10);
  assert.equal(match.multCpS, 7);

  const sameOnly = core.findComplementaryBuff({
    fps: 30,
    buffs: { same: buffs.buffs.same }
  }, prediction, 5);
  assert.equal(sameOnly, null);

  const sameBuildingType = core.findComplementaryBuff({
    fps: 30,
    buffs: {
      localized: {
        type: { name: 'building buff' }, name: 'High-five',
        time: 300, multCpS: 50
      }
    }
  }, { effect: 'building special' }, 5);
  assert.equal(sameBuildingType, null);
});

test('purchase planner never rejects an affordable candidate for long payback', () => {
  const plan = core.planPurchaseCandidates({
    bank: 1000,
    cps: 1,
    candidates: [
      { id: 'very-long', name: 'Very long payback', price: 1000, cpsGain: 0.000001 },
      { id: 'future', name: 'Not affordable', price: 2000, cpsGain: 100 }
    ]
  });
  assert.equal(plan.action, 'buy');
  assert.equal(plan.selected.id, 'very-long');
  assert.equal(plan.selected.paybackSeconds, 1_000_000_000);
  assert.equal(plan.hardPaybackCutoff, null);
  assert.equal(plan.hardPaybackRejected, false);
});

test('purchase planner breaks an idle bank reserve after a detected stall', () => {
  const plan = core.planPurchaseCandidates({
    bank: 1000,
    cps: 1,
    idleBank: 900,
    stallSeconds: 400,
    candidates: [
      { id: 'restart-growth', price: 500, cpsGain: 0.001 }
    ]
  }, { stallFallbackSeconds: 180 });
  assert.equal(plan.spendable, 100);
  assert.equal(plan.action, 'buy');
  assert.equal(plan.reason, 'stall-fallback');
  assert.equal(plan.selected.id, 'restart-growth');
});

test('purchase planner supports explicit bulk variants', () => {
  const plan = core.planPurchaseCandidates({
    bank: 900,
    cps: 10,
    candidates: [{
      id: 'farm',
      bulkOptions: [
        { quantity: 1, price: 100, cpsGain: 1 },
        { quantity: 10, price: 900, cpsGain: 10 }
      ]
    }]
  });
  assert.equal(plan.action, 'buy');
  assert.equal(plan.selected.quantity, 10);
  assert.equal(plan.selected.price, 900);
});

test('Godzamok sale plan protects Cursor, Temple and Wizard tower', () => {
  const buildings = [
    { id: 0, name: 'Cursor', amount: 500, totalCps: 0, recoveryCostPerUnit: 1 },
    { id: 6, name: 'Temple', amount: 100, totalCps: 0, recoveryCostPerUnit: 1 },
    { id: 7, name: 'Wizard tower', amount: 100, totalCps: 0, recoveryCostPerUnit: 1 },
    { id: 2, name: 'Farm', amount: 100, totalCps: 1, recoveryCostPerUnit: 2 },
    { id: 3, name: 'Mine', amount: 100, totalCps: 10, recoveryCostPerUnit: 1 }
  ];
  const before = JSON.stringify(buildings);
  const plan = core.planGodzamokSale({ totalCps: 1000, buildings }, {
    maxSellQuantity: 50,
    maxCpsShare: 0.02,
    recoveryBudget: 30
  });
  assert.equal(plan.action, 'sell');
  assert.deepEqual(plan.sales.map(sale => sale.name), ['Farm']);
  assert.equal(plan.totalQuantity, 15);
  assert.equal(plan.totalRecoveryCost, 30);
  assert.ok(plan.totalCpsShare <= 0.02);
  assert.deepEqual(plan.protectedBuildings.map(item => item.name).sort(),
    ['Cursor', 'Temple', 'Wizard tower'].sort());
  assert.ok(plan.sales.every(sale =>
    !['Cursor', 'Temple', 'Wizard tower'].includes(sale.name)));
  assert.equal(JSON.stringify(buildings), before, 'planner must not mutate building snapshots');
});

test('Godzamok sale plan applies CpS-share and quantity ceilings low-CpS first', () => {
  const plan = core.planGodzamokSales([
      { id: 2, name: 'Farm', amount: 100, totalCps: 1, recoveryCostPerUnit: 1 },
      { id: 3, name: 'Mine', amount: 100, totalCps: 100, recoveryCostPerUnit: 1 }
    ], {
    totalCps: 1000,
    maxSellQuantity: 80,
    maxCpsShare: 0.0005,
    recoveryBudget: 1000
  });
  assert.deepEqual(plan.sales.map(sale => sale.name), ['Farm']);
  assert.equal(plan.totalQuantity, 50);
  assert.ok(plan.totalCpsShare <= 0.0005 + Number.EPSILON);
  assert.ok(plan.totalQuantity <= 80);
});

(async () => {
  let passed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      passed++;
      process.stdout.write(`ok ${passed} - ${name}\n`);
    } catch (error) {
      process.stderr.write(`not ok ${passed + 1} - ${name}\n`);
      throw error;
    }
  }
  process.stdout.write(`1..${tests.length}\n`);
  process.stdout.write(`# ${passed} tests passed\n`);
})().catch(error => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exitCode = 1;
});
