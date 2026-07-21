'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const coreSource = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(__dirname, 'runtime.js'), 'utf8');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function merge(target, source) {
  target = target || {};
  for (const [key, value] of Object.entries(source || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      target[key] = merge(target[key] || {}, value);
    } else {
      target[key] = Array.isArray(value) ? value.slice() : value;
    }
  }
  return target;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalized(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function createHarness(options = {}) {
  let timerId = 0;
  const scheduled = new Map();
  const storage = new Map(Object.entries(options.storage || {}));
  const trace = [];
  const popSnapshots = [];
  const calls = {
    baseStart: 0,
    baseStop: 0,
    baseOnce: 0,
    cast: 0,
    fthofCast: 0,
    advanceCast: 0,
    calculateGains: 0,
    buy: 0,
    sell: 0,
    storageSet: 0,
    storageGet: 0,
    storageRemove: 0,
    pantheonUseSwap: 0,
    pantheonSlotGod: 0,
    buysByName: Object.create(null),
    sellsByName: Object.create(null)
  };

  const baseConfig = {
    autoClicker: {},
    goldenCookieClicker: {}
  };
  const base = {
    version: '3.1.0',
    start() { calls.baseStart += 1; this.running = true; return 'base-start'; },
    stop() {
      calls.baseStop += 1;
      this.running = false;
      this.stopClicker();
      this.stopGoldenCookieClicker();
      return 'base-stop';
    },
    once() { calls.baseOnce += 1; return 'base-once'; },
    configure(overrides) { merge(baseConfig, overrides); return baseConfig; },
    getConfig() { return clone(baseConfig); },
    startClicker() { return 'base-clicker-start'; },
    stopClicker() { return 'base-clicker-stop'; },
    toggleClicker() { return 'base-clicker-toggle'; },
    getClickerStatus() { return { source: 'base-clicker-status' }; },
    startGoldenCookieClicker() { return 'base-golden-start'; },
    stopGoldenCookieClicker() { return 'base-golden-stop'; },
    toggleGoldenCookieClicker() { return 'base-golden-toggle'; },
    getGoldenCookieClickerStatus() { return { source: 'base-golden-status' }; }
  };
  const originalApi = {};
  for (const name of [
    'start', 'stop', 'once', 'configure', 'getConfig',
    'startClicker', 'stopClicker', 'toggleClicker', 'getClickerStatus',
    'startGoldenCookieClicker', 'stopGoldenCookieClicker',
    'toggleGoldenCookieClicker', 'getGoldenCookieClickerStatus'
  ]) originalApi[name] = base[name];

  const registry = new Map();
  function makeElement(tagName, id) {
    const listeners = Object.create(null);
    const element = {
      tagName: String(tagName || 'div').toUpperCase(),
      id: id || '',
      style: {},
      children: [],
      parentNode: null,
      attributes: Object.create(null),
      textContent: '',
      innerHTML: '',
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] || null; },
      addEventListener(type, handler) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(handler);
      },
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        if (child.id) registry.set(child.id, child);
        return child;
      },
      insertBefore(child) { return this.appendChild(child); },
      removeChild(child) {
        const index = this.children.indexOf(child);
        if (index >= 0) this.children.splice(index, 1);
        if (child.id) registry.delete(child.id);
        child.parentNode = null;
        return child;
      },
      remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
      },
      querySelector(selector) {
        if (selector === '[data-role="v3-advanced"]') {
          return this.children.find(child =>
            child.attributes && child.attributes['data-role'] === 'v3-advanced') || null;
        }
        return null;
      },
      querySelectorAll() { return []; },
      closest() { return null; },
      dispatchEvent(event) {
        for (const handler of listeners[event && event.type] || []) handler.call(this, event);
        return true;
      }
    };
    if (id) registry.set(id, element);
    return element;
  }
  const body = makeElement('body');
  const panel = makeElement('div', 'cps-optimizer-v3-panel');
  body.appendChild(panel);
  const document = {
    body,
    getElementById(id) { return registry.get(id) || null; },
    querySelector() { return null; },
    createElement(tagName) { return makeElement(tagName); }
  };

  let game;
  function makeBuilding(spec, id) {
    const building = {
      id,
      name: spec.name || `Building ${id}`,
      amount: spec.amount == null ? 100 : spec.amount,
      locked: spec.locked ? 1 : 0,
      storedCps: spec.storedCps == null ? 1 : spec.storedCps,
      storedTotalCps: spec.storedTotalCps == null
        ? (spec.amount == null ? 100 : spec.amount) * (spec.storedCps == null ? 1 : spec.storedCps)
        : spec.storedTotalCps,
      level: spec.level == null ? 1 : spec.level,
      getSumPrice(quantity) {
        if (typeof spec.getSumPrice === 'function') return spec.getSumPrice(quantity);
        return quantity * (spec.unitPrice == null ? Infinity : spec.unitPrice);
      },
      getReverseSumPrice(quantity) {
        if (typeof spec.getReverseSumPrice === 'function') return spec.getReverseSumPrice(quantity);
        return quantity * (spec.reverseUnitPrice == null ? 10 : spec.reverseUnitPrice);
      },
      getSellMultiplier() { return spec.sellMultiplier == null ? 0.25 : spec.sellMultiplier; },
      buy(quantity) {
        trace.push(`buy:${this.name}:${quantity}`);
        calls.buy += 1;
        calls.buysByName[this.name] = (calls.buysByName[this.name] || 0) + quantity;
        if (spec.buySucceeds === false) return;
        const price = this.getSumPrice(quantity);
        if (!Number.isFinite(price) || game.cookies < price) return;
        game.cookies -= price;
        this.amount += quantity;
        game.BuildingsOwned += quantity;
        if (typeof spec.onBuy === 'function') spec.onBuy({ game, building: this, quantity, calls });
      },
      sell(quantity) {
        calls.sell += 1;
        const sold = Math.min(this.amount, Math.max(0, Math.floor(quantity)));
        trace.push(`sell:${this.name}:${sold}`);
        calls.sellsByName[this.name] = (calls.sellsByName[this.name] || 0) + sold;
        if (spec.sellSucceeds === false) return;
        this.amount -= sold;
        game.BuildingsOwned -= sold;
        game.cookies += this.getReverseSumPrice(sold);
        if (typeof spec.onSell === 'function') spec.onSell({ game, building: this, quantity: sold, calls });
        if (options.simulateGodzamokOnSale && sold > 0 && game.hasGod('ruin') > 0) {
          const level = game.hasGod('ruin');
          const rate = level === 1 ? 0.01 : (level === 2 ? 0.005 : 0.0025);
          let devastation = game.hasBuff('Devastation');
          if (!devastation) {
            devastation = game.buffs.Devastation = {
              name: 'Devastation', type: { name: 'devastation' },
              time: 300, maxTime: 300, multCpS: 1, multClick: 1
            };
          }
          devastation.multClick += sold * rate;
        }
      },
      switchMinigame() {}
    };
    return building;
  }

  const buildingSpecs = options.buildings || [
    { name: 'Cursor', amount: 814, locked: true, storedTotalCps: 814 },
    { name: 'Farm', amount: 100, locked: true, storedTotalCps: 100 }
  ];
  const objectsById = buildingSpecs.map(makeBuilding);

  let temple = null;
  let pantheon = null;
  if (options.pantheon) {
    const occupant = { id: 0, name: options.pantheonOccupantName || 'Mokalsium', slot: 0 };
    const godzamok = { id: 1, name: 'Godzamok', slot: -1 };
    const godsById = [occupant, godzamok];
    pantheon = {
      swaps: options.pantheonSwaps == null ? 3 : options.pantheonSwaps,
      slot: [occupant.id, -1, -1],
      gods: { ruin: godzamok },
      godsById,
      occupant,
      godzamok,
      useSwap(quantity) {
        calls.pantheonUseSwap += quantity;
        this.swaps -= quantity;
      },
      slotGod(god, targetSlot) {
        calls.pantheonSlotGod += 1;
        if (god.slot >= 0 && this.slot[god.slot] === god.id) this.slot[god.slot] = -1;
        if (targetSlot >= 0) {
          const displacedId = this.slot[targetSlot];
          const displaced = displacedId >= 0 ? this.godsById[displacedId] : null;
          if (displaced) displaced.slot = -1;
          this.slot[targetSlot] = god.id;
          god.slot = targetSlot;
        } else {
          god.slot = -1;
        }
      }
    };
    temple = makeBuilding({
      name: 'Temple', amount: 1, locked: true, storedCps: 0, storedTotalCps: 0
    }, objectsById.length);
    temple.minigame = pantheon;
    objectsById.push(temple);
  }

  const spell = {
    win: function () {
      if (false) {
        var choices = [];
        new Game.shimmer('golden', { noWrath: true });
        choices.push('frenzy', 'multiply cookies');
        if (!Game.hasBuff('Dragonflight')) choices.push('click frenzy');
        if (Math.random() < 0.1) choices.push('cookie storm', 'cookie storm', 'blab');
        if (Game.BuildingsOwned >= 10 && Math.random() < 0.25) choices.push('building special');
        if (Math.random() < 0.15) choices = ['cookie storm drop'];
        if (Math.random() < 0.0001) choices.push('free sugar lump');
        return choose(choices);
      }
      return ['click frenzy', 'building special', 'cookie storm drop'];
    },
    fail: function () {
      if (false) {
        var choices = [];
        new Game.shimmer('golden', { wrath: true });
        choices.push('clot', 'ruin cookies');
        if (Math.random() < 0.1) choices.push('cursed finger', 'blood frenzy');
        if (Math.random() < 0.003) choices.push('free sugar lump');
        if (Math.random() < 0.1) choices = ['blab'];
        return choose(choices);
      }
      return ['ruin cookies', 'blood frenzy', 'cursed finger'];
    },
    failFunc: function () {
      if (false) {
        var fail = 0.15;
        return fail + 0.15 * Game.shimmerTypes['golden'].n;
      }
      return options.failChance == null ? 0.1515 : options.failChance;
    }
  };

  const haggler = {
    id: 4,
    name: "Haggler's Charm",
    win() { return true; },
    fail() { return true; }
  };

  let wizard;
  const grimoire = {
    magic: options.magic == null ? 108 : options.magic,
    magicM: options.magicM == null ? 108 : options.magicM,
    spellsCastTotal: options.spellsCastTotal == null ? 25 : options.spellsCastTotal,
    spells: options.includeAdvanceSpell
      ? { 'hand of fate': spell, "haggler's charm": haggler }
      : { 'hand of fate': spell },
    getSpellCost(requestedSpell) {
      if (requestedSpell === haggler) return options.advanceSpellCost == null ? 20 : options.advanceSpellCost;
      if (options.dynamicMagicCosts) {
        return Math.floor((10 + grimoire.magicM * 0.6) *
          (1 - 0.1 * game.auraMult('Supreme Intellect')));
      }
      return options.spellCost == null ? 74 : options.spellCost;
    },
    getFailChance() {
      if (false) return 0.15 + 0.15 * Game.shimmerTypes['golden'].n;
      return options.failChance == null ? 0.1515 : options.failChance;
    },
    castSpell: function (requestedSpell) {
      if (false) {
        Math.seedrandom(Game.seed + '/' + M.spellsCastTotal);
        var failChance = M.getFailChance(spell);
        if (Math.random() < (1 - failChance)) spell.win(); else spell.fail();
        Math.seedrandom();
        M.spellsCastTotal++;
      }
      calls.cast += 1;
      if (requestedSpell === haggler) {
        calls.advanceCast += 1;
        if (options.advanceCastThrows) throw new Error('simulated advance cast failure');
        if (options.advanceCastDoesNotAdvance) return false;
        grimoire.spellsCastTotal += 1;
        grimoire.magic -= grimoire.getSpellCost(haggler);
        return true;
      }
      calls.fthofCast += 1;
      trace.push(`cast:${calls.fthofCast}`);
      if (options.castThrows || options.castThrowsAt === calls.fthofCast) {
        throw new Error('simulated castSpell execution failure');
      }
      const effect = Array.isArray(options.castEffects)
        ? options.castEffects[calls.fthofCast - 1]
        : (options.castEffect || 'click frenzy');
      const shimmer = {
        id: `spell-${calls.cast}`,
        type: 'golden',
        life: 1,
        wrath: false,
        force: effect,
        pop() {
          if (this.life <= 0) return;
          this.life = 0;
          trace.push(`pop:${effect}`);
          popSnapshots.push({
            effect,
            wizardAmount: wizard && wizard.amount,
            recoveryPhase: base.__runtime3 && base.__runtime3.state.recovery &&
              base.__runtime3.state.recovery.phase
          });
          if (effect === 'click frenzy') {
            game.buffs['Click frenzy'] = {
              name: 'Click frenzy', type: { name: 'click frenzy' },
              time: 900, maxTime: 900, multCpS: 1, multClick: 777
            };
          } else if (effect === 'frenzy') {
            game.buffs.Frenzy = {
              name: 'Frenzy', type: { name: 'frenzy' },
              time: 900, maxTime: 900, multCpS: 7, multClick: 1
            };
          } else if (effect === 'building special') {
            game.buffs['Building special'] = {
              name: 'Building special', type: { name: 'building buff' },
              time: 900, maxTime: 900, multCpS: 10, multClick: 1
            };
          }
        }
      };
      grimoire.spellsCastTotal += 1;
      grimoire.magic -= grimoire.getSpellCost(spell);
      game.shimmers.push(shimmer);
      if (options.castThrowsAfterSpawnAt === calls.fthofCast) {
        throw new Error('simulated post-spawn cast failure');
      }
      return options.castReturn === undefined ? true : options.castReturn;
    },
    computeMagicM() {
      const amount = Math.max(1, wizard.amount);
      const level = Math.max(1, wizard.level || 1);
      grimoire.magicM = Math.floor(4 + amount ** 0.6 +
        Math.log((amount + (level - 1) * 10) / 15 + 1) * 15);
      grimoire.magic = Math.min(grimoire.magic, grimoire.magicM);
      trace.push('computeMagicM');
      return grimoire.magicM;
    }
  };

  wizard = makeBuilding({
    name: 'Wizard tower',
    amount: options.wizardAmount == null ? 635 : options.wizardAmount,
    locked: true,
    storedCps: 1,
    storedTotalCps: options.wizardStoredTotalCps == null
      ? (options.wizardAmount == null ? 635 : options.wizardAmount)
      : options.wizardStoredTotalCps,
    level: options.wizardLevel == null ? 1 : options.wizardLevel,
    unitPrice: options.wizardUnitPrice,
    reverseUnitPrice: options.wizardReverseUnitPrice,
    sellMultiplier: options.wizardSellMultiplier,
    buySucceeds: options.wizardBuySucceeds,
    sellSucceeds: options.wizardSellSucceeds,
    onSell: options.onWizardSell,
    onBuy: options.onWizardBuy
  }, objectsById.length);
  wizard.minigame = grimoire;
  objectsById.push(wizard);

  const initialBuffs = clone(options.buffs || {});
  const gameObjects = { 'Wizard tower': wizard };
  if (temple) gameObjects.Temple = temple;
  game = {
    ready: true,
    version: 2.058,
    seed: options.seed || 'nmoqq',
    season: options.season || '',
    T: options.T == null ? 10 : options.T,
    fps: 30,
    cookies: options.cookies == null ? 7.37e52 : options.cookies,
    cookiesPs: options.cookiesPs == null ? 3.86e51 : options.cookiesPs,
    computedMouseCps: options.computedMouseCps == null ? 1 : options.computedMouseCps,
    BuildingsOwned: options.buildingsOwned == null
      ? objectsById.reduce((sum, building) => sum + building.amount, 0)
      : options.buildingsOwned,
    UpgradesOwned: options.upgradesOwned || 0,
    Objects: gameObjects,
    ObjectsById: objectsById,
    UpgradesInStore: [],
    UpgradesById: [],
    shimmers: [],
    shimmerTypes: { golden: { n: options.goldenCookies || 0 } },
    buffs: initialBuffs,
    auraMult(name) { return name === 'Supreme Intellect' ? 0.1 : 0; },
    hasBuff(name) {
      const wanted = normalized(name);
      for (const [key, buff] of Object.entries(this.buffs)) {
        if (normalized(key) === wanted || normalized(buff && buff.name) === wanted) return buff;
      }
      return 0;
    },
    hasGod(name) {
      if (normalized(name) !== 'ruin') return 0;
      if (pantheon) return pantheon.godzamok.slot >= 0 ? pantheon.godzamok.slot + 1 : 0;
      return options.godzamokLevel || 0;
    },
    hasAura() { return false; },
    ClickCookie() { this.cookieClicks += 1; this.handmadeCookies += this.computedMouseCps; },
    CalculateGains() { calls.calculateGains += 1; trace.push('CalculateGains'); },
    buyMode: 1,
    lastClick: 0,
    cookieClicks: 0,
    handmadeCookies: 0,
    globalCpsMult: 1,
    OnAscend: Boolean(options.onAscend),
    AscendTimer: options.ascendTimer || 0,
    recalculateGains: 0
  };

  const context = {
    console: options.console || { log() {}, error() {}, warn() {} },
    Date,
    JSON,
    Math,
    Map,
    Number,
    Object,
    String,
    Array,
    Error,
    Infinity,
    Game: game,
    CPSOptimizer3: base,
    document,
    localStorage: {
      getItem(key) {
        calls.storageGet += 1;
        if (options.storageGetFailure) throw new Error('getItem failed');
        return storage.has(key) ? storage.get(key) : null;
      },
      setItem(key, value) {
        calls.storageSet += 1;
        const shouldFail = options.storageSetFailure === true ||
          (typeof options.storageSetFailure === 'function' &&
            options.storageSetFailure({ key, value, call: calls.storageSet, storage }));
        if (shouldFail) throw new Error('setItem failed');
        storage.set(key, value);
        try {
          const journal = JSON.parse(value);
          if (journal && journal.phase) {
            const sold = (journal.buildings || []).reduce((sum, item) => sum + (item.sold || 0), 0);
            trace.push(`journal:${journal.phase}:${sold}`);
          }
        } catch (_error) {}
      },
      removeItem(key) {
        calls.storageRemove += 1;
        if (options.storageRemoveFailure) throw new Error('removeItem failed');
        storage.delete(key);
      }
    },
    performance: { now: () => 0 },
    setTimeout(fn) { const id = ++timerId; scheduled.set(id, fn); return id; },
    clearTimeout(id) { scheduled.delete(id); },
    setInterval(fn) { const id = ++timerId; scheduled.set(id, fn); return id; },
    clearInterval(id) { scheduled.delete(id); },
    MouseEvent: function MouseEvent() {}
  };
  context.window = context;
  context.globalThis = context;

  vm.createContext(context);
  vm.runInContext(coreSource, context, { filename: 'core.js' });
  vm.runInContext(runtimeSource, context, { filename: 'runtime.js' });

  return {
    context,
    game,
    base,
    baseConfig,
    originalApi,
    calls,
    trace,
    popSnapshots,
    storage,
    temple,
    pantheon,
    panel,
    scheduled,
    runtime: base.__runtime3
  };
}

