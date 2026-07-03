"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const TOP_LEVEL_KEYS = [
  "economyState",
  "bankReserveState",
  "buildingState",
  "upgradeState",
  "achievementMilkState",
  "buffState",
  "shimmerState",
  "grandmapocalypseState",
  "pantheonState",
  "grimoireState",
  "gardenState",
  "stockMarketState",
  "dragonState",
  "sugarLumpState",
  "seasonState",
  "ascensionState",
  "priceModifierState",
  "automationState",
  "comboOrchestrationState",
  "candidateState",
  "environmentState"
];

function loadRuntime(Game) {
  const source = fs.readFileSync(path.join(__dirname, "cookie-clicker-v2.user.js"), "utf8");
  const context = {
    console,
    Game,
    Date,
    setInterval() { return 1; },
    clearInterval() {},
    document: {
      readyState: "loading",
      body: null,
      addEventListener() {},
      getElementById() { return null; },
      createElement() {
        return {
          style: {},
          setAttribute() {},
          appendChild() {},
          addEventListener() {},
          querySelector() { return null; },
          scrollIntoView() {}
        };
      },
      querySelector() { return null; }
    }
  };
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: "cookie-clicker-v2.user.js" });
  return context.CookieClickerV2Runtime;
}

function loadRuntimeWithReadyTimer(Game) {
  const source = fs.readFileSync(path.join(__dirname, "cookie-clicker-v2.user.js"), "utf8");
  let fakeNow = 0;
  let intervalCallback = null;
  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [fakeNow]));
    }

    static now() {
      return fakeNow;
    }
  }
  const context = {
    console,
    Game,
    Date: FakeDate,
    setInterval(callback) {
      intervalCallback = callback;
      return 99;
    },
    clearInterval() {},
    document: {
      readyState: "complete",
      body: {
        appendChild() {}
      },
      addEventListener() {},
      getElementById() { return null; },
      createElement() {
        return {
          style: {},
          setAttribute() {},
          appendChild() {},
          addEventListener() {},
          querySelector() { return null; },
          scrollIntoView() {}
        };
      },
      querySelector() { return null; }
    }
  };
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: "cookie-clicker-v2.user.js" });
  return {
    runtime: context.CookieClickerV2Runtime,
    advanceTo(ms) {
      fakeNow = ms;
      intervalCallback();
    }
  };
}

function createBuilding(id, name, overrides = {}) {
  const building = {
    id,
    name,
    amount: overrides.amount == null ? 1 + id : overrides.amount,
    level: overrides.level == null ? 0 : overrides.level,
    price: overrides.price == null ? 100 * (id + 1) : overrides.price,
    storedCps: overrides.storedCps == null ? id + 1 : overrides.storedCps,
    getPrice() { return this.price; },
    getSumPrice(amount) { return this.price * amount; },
    sellPrice(amount) { return this.price * 0.25 * amount; },
    cps() { return this.storedCps; },
    buy() {
      this.amount += 1;
      return true;
    }
  };
  return Object.assign(building, overrides);
}

function createReadyGame() {
  const names = [
    "Cursor",
    "Grandma",
    "Farm",
    "Mine",
    "Factory",
    "Bank",
    "Temple",
    "Wizard tower",
    "Shipment",
    "Alchemy lab",
    "Portal",
    "Time machine",
    "Antimatter condenser",
    "Prism",
    "Chancemaker",
    "Fractal engine",
    "Javascript console",
    "Idleverse",
    "Cortex baker",
    "You"
  ];
  const ObjectsById = names.map((name, id) => createBuilding(id, name));
  const Objects = {};
  ObjectsById.forEach((building) => {
    Objects[building.name] = building;
  });
  const owned = { id: 1, name: "Cursor upgrade", pool: "", bought: 1, unlocked: 1, getPrice() { return 10; } };
  const affordable = { id: 2, name: "Kitten helpers", pool: "", bought: 0, unlocked: 1, canBuy() { return true; }, getPrice() { return 100; } };
  const unaffordable = { id: 3, name: "Lucky day", pool: "", bought: 0, unlocked: 1, canBuy() { return false; }, getPrice() { return 999999; } };
  return {
    ready: true,
    version: "test",
    fps: 30,
    cookies: 1000000,
    cookiesPs: 100,
    computedMouseCps: 5,
    mouseCps: 4,
    cookiesEarned: 2000,
    cookiesReset: 100,
    ObjectsById,
    Objects,
    UpgradesById: [owned, affordable, unaffordable],
    UpgradesInStore: [affordable, unaffordable],
    AchievementsById: [
      { id: 1, name: "Wake and bake", won: 1, hide: 0 },
      { id: 2, name: "Secret", won: 1, hide: 3 }
    ],
    buffs: {
      Frenzy: { name: "Frenzy", multCpS: 7, time: 300, maxTime: 600 },
      Click: { name: "Click Frenzy", multClick: 777, time: 90, maxTime: 120 }
    },
    shimmers: [{ id: "golden-1", type: "golden", life: 120, dur: 300, x: 10, y: 20 }],
    wrinklers: [{ phase: 1, sucked: 50, hp: 10, type: 0, x: 1, y: 2 }],
    getWrinklersMax() { return 10; },
    Has() { return false; },
    dragonLevel: 1,
    dragonAura: "Radiant Appetite",
    dragonAura2: "",
    lumps: 2,
    lumpsTotal: 3,
    canLumps() { return true; },
    season: "",
    resets: 1,
    prestige: 10,
    heavenlyChips: 5,
    heavenlyChipsSpent: 1,
    HowMuchPrestige() { return 12; },
    mods: {},
    seed: "seed"
  };
}