function applyVerifiedGodzamokSale({ game }) {
  game.computedMouseCps = 2;
  game.buffs.Devastation = {
    name: 'Devastation', type: { name: 'devastation' },
    time: 300, maxTime: 300, multCpS: 1, multClick: 1.5
  };
}

function startTemporaryPantheonBurst(options = {}) {
  const building = {
    name: 'Bank',
    amount: 100,
    unitPrice: 1,
    reverseUnitPrice: 10,
    storedCps: 0.01,
    storedTotalCps: 1,
    onSell: options.onSell || applyVerifiedGodzamokSale
  };
  const harness = createHarness({
    ...options,
    pantheon: true,
    pantheonSwaps: options.pantheonSwaps == null ? 3 : options.pantheonSwaps,
    spellsCastTotal: 27,
    cookies: 1e9,
    cookiesPs: 1000,
    computedMouseCps: 1,
    buildings: [
      { name: 'Cursor', amount: 100, locked: true, storedTotalCps: 100 },
      building
    ]
  });
  harness.base.configure({
    v3: {
      fthof: { autoCast: false },
      purchase: { enabled: false },
      godzamok: {
        enabled: true,
        autoSlotTemporarily: true,
        targetSlot: 0,
        minimumSwapsForTemporarySlot: 2,
        protectTopCpsBuildings: 0,
        minimumPostSaleClickGainRatio: 1.25
      }
    }
  });
  harness.game.buffs.Frenzy = {
    name: 'Frenzy', type: { name: 'frenzy' },
    time: 900, maxTime: 900, multCpS: 7, multClick: 1
  };
  const result = harness.base.castPredictedFtHoF();
  return { harness, result, bank: harness.game.ObjectsById[1] };
}

test('runtime attaches, predicts the supplied save and keeps aggressive defaults', () => {
  const harness = createHarness();
  const { base, baseConfig } = harness;
  assert.equal(base.version, '3.1.0');
  assert.equal(base.getAdvancedStatus().running, true);
  assert.equal(base.getAdvancedStatus().prediction.name, 'Ruin');
  assert.equal(base.getAdvancedStatus().prediction.backfire, true);
  assert.equal(base.getAdvancedStatus().prediction.runtimeVerified, true);
  assert.equal(base.getAdvancedStatus().runtimeAlgorithmCheck.verified, true);
  assert.deepEqual(clone(base.predictFtHoF(3).map(item => item.name)),
    ['Ruin', 'Frenzy', 'Click Frenzy']);
  assert.equal(baseConfig.buyAffordablePositiveCps, true);
  assert.equal(baseConfig.intervalMs, 250);
  assert.equal(baseConfig.purchaseCooldownMs, 100);
  assert.equal(base.getClickerStatus().officialAcceptedCap, 50);
  assert.equal(base.getClickerStatus().targetClicksPerSecond, 100);
  assert.equal(base.getConfig().v3.godzamok.maxCpsShare, 0.05);
  assert.equal(base.getConfig().v3.fthof.autoAdvance, true);
  assert.equal(base.getConfig().v3.fthof.positiveEffects.includes('frenzy'), false);

  base.configure({ autoClicker: { clicksPerSecond: 40 } });
  assert.equal(base.getClickerStatus().targetClicksPerSecond, 40);
  base.stop();
  assert.equal(base.getAdvancedStatus().running, false);
  assert.equal(base.getConfig().v3.clicker.enabled, true,
    'master stop must not erase the clicker preference');
  base.start();
  assert.equal(base.getAdvancedStatus().running, true);
});