{
  const runtime = loadRuntime(undefined);
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.environmentState.captureError, "Game object is not available");
}

{
  const runtime = loadRuntime({ ready: false });
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.environmentState.captureError, "Game is not ready");
}

{
  const runtime = loadRuntime(createReadyGame());
  const state = runtime.captureGameStateV2();
  assert.deepStrictEqual(Object.keys(state), TOP_LEVEL_KEYS);
  assert.strictEqual(state.buildingState.buildingCounts.length, 20);
  assert.strictEqual(state.buildingState.buildingPrices.length, 20);
  assert.strictEqual(state.upgradeState.ownedUpgrades.length, 1);
  assert.strictEqual(state.upgradeState.storeUpgrades.length, 2);
  assert.strictEqual(state.upgradeState.affordableStoreUpgrades.length, 1);
  assert.strictEqual(state.upgradeState.visibleButUnaffordableUpgrades.length, 1);
  assert(state.buffState.buffs.some((buff) => buff.name === "Frenzy"));
  assert(state.buffState.buffs.some((buff) => buff.name === "Click Frenzy"));
  assert.strictEqual(state.shimmerState.goldenCookiesOnScreen, 1);
  assert.strictEqual(state.gardenState.unlocked, false);
  assert.strictEqual(state.stockMarketState.unlocked, false);
  assert.strictEqual(state.pantheonState.unlocked, false);
  assert.strictEqual(state.grimoireState.unlocked, false);
  assert(state.environmentState.runtimeCapabilities);
  assert.strictEqual(state.environmentState.runtimeCapabilities.canAccessGameObject, true);
}

{
  const game = createReadyGame();
  const tower = game.Objects["Wizard tower"];
  const fthof = { name: "Force the Hand of Fate" };
  tower.minigame = {
    magic: 42,
    magicM: 100,
    magicPS: 0.5,
    spells: { "hand of fate": fthof },
    getSpellCost(spell) {
      return spell === fthof ? 60 : null;
    },
    getFailChance(spell) {
      return spell === fthof ? 0.15 : null;
    },
    spellsCastTotal: 17,
    spellsCast: 3,
    lastSpell: "hand of fate",
    lastOutcome: "Lucky",
    lastBackfire: false
  };
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.grimoireState.currentMagic, 42);
  assert.strictEqual(state.grimoireState.maxMagic, 100);
  assert.strictEqual(state.grimoireState.spellCosts.forceTheHandOfFate, 60);
  assert.strictEqual(state.grimoireState.fthofFailChance, 0.15);
  assert.strictEqual(state.grimoireState.castHistory.totalSpellsCast, 17);
  assert.strictEqual(state.grimoireState.predictedSpellOutcomes.confidence, "unknown");
  assert.strictEqual(state.environmentState.seed, "seed");
}

{
  const game = createReadyGame();
  game.ready = 1;
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.environmentState.captureError, null);
  assert.strictEqual(state.buildingState.buildingCounts.length, 20);
  assert.strictEqual(state.environmentState.runtimeCapabilities.canAccessGameObject, true);
}

{
  const game = createReadyGame();
  delete game.ready;
  assert(game.ObjectsById.length >= 20);
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.environmentState.captureError, null);
  assert.strictEqual(state.buildingState.buildingCounts.length, 20);
}

{
  const runtime = loadRuntime({ ready: 0, ObjectsById: [] });
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.environmentState.captureError, "Game is not ready");
}

{
  const game = createReadyGame();
  game.cookiesPs = 700;
  game.buffs = {
    Frenzy: { name: "Frenzy", multCpS: 7, time: 300, maxTime: 600 }
  };
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert.strictEqual(state.economyState.liveCps, 700);
  assert.notStrictEqual(state.economyState.liveCps, 4900);
}

{
  const game = createReadyGame();
  game.ObjectsById.forEach((building) => {
    building.storedCps = 0;
  });
  game.cookiesPs = 100;
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert(
    state.environmentState.captureWarnings.includes("baseCps_fallback_to_Game.cookiesPs")
  );
}

{
  const game = createReadyGame();
  const runtime = loadRuntime(game);
  const state = runtime.captureGameStateV2();
  assert(
    state.environmentState.captureWarnings.includes("rawCps_estimated_from_buildings") ||
    state.environmentState.captureWarnings.includes("rawCps_fallback_to_Game.cookiesPs")
  );
}

{
  const { runtime, advanceTo } = loadRuntimeWithReadyTimer(undefined);
  advanceTo(31000);
  const status = runtime.getRuntimeStatus();
  assert.strictEqual(status.status, "error");
  assert.strictEqual(status.lastError, "Cookie Clicker Game object not ready after 30 seconds");
  assert(
    runtime.logs.some((entry) => entry.level === "error" && entry.message === "Cookie Clicker Game object not ready after 30 seconds")
  );
}

console.log("runtime-capture tests passed");