test('unwanted FtHoF outcomes advance only to the start of a Frenzy and Click Frenzy pair', () => {
  const harness = createHarness({ includeAdvanceSpell: true, spellsCastTotal: 25 });
  const minigame = harness.game.Objects['Wizard tower'].minigame;

  assert.equal(harness.calls.advanceCast, 1, 'startup should skip the predicted Ruin once');
  assert.equal(minigame.spellsCastTotal, 26);
  assert.equal(harness.base.getAdvancedStatus().prediction.name, 'Frenzy');

  harness.runtime.state.lastFtHoFAdvanceAt = 0;
  harness.runtime.runControlTick();

  const status = harness.base.getAdvancedStatus();
  assert.equal(harness.calls.advanceCast, 1, 'the bridge Frenzy must be held for the dual-cast pair');
  assert.equal(harness.calls.fthofCast, 0, 'queue advancement must not cast FtHoF itself');
  assert.equal(minigame.spellsCastTotal, 26);
  assert.equal(status.prediction.name, 'Frenzy');
  assert.equal(status.lastFtHoFAdvance.ok, true);
  assert.equal(status.lastFtHoFAdvance.spellKey, "haggler's charm");
  assert.equal(status.lastFtHoFAdvance.skipped.name, 'Ruin');
  assert.equal(status.lastFtHoFAdvance.next.name, 'Frenzy');
  assert.equal(harness.runtime.state.queuePlan.action, 'hold');
  assert.equal(harness.runtime.state.queuePlan.first.name, 'Frenzy');
  assert.equal(harness.runtime.state.queuePlan.second.name, 'Click Frenzy');

  harness.runtime.state.lastFtHoFAdvanceAt = 0;
  harness.runtime.runControlTick();
  assert.equal(harness.calls.advanceCast, 1, 'the armed pair must remain parked');
});

test('queue advancement waits for the high-magic band instead of recasting at bare cost', () => {
  const harness = createHarness({
    includeAdvanceSpell: true,
    spellsCastTotal: 28,
    magic: 112,
    magicM: 112,
    advanceSpellCost: 20
  });
  const minigame = harness.game.Objects['Wizard tower'].minigame;

  assert.equal(harness.calls.advanceCast, 1, 'the first burn may run from a full magic bar');
  assert.equal(minigame.magic, 92);

  harness.runtime.state.lastFtHoFAdvanceAt = 0;
  harness.runtime.runControlTick();
  let status = harness.base.getAdvancedStatus();
  assert.equal(harness.calls.advanceCast, 1,
    '92 magic is affordable but must wait because it would fall back into the slow band');
  assert.ok(status.advanceMagicGate);
  assert.equal(status.advanceMagicGate.ready, false);
  assert.equal(status.advanceMagicGate.currentMagic, 92);
  assert.ok(status.advanceMagicGate.threshold > 109 &&
    status.advanceMagicGate.threshold < 110);
  assert.ok(status.advanceMagicGate.targetPostCastMagic > 89);

  minigame.magic = 110;
  harness.runtime.state.lastFtHoFAdvanceAt = 0;
  harness.runtime.runControlTick();
  status = harness.base.getAdvancedStatus();
  assert.equal(harness.calls.advanceCast, 2,
    'the next burn runs after regeneration returns to the high-magic band');
  assert.equal(minigame.magic, 90);
  assert.equal(status.lastFtHoFAdvance.magicGate.ready, true);
});

test('panel minimize button collapses and restores the runtime UI', () => {
  const harness = createHarness();
  const findRole = (root, role) => {
    const queue = [root];
    while (queue.length) {
      const node = queue.shift();
      if (node.getAttribute && node.getAttribute('data-role') === role) return node;
      queue.push(...(node.children || []));
    }
    return null;
  };
  const toggle = findRole(harness.panel, 'v3-minimize');
  const section = findRole(harness.panel, 'v3-advanced');
  assert.ok(toggle);
  assert.ok(section);

  toggle.dispatchEvent({ type: 'click', stopPropagation() {} });
  assert.equal(harness.base.getAdvancedStatus().panelMinimized, true);
  assert.equal(section.style.display, 'none');
  assert.equal(toggle.textContent, '+');

  toggle.dispatchEvent({ type: 'click', stopPropagation() {} });
  assert.equal(harness.base.getAdvancedStatus().panelMinimized, false);
  assert.equal(section.style.display, '');
  assert.equal(toggle.textContent, '\u2212');
});

test('FtHoF source gate disables automatic casting when a required official step is missing', () => {
  const harness = createHarness();
  assert.equal(harness.base.getAdvancedStatus().runtimeAlgorithmCheck.verified, true);
  harness.game.Objects['Wizard tower'].minigame.castSpell = function () {
    // Deliberately missing the official Math.seedrandom() reset and spell-count increment.
    Math.seedrandom(Game.seed + '/' + M.spellsCastTotal);
    var failChance = 0.15;
    if (Math.random() < (1 - failChance)) return true;
    return false;
  };
  harness.base.predictFtHoF();
  const check = harness.base.getAdvancedStatus().runtimeAlgorithmCheck;
  assert.equal(check.verified, false);
  assert.equal(check.reason, 'source-fingerprint-mismatch');
  assert.equal(check.checks.castReset, false);
  assert.equal(check.checks.castIncrement, false);
});

test('a falsy cast return is accepted only when spell count and the new shimmer prove commitment', () => {
  const harness = createHarness({ spellsCastTotal: 27, castReturn: false });
  harness.game.buffs.Frenzy = {
    name: 'Frenzy', type: { name: 'frenzy' },
    time: 900, maxTime: 900, multCpS: 7, multClick: 1
  };
  harness.base.configure({ v3: { godzamok: { enabled: false } } });
  const before = harness.game.Objects['Wizard tower'].minigame.spellsCastTotal;
  const result = harness.base.castPredictedFtHoF();
  assert.equal(harness.calls.cast, 1);
  assert.equal(harness.game.Objects['Wizard tower'].minigame.spellsCastTotal, before + 1);
  assert.equal(result.ok, true);
  assert.equal(result.reason, 'fthof-combo-created');
});

test('manual FtHoF execution exceptions return a failure and always resume the base buyer', () => {
  const harness = createHarness({ spellsCastTotal: 27, castThrows: true });
  harness.game.buffs.Frenzy = {
    name: 'Frenzy', type: { name: 'frenzy' },
    time: 900, maxTime: 900, multCpS: 7, multClick: 1
  };
  harness.base.configure({ v3: { godzamok: { enabled: false } } });
  const startsBefore = harness.calls.baseStart;
  let result;
  assert.doesNotThrow(() => { result = harness.base.castPredictedFtHoF(); });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'fthof-transaction-exception');
  assert.equal(harness.runtime.state.comboPhase, 'idle');
  assert.equal(harness.runtime.state.criticalLock, false);
  assert.equal(harness.runtime.state.basePausedForTransaction, false);
  assert.ok(harness.calls.baseStart > startsBefore);
});

test('stalled zero-CPS bank buys the only growth candidate priced at the full bank', () => {
  const harness = createHarness({
    cookies: 100,
    cookiesPs: 0,
    buildingsOwned: 1000,
    buildings: [{
      name: 'Restart growth',
      amount: 1000,
      storedCps: 0,
      storedTotalCps: 0,
      getSumPrice(quantity) { return quantity === 1 ? 100 : Infinity; }
    }]
  });
  const { base, game, runtime, calls } = harness;
  base.configure({
    v3: {
      fthof: { autoCast: false },
      purchase: {
        fallbackAfterMs: 0,
        stallFallbackSeconds: 10,
        normalMaxSpendRatio: 0.30,
        bootstrapUntilBuildings: 300,
        maxActionsPerTick: 1
      }
    }
  });
  runtime.state.lastBuildingCount = game.BuildingsOwned;
  runtime.state.lastUpgradeCount = game.UpgradesOwned;
  runtime.state.lastPurchaseSeenAt = Date.now() - 20_000;
  runtime.runControlTick();

  assert.equal(calls.buysByName['Restart growth'], 1);
  assert.equal(game.ObjectsById[0].amount, 1001);
  assert.equal(game.cookies, 0);
  assert.ok(['stall-fallback', 'best-affordable'].includes(
    base.getAdvancedStatus().lastFastPurchase.reason));
});

test('Godzamok refuses to sell any building when the recovery journal cannot persist', () => {
  const saleSpecs = [
    { name: 'Farm', amount: 100, storedTotalCps: 100 },
    { name: 'Mine', amount: 100, storedTotalCps: 90 },
    { name: 'Factory', amount: 100, storedTotalCps: 80 },
    {
      name: 'Bank',
      amount: 100,
      storedCps: 0.01,
      storedTotalCps: 1,
      onSell({ game }) {
        game.computedMouseCps = 2;
        game.buffs.Devastation = {
          name: 'Devastation', type: { name: 'devastation' },
          time: 300, maxTime: 300, multCpS: 1, multClick: 1.5
        };
      }
    }
  ];
  const harness = createHarness({
    storageSetFailure: true,
    spellsCastTotal: 27,
    cookies: 1e9,
    cookiesPs: 1000,
    godzamokLevel: 1,
    buildings: saleSpecs
  });
  harness.game.buffs.Frenzy = {
    name: 'Frenzy', type: { name: 'frenzy' },
    time: 900, maxTime: 900, multCpS: 7, multClick: 1
  };
  const before = harness.game.ObjectsById.map(building => building.amount);
  const result = harness.base.castPredictedFtHoF();

  assert.equal(harness.calls.cast, 1, 'the safe FtHoF cast itself should still complete');
  assert.equal(harness.calls.sell, 0, 'no sale may happen before a durable journal exists');
  assert.deepEqual(harness.game.ObjectsById.map(building => building.amount), before);
  assert.equal(harness.base.getAdvancedStatus().recovery, null);
  assert.equal(result.ok, true);
  assert.equal(result.godzamok.ok, false);
});

test('recovery from another seed is detached and never buys in the new save', () => {
  const oldSeed = 'old-seed';
  const oldKey = `cps-optimizer-3.recovery.v1.${encodeURIComponent('cookie-clicker')}.` +
    encodeURIComponent(oldSeed);
  const oldRecovery = {
    version: 1,
    seed: oldSeed,
    buildings: [{ id: 0, name: 'Farm', sold: 50, targetAmount: 100 }],
    pantheonTransaction: null,
    attempts: 0
  };
  const harness = createHarness({
    seed: 'new-seed',
    storage: { [oldKey]: JSON.stringify(oldRecovery) },
    cookies: 1e9,
    buildings: [{ name: 'Farm', amount: 50, unitPrice: 1, storedTotalCps: 50 }]
  });
  harness.base.configure({ v3: { purchase: { enabled: false }, fthof: { autoCast: false } } });
  harness.runtime.state.recovery = clone(oldRecovery);
  harness.runtime.state.comboPhase = 'recovery';
  harness.runtime.state.basePausedForTransaction = true;
  harness.runtime.runControlTick();

  assert.equal(harness.calls.buy, 0);
  assert.equal(harness.game.ObjectsById[0].amount, 50);
  assert.equal(harness.base.getAdvancedStatus().recovery, null);
  assert.equal(harness.storage.get(oldKey), JSON.stringify(oldRecovery),
    'a new save must not delete another seed\'s recovery journal');
});

test('OnAscend blocks FtHoF casts, fast purchases and building recovery', () => {
  const transitionHarness = createHarness();
  const startsBeforeAscend = transitionHarness.calls.baseStart;
  transitionHarness.game.OnAscend = true;
  transitionHarness.runtime.runControlTick();
  assert.ok(transitionHarness.calls.baseStop >= 1,
    'the legacy purchase interval must be stopped when ascension begins');
  assert.equal(transitionHarness.runtime.state.basePausedForTransaction, true);
  transitionHarness.game.OnAscend = false;
  transitionHarness.runtime.runControlTick();
  assert.ok(transitionHarness.calls.baseStart > startsBeforeAscend,
    'the legacy purchase interval should resume after the new run is mutable');

  const castHarness = createHarness({
    onAscend: true,
    spellsCastTotal: 27,
    buffs: {
      Frenzy: {
        name: 'Frenzy', type: { name: 'frenzy' },
        time: 900, maxTime: 900, multCpS: 7, multClick: 1
      }
    }
  });
  castHarness.runtime.runControlTick();
  castHarness.base.castPredictedFtHoF();
  assert.equal(castHarness.calls.cast, 0, 'auto-cast must be inert while ascending');

  const purchaseHarness = createHarness({
    onAscend: true,
    cookies: 100,
    cookiesPs: 0,
    buildingsOwned: 1000,
    buildings: [{
      name: 'Restart growth', amount: 1000, storedCps: 0, storedTotalCps: 0,
      getSumPrice(quantity) { return quantity === 1 ? 100 : Infinity; }
    }]
  });
  purchaseHarness.base.configure({ v3: { fthof: { autoCast: false } } });
  purchaseHarness.runtime.state.lastBuildingCount = purchaseHarness.game.BuildingsOwned;
  purchaseHarness.runtime.state.lastUpgradeCount = purchaseHarness.game.UpgradesOwned;
  purchaseHarness.runtime.state.lastPurchaseSeenAt = Date.now() - 20_000;
  purchaseHarness.runtime.runControlTick();
  assert.equal(purchaseHarness.calls.buy, 0, 'fast purchase must be inert while ascending');

  const recoveryHarness = createHarness({
    onAscend: true,
    cookies: 1000,
    buildings: [{ name: 'Farm', amount: 50, unitPrice: 1, storedTotalCps: 50 }]
  });
  recoveryHarness.runtime.state.recovery = {
    version: 1,
    seed: recoveryHarness.game.seed,
    buildings: [{ id: 0, name: 'Farm', sold: 50, targetAmount: 100 }],
    pantheonTransaction: null,
    attempts: 0
  };
  recoveryHarness.runtime.state.comboPhase = 'recovery';
  recoveryHarness.runtime.runControlTick();
  recoveryHarness.base.recoverComboBuildings();
  assert.equal(recoveryHarness.calls.buy, 0, 'recovery must not spend cookies while ascending');
  assert.equal(recoveryHarness.game.ObjectsById[0].amount, 50);
});

test('destroy restores every wrapped Base API and removes all runtime-owned surface', () => {
  const harness = createHarness();
  const wrappedStart = harness.base.start;
  assert.notStrictEqual(wrappedStart, harness.originalApi.start);
  assert.ok(harness.context.document.getElementById('cps-optimizer-v3-panel'));

  harness.runtime.destroy();

  for (const [name, fn] of Object.entries(harness.originalApi)) {
    assert.strictEqual(harness.base[name], fn, `${name} must be restored by identity`);
  }
  assert.equal(harness.base.__runtime3, undefined);
  assert.equal(harness.base.getAdvancedStatus, undefined);
  assert.equal(harness.base.predictFtHoF, undefined);
  assert.equal(harness.base.castPredictedFtHoF, undefined);
  assert.equal(harness.context.document.getElementById('cps-optimizer-v3-panel'), null);
  assert.equal(harness.base.start(), 'base-start');
});

test('Base.once is blocked during a critical section or recovery debt', () => {
  const harness = createHarness();
  harness.runtime.state.criticalLock = true;
  harness.runtime.state.lockReason = 'test-critical';
  harness.base.once();
  assert.equal(harness.calls.baseOnce, 0, 'critical lock must block legacy once() buying');

  harness.runtime.state.criticalLock = false;
  harness.runtime.state.recovery = {
    version: 1,
    seed: harness.game.seed,
    buildings: [],
    pantheonTransaction: { restored: false },
    attempts: 0
  };
  harness.base.once();
  assert.equal(harness.calls.baseOnce, 0, 'recovery debt must block legacy once() buying');

  harness.runtime.state.recovery = null;
  assert.equal(harness.base.once(), 'base-once');
  assert.equal(harness.calls.baseOnce, 1);
});

test('temporary Godzamok slot restores its occupant once after the burst window', () => {
  const { harness, result, bank } = startTemporaryPantheonBurst();
  const { pantheon, calls, runtime, base, storage } = harness;

  assert.equal(result.ok, true);
  assert.equal(result.godzamok.ok, true);
  assert.equal(result.godzamok.reason, 'godzamok-click-burst-active');
  assert.equal(bank.amount, 50);
  assert.equal(pantheon.slot[0], pantheon.godzamok.id);
  assert.equal(pantheon.godzamok.slot, 0);
  assert.equal(pantheon.occupant.slot, -1);
  assert.equal(pantheon.swaps, 2);
  assert.equal(calls.pantheonUseSwap, 1);
  assert.ok(base.getAdvancedStatus().recovery);

  runtime.state.comboEndsAt = Date.now() - 1;
  runtime.runControlTick();

  assert.equal(bank.amount, 100);
  assert.equal(pantheon.slot[0], pantheon.occupant.id);
  assert.equal(pantheon.occupant.slot, 0);
  assert.equal(pantheon.godzamok.slot, -1);
  assert.equal(pantheon.swaps, 1, 'slot and restore should consume exactly two swaps');
  assert.equal(calls.pantheonUseSwap, 2);
  assert.equal(base.getAdvancedStatus().recovery, null);
  assert.equal(storage.size, 0);

  runtime.runControlTick();
  runtime.runControlTick();
  assert.equal(calls.pantheonUseSwap, 2,
    'idempotent recovery ticks must not spend another worship swap');
  assert.equal(pantheon.slot[0], pantheon.occupant.id);
});

test('a building.sell exception after mutation immediately restores buildings and Pantheon', () => {
  const { harness, result, bank } = startTemporaryPantheonBurst({
    onSell(context) {
      applyVerifiedGodzamokSale(context);
      throw new Error('simulated sell failure after mutation');
    }
  });

  assert.equal(result.ok, true, 'the FtHoF cast remains committed');
  assert.equal(result.godzamok.ok, false);
  assert.equal(result.godzamok.reason, 'building-sale-exception');
  assert.equal(harness.calls.sell, 1);
  assert.equal(bank.amount, 100);
  assert.ok(harness.calls.buy >= 1, 'the sold quantity must be synchronously repurchased');
  assert.equal(harness.pantheon.slot[0], harness.pantheon.occupant.id);
  assert.equal(harness.pantheon.swaps, 1);
  assert.equal(harness.calls.pantheonUseSwap, 2);
  assert.equal(harness.base.getAdvancedStatus().recovery, null);
  assert.equal(harness.storage.size, 0, 'completed rollback must clear its durable debt');
});

test('a failed post-sale journal update immediately rolls back buildings and Pantheon', () => {
  let failedPostSaleWrite = false;
  const { harness, result, bank } = startTemporaryPantheonBurst({
    storageSetFailure({ value }) {
      const journal = JSON.parse(value);
      const containsSale = journal.phase === 'selling' &&
        journal.buildings.some(entry => entry.sold > 0);
      if (!failedPostSaleWrite && containsSale) {
        failedPostSaleWrite = true;
        return true;
      }
      return false;
    }
  });

  assert.equal(failedPostSaleWrite, true, 'the injected failure must hit the post-sale write');
  assert.equal(result.ok, true, 'the FtHoF cast remains committed');
  assert.equal(result.godzamok.ok, false);
  assert.equal(result.godzamok.reason, 'recovery-journal-update-failed-after-sale');
  assert.equal(harness.calls.sell, 1);
  assert.equal(bank.amount, 100);
  assert.ok(harness.calls.buy >= 1);
  assert.equal(harness.pantheon.slot[0], harness.pantheon.occupant.id);
  assert.equal(harness.pantheon.swaps, 1);
  assert.equal(harness.calls.pantheonUseSwap, 2);
  assert.equal(harness.base.getAdvancedStatus().recovery, null);
  assert.equal(harness.storage.size, 0);
});

test('stop during an active Godzamok burst synchronously repurchases and restores Pantheon', () => {
  const { harness, result, bank } = startTemporaryPantheonBurst();
  assert.equal(result.godzamok.ok, true);
  assert.equal(bank.amount, 50);
  assert.equal(harness.pantheon.slot[0], harness.pantheon.godzamok.id);

  const stopped = harness.base.stop();

  assert.equal(stopped.running, false);
  assert.ok(stopped.stopRecovery && stopped.stopRecovery.ok,
    'stop should report a completed synchronous recovery');
  assert.equal(bank.amount, 100);
  assert.equal(harness.pantheon.slot[0], harness.pantheon.occupant.id);
  assert.equal(harness.pantheon.occupant.slot, 0);
  assert.equal(harness.pantheon.godzamok.slot, -1);
  assert.equal(harness.pantheon.swaps, 1);
  assert.equal(harness.calls.pantheonUseSwap, 2);
  assert.equal(harness.base.getAdvancedStatus().recovery, null);
  assert.equal(harness.storage.size, 0);

  harness.base.stop();
  assert.equal(harness.calls.pantheonUseSwap, 2,
    'repeated stop without debt must not spend another swap');
});

function createMegaComboHarness(overrides = {}) {
  const buildingSpecial = {
    name: 'Building special', type: { name: 'building buff' },
    time: 900, maxTime: 900, multCpS: 10, multClick: 1
  };
  const harness = createHarness({
    onAscend: true,
    seed: 'nmoqq',
    spellsCastTotal: 26,
    wizardAmount: 694,
    wizardLevel: 1,
    wizardUnitPrice: 10,
    wizardReverseUnitPrice: 2.5,
    wizardSellMultiplier: 0.25,
    wizardStoredTotalCps: 694,
    magic: 112,
    magicM: 112,
    dynamicMagicCosts: true,
    castEffects: ['frenzy', 'click frenzy'],
    cookies: 200_000,
    cookiesPs: 100,
    godzamokLevel: 1,
    simulateGodzamokOnSale: true,
    buffs: { 'Building special': buildingSpecial },
    ...overrides
  });
  harness.base.configure({
    v3: {
      purchase: { enabled: false },
      fthof: {
        autoCast: true,
        autoAdvance: true,
        dualCast: {
          enabled: true,
          tailLeadSeconds: 11.5,
          minimumOverlapSeconds: 4
        }
      },
      godzamok: {
        enabled: true,
        optionalCombinedSales: true,
        protectTopCpsBuildings: 3,
        targetCombinedSellQuantity: 600,
        maxCombinedSellQuantity: 1000,
        minimumPostSaleClickGainRatio: 1.25
      }
    }
  });
  harness.game.OnAscend = false;
  return harness;
}

function runMegaComboToTail(harness) {
  harness.runtime.runControlTick();
  assert.equal(harness.runtime.state.comboPhase, 'dualcast-waiting-tail');
  assert.equal(harness.calls.fthofCast, 1);
  harness.game.buffs['Building special'].time = 300;
  harness.game.buffs.Frenzy.time = 300;
  harness.runtime.runControlTick();
}

test('armed dual-cast pair freezes a refund-aware full-repurchase bank reserve', () => {
  const harness = createMegaComboHarness({
    buffs: {},
    cookies: 50_000
  });
  harness.runtime.runControlTick();

  let status = harness.base.getAdvancedStatus();
  assert.equal(status.queuePlan.action, 'hold');
  assert.equal(status.queuePlan.first.name, 'Frenzy');
  assert.equal(status.queuePlan.second.name, 'Click Frenzy');
  assert.equal(status.comboReserve.towerPlan.wizardTowersToSell, 613);
  assert.equal(status.comboReserve.towerPlan.targetWizardTowersAfterSell, 81);
  assert.equal(status.comboReserve.salePlan.grossBuyback, 6743);
  assert.equal(status.comboReserve.salePlan.guaranteedRefund, 919);
  assert.equal(status.comboReserve.salePlan.emergencyReserve, 60_000);
  assert.equal(status.comboReserve.requiredPreSaleBank, 66_161.15);
  assert.ok(Math.abs(status.comboReserve.shortfall - 16_161.15) < 1e-8);
  assert.equal(status.comboReserve.ready, false);
  assert.equal(harness.baseConfig.reserveCookiesMode, 'custom');
  assert.equal(harness.baseConfig.customReserveCookies, 66_161.15);
  assert.equal(harness.calls.buy, 0);

  harness.game.cookies = 66_161.15;
  harness.runtime.runControlTick();
  status = harness.base.getAdvancedStatus();
  assert.equal(status.comboReserve.ready, true);
  assert.equal(status.comboReserve.shortfall, 0);
  assert.equal(harness.calls.buy, 0, 'an armed pair must not spend its recovery reserve');
});

test('grand combo executes journal, sale, magic recompute, spawn, rebuild, then pop in order', () => {
  const harness = createMegaComboHarness();
  runMegaComboToTail(harness);

  const status = harness.base.getAdvancedStatus();
  const wizard = harness.game.Objects['Wizard tower'];
  assert.equal(status.comboPhase, 'godzamok-clicking');
  assert.equal(harness.calls.fthofCast, 2);
  assert.equal(wizard.amount, 694);
  assert.equal(harness.game.Objects['Wizard tower'].minigame.magicM, 45);
  assert.equal(harness.game.hasBuff('Devastation').multClick, 7.13);
  assert.ok(harness.game.hasBuff('Click frenzy'));
  assert.ok(status.recovery, 'journal remains until the verified click window ends');
  assert.equal(status.recovery.phase, 'burst');
  assert.equal(status.recovery.buildings[0].sold, 0,
    'buildings are fully rebuilt before the second shimmer is popped');

  const firstJournal = harness.trace.findIndex(item => item.startsWith('journal:prepared:'));
  const firstSale = harness.trace.findIndex(item => item.startsWith('sell:Wizard tower:'));
  const magicRecompute = harness.trace.indexOf('computeMagicM');
  const secondCast = harness.trace.indexOf('cast:2');
  const rebuild = harness.trace.findIndex(item => item.startsWith('buy:Wizard tower:'));
  const secondPop = harness.trace.indexOf('pop:click frenzy');
  assert.ok(firstJournal >= 0 && firstJournal < firstSale);
  assert.ok(firstSale < magicRecompute);
  assert.ok(magicRecompute < secondCast);
  assert.ok(secondCast < rebuild);
  assert.ok(rebuild < secondPop);
  const popSnapshot = harness.popSnapshots.find(item => item.effect === 'click frenzy');
  assert.equal(popSnapshot.wizardAmount, 694);
  assert.equal(popSnapshot.recoveryPhase, 'rebuilt-before-pop');

  harness.runtime.state.comboEndsAt = Date.now() - 1;
  harness.runtime.runControlTick();
  const completed = harness.base.getAdvancedStatus();
  assert.equal(completed.recovery, null);
  assert.equal(completed.comboPhase, 'idle');
  assert.equal(completed.megaComboPlan, null);
  assert.equal(completed.lastMegaComboResult.recovered, true);
  assert.notEqual(harness.baseConfig.reserveCookiesMode, 'custom');
});

test('second FtHoF exception after selling immediately rolls back and never pops the finisher', () => {
  const harness = createMegaComboHarness({ castThrowsAt: 2 });
  runMegaComboToTail(harness);

  const status = harness.base.getAdvancedStatus();
  assert.ok(harness.calls.sell > 0);
  assert.equal(harness.game.Objects['Wizard tower'].amount, 694);
  assert.equal(harness.trace.includes('pop:click frenzy'), false);
  assert.equal(harness.game.hasBuff('Click frenzy'), 0);
  assert.equal(status.recovery, null);
  assert.equal(status.comboPhase, 'idle');
  assert.equal(status.megaComboPlan, null);
  assert.equal(status.heldSecondShimmer, null);
  assert.equal(status.lastMegaComboResult.ok, false);
  assert.equal(status.lastMegaComboResult.reason, 'fthof-cast-exception');
});

test('a second-cast exception after shimmer spawn neutralizes the orphan before rollback', () => {
  const harness = createMegaComboHarness({ castThrowsAfterSpawnAt: 2 });
  runMegaComboToTail(harness);
  const status = harness.base.getAdvancedStatus();
  const secondShimmer = harness.game.shimmers.find(shimmer => shimmer.id === 'spell-2');
  assert.ok(secondShimmer);
  assert.equal(secondShimmer.life, 0);
  assert.equal(harness.trace.includes('pop:click frenzy'), false);
  assert.equal(harness.game.Objects['Wizard tower'].amount, 694);
  assert.equal(status.recovery, null);
  assert.equal(status.lastMegaComboResult.reason, 'fthof-cast-exception-after-commit');
});

test('failed buyback neutralizes the held finisher and keeps durable recovery debt', () => {
  const harness = createMegaComboHarness({ wizardBuySucceeds: false });
  runMegaComboToTail(harness);

  const status = harness.base.getAdvancedStatus();
  assert.equal(harness.trace.includes('cast:2'), true);
  assert.equal(harness.trace.includes('pop:click frenzy'), false);
  assert.equal(harness.game.hasBuff('Click frenzy'), 0);
  assert.equal(harness.game.Objects['Wizard tower'].amount, 81);
  assert.ok(status.recovery);
  assert.equal(status.comboPhase, 'recovery');
  assert.equal(status.recovery.buildings[0].sold, 613);
  assert.equal(status.heldSecondShimmer, null);
  assert.equal(status.lastMegaComboResult.ok, false);
  assert.ok(harness.storage.size > 0, 'the recovery journal must survive an incomplete buyback');
});

test('armed pair waits until live magic can fund both casts through a tower sale', () => {
  const harness = createMegaComboHarness({ magic: 76, magicM: 112 });
  harness.runtime.runControlTick();
  const status = harness.base.getAdvancedStatus();
  assert.equal(harness.calls.fthofCast, 0);
  assert.equal(status.comboPhase, 'idle');
  assert.equal(status.comboReserve.ready, false);
  assert.equal(status.comboReserve.reason, 'waiting-for-dual-cast-magic');
});

test('all mega-combo off switches block start and abort a waiting pair before sales', () => {
  for (const toggle of ['autoCast', 'dualCast', 'godzamok']) {
    const blocked = createMegaComboHarness();
    if (toggle === 'autoCast') blocked.base.configure({ v3: { fthof: { autoCast: false } } });
    if (toggle === 'dualCast') blocked.base.configure({ v3: { fthof: { dualCast: { enabled: false } } } });
    if (toggle === 'godzamok') blocked.base.configure({ v3: { godzamok: { enabled: false } } });
    blocked.runtime.runControlTick();
    assert.equal(blocked.calls.fthofCast, 0, `${toggle} off must block the first cast`);
    assert.equal(blocked.calls.sell, 0);

    const waiting = createMegaComboHarness();
    waiting.runtime.runControlTick();
    assert.equal(waiting.runtime.state.comboPhase, 'dualcast-waiting-tail');
    if (toggle === 'autoCast') waiting.base.configure({ v3: { fthof: { autoCast: false } } });
    if (toggle === 'dualCast') waiting.base.configure({ v3: { fthof: { dualCast: { enabled: false } } } });
    if (toggle === 'godzamok') waiting.base.configure({ v3: { godzamok: { enabled: false } } });
    waiting.runtime.runControlTick();
    assert.equal(waiting.runtime.state.comboPhase, 'idle', `${toggle} off must abort waiting`);
    assert.equal(waiting.calls.fthofCast, 1);
    assert.equal(waiting.calls.sell, 0);
  }
});

test('structurally impossible mandatory tower sale never locks normal purchasing', () => {
  const harness = createMegaComboHarness({ buffs: {} });
  harness.base.configure({
    v3: { godzamok: { maxCombinedSellQuantity: 600 } }
  });
  harness.runtime.runControlTick();
  const status = harness.base.getAdvancedStatus();
  assert.equal(status.comboReserve.active, false);
  assert.equal(status.comboReserve.ready, false);
  assert.equal(status.comboReserve.reason, 'mandatory-sales-exceed-cap');
  assert.equal(status.comboReserve.requiredPreSaleBank, 0);
  assert.equal(status.comboReserve.holdBuildings, false);
  assert.notEqual(harness.baseConfig.reserveCookiesMode, 'custom');
});

let failures = 0;
tests.forEach(({ name, fn }, index) => {
  try {
    fn();
    process.stdout.write(`ok ${index + 1} - ${name}\n`);
  } catch (error) {
    failures += 1;
    process.stdout.write(`not ok ${index + 1} - ${name}\n`);
    process.stdout.write(`${error && error.stack ? error.stack : error}\n`);
  }
});
process.stdout.write(`1..${tests.length}\n`);
if (failures) process.exitCode = 1;
