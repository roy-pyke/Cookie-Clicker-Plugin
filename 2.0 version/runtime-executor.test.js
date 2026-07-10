"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function loadRuntime(Game) {
  const source = fs.readFileSync(path.join(__dirname, "cookie-clicker-v2.user.js"), "utf8");
  const context = {
    console,
    Game,
    Date,
    __COOKIE_CLICKER_V2_TEST__: true,
    MouseEvent: function MouseEvent(type) { this.type = type; },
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
          scrollIntoView() {},
          click() {}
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

function createBuilding(id, name, game, overrides = {}) {
  return Object.assign({
    id,
    name,
    amount: 0,
    level: 0,
    price: 100,
    storedCps: 1,
    getPrice() { return this.price; },
    getSumPrice(amount) { return this.price * amount; },
    sellPrice(amount) { return this.price * 0.25 * amount; },
    cps() { return this.storedCps; },
    buy() {
      if (game.cookies < this.price) return false;
      game.cookies -= this.price;
      this.amount += 1;
      this.buyCalled = (this.buyCalled || 0) + 1;
      return true;
    },
    sell(amount = 1) {
      if (this.amount < amount) return false;
      this.amount -= amount;
      game.cookies += this.sellPrice(amount);
      this.sellCalled = (this.sellCalled || 0) + 1;
      return true;
    }
  }, overrides);
}

function createGame() {
  const game = {
    ready: true,
    version: "test",
    fps: 30,
    cookies: 1000,
    cookiesPs: 0,
    computedMouseCps: 1,
    ObjectsById: [],
    Objects: {},
    UpgradesById: [],
    UpgradesInStore: [],
    AchievementsById: [],
    buffs: {},
    shimmers: [],
    wrinklers: [],
    getWrinklersMax() { return 10; },
    Has() { return false; },
    buyMode: 1,
    mods: {}
  };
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
  game.ObjectsById = names.map((name, id) => createBuilding(id, name, game));
  game.ObjectsById.forEach((building) => {
    game.Objects[building.name] = building;
  });
  return game;
}

function buildingCandidate(overrides = {}) {
  return Object.assign({
    id: "building:0:buy1",
    action: "buy_building",
    target: { buildingId: 0, buyAmount: 1 },
    cost: 100,
    riskFlags: []
  }, overrides);
}

function bulkBuildingCandidate(overrides = {}) {
  return Object.assign({
    id: "building:0:buy10",
    action: "buy_building",
    target: { buildingId: 0, buyAmount: 10 },
    candidateKind: "buy10",
    cost: 1000,
    confidence: "high",
    riskFlags: []
  }, overrides);
}

function upgradeCandidate(overrides = {}) {
  return Object.assign({
    id: "upgrade:0",
    action: "buy_upgrade",
    target: { id: 0, name: "Plain upgrade" },
    cost: 100,
    confidence: "parsed",
    riskFlags: []
  }, overrides);
}

function fthofCandidate(overrides = {}) {
  return Object.assign({
    id: "combo:cast:fthof",
    action: "cast_spell",
    target: {
      spellKey: "forceTheHandOfFate",
      spellGameKey: "hand of fate",
      spellDisplayName: "Force the Hand of Fate",
      predictedOutcome: "Click Frenzy",
      predictedBackfire: false,
      predictionConfidence: "exact"
    },
    confidence: "exact",
    riskFlags: []
  }, overrides);
}

function godzamokCandidate(overrides = {}) {
  return Object.assign({
    id: "combo:godzamok:sell-plan",
    action: "sell_buildings_for_godzamok",
    target: {
      sellPlan: [{ buildingId: 2, buildingName: "Farm", amount: 5 }],
      sellPlanDetails: [{ buildingId: 2, buildingName: "Farm", amount: 5, protected: false }],
      rebuildAfter: true,
      clickBurstDurationSeconds: 1,
      startClickBurst: false
    },
    confidence: "high",
    riskFlags: []
  }, overrides);
}

function wizardTowerDualCastCandidate(overrides = {}) {
  return Object.assign({
    id: "combo:sell-wizard-towers-for-dualcast",
    action: "sell_wizard_towers_for_dualcast",
    target: {
      buildingId: 7,
      buildingName: "Wizard tower",
      sellAmount: 3,
      targetCountAfterSell: 7,
      restoreAfter: true
    },
    confidence: "exact",
    riskFlags: []
  }, overrides);
}

async function run() {
  {
    const game = createGame();
    const runtime = loadRuntime(game);
    assert.strictEqual(runtime.config.allowBulkBuildingBuyExecution, false);
    const state = runtime.captureGameStateV2();
    const before = game.cookies;
    const result = await runtime.ActionExecutor.execute(buildingCandidate(), state, null, runtime.config);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.dryRun, true);
    assert.strictEqual(game.cookies, before);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const beforeAmount = game.ObjectsById[0].amount;
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate(), state, null, runtime.config);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.dryRun, true);
    assert.strictEqual(game.ObjectsById[0].amount, beforeAmount);
    assert.strictEqual(game.ObjectsById[0].buyCalled, undefined);
    const ledger = runtime.getActionLedger();
    assert.strictEqual(ledger[0].candidateSummary.isBulkBuildingBuy, true);
    assert.strictEqual(ledger[0].candidateSummary.realExecutionBlockedReason, "bulk_buy_not_enabled");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    runtime.config.allowBulkBuildingBuyExecution = true;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate(), state, null, runtime.config);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "bulk_buy_not_enabled");
    assert.strictEqual(game.ObjectsById[0].amount, 0);
    assert.strictEqual(game.ObjectsById[0].buyCalled, undefined);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const beforeAmount = game.ObjectsById[0].amount;
    const beforeBuyMode = game.buyMode;
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate(), state, null, runtime.config);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.method, "blocked");
    assert.strictEqual(result.blockedReason, "bulk_buy_not_enabled");
    assert.strictEqual(game.ObjectsById[0].amount, beforeAmount);
    assert.strictEqual(game.ObjectsById[0].buyCalled, undefined);
    assert.strictEqual(game.buyMode, beforeBuyMode);
    const ledger = runtime.getActionLedger();
    assert.strictEqual(ledger[0].execution.blockedReason, "bulk_buy_not_enabled");
    assert.strictEqual(ledger[0].candidateSummary.isBulkBuildingBuy, true);
    assert.strictEqual(ledger[0].candidateSummary.realExecutionBlockedReason, "bulk_buy_not_enabled");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const beforeAmount = game.ObjectsById[0].amount;
    const result = await runtime.ActionExecutor.execute(buildingCandidate(), state, null, {
      dryRun: false,
      autoPurchaseEnabled: true,
      neverSpendBelowHardReserve: false
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.method, "game_api");
    assert.strictEqual(game.ObjectsById[0].buyCalled, 1);
    assert.strictEqual(game.ObjectsById[0].amount, beforeAmount + 1);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(buildingCandidate({ id: "building:0", target: { buildingId: 0 }, cost: 100 }), state, null, runtime.config);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[0].amount, 1);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate({ id: "building:0:buy100", target: { buildingId: 0 }, candidateKind: "buy100", cost: 10000 }), state, null, runtime.config);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "bulk_buy_not_enabled");
    assert.strictEqual(game.ObjectsById[0].amount, 0);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate({
      id: "building:0:buyMax",
      target: { buildingId: 0, buyAmount: "buyMax" },
      candidateKind: "buyMax",
      cost: 10000
    }), state, null, runtime.config);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "bulk_buy_not_enabled");
    assert.strictEqual(game.ObjectsById[0].amount, 0);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(bulkBuildingCandidate({
      id: "building:0:threshold:50",
      target: { buildingId: 0, targetCount: 50 },
      candidateKind: "buy_to_threshold",
      cost: 5000
    }), state, null, runtime.config);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "bulk_buy_not_enabled");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.neverSpendBelowHardReserve = false;
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(buildingCandidate({
      id: "building:0:threshold:1",
      target: { buildingId: 0, buyAmount: 1, targetCount: 1 },
      candidateKind: "buy_to_threshold",
      cost: 100
    }), state, null, runtime.config);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.blockedReason, null);
    assert.strictEqual(game.ObjectsById[0].amount, 1);
  }

  {
    const game = createGame();
    const upgrade = { id: 0, name: "Invisible upgrade", bought: 0, unlocked: 1, canBuy() { return true; }, buy() { this.bought = 1; return true; }, getPrice() { return 100; } };
    game.UpgradesById = [upgrade];
    game.UpgradesInStore = [];
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(upgradeCandidate(), state, null, { dryRun: false, autoPurchaseEnabled: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "upgrade_not_visible");
  }

  {
    const game = createGame();
    const upgrade = { id: 0, name: "Mystery upgrade", bought: 0, unlocked: 1, canBuy() { return true; }, buy() { this.bought = 1; return true; }, getPrice() { return 100; } };
    game.UpgradesById = [upgrade];
    game.UpgradesInStore = [upgrade];
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(upgradeCandidate({ confidence: "unknown" }), state, null, { dryRun: false, autoPurchaseEnabled: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "unknown_upgrade_blocked");
  }

  {
    const game = createGame();
    const upgrade = { id: 0, name: "Golden switch", pool: "toggle", bought: 0, unlocked: 1, canBuy() { return true; }, buy() { this.bought = 1; return true; }, getPrice() { return 100; } };
    game.UpgradesById = [upgrade];
    game.UpgradesInStore = [upgrade];
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(upgradeCandidate({ target: { id: 0, name: "Golden switch", type: "toggle" }, riskFlags: ["unsafe_toggle"] }), state, null, { dryRun: false, autoPurchaseEnabled: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "unsafe_toggle_blocked");
  }

  {
    const game = createGame();
    const shimmer = {
      id: "s1",
      type: "golden",
      pop() {
        this.popped = true;
        game.shimmers = [];
        return true;
      }
    };
    game.shimmers = [shimmer];
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute({ id: "shimmer:s1", action: "click_shimmer", target: { id: "s1", type: "golden_cookie" } }, state, null, { dryRun: false, autoGoldenCookieEnabled: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(shimmer.popped, true);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute({ id: "spell", action: "cast_spell", target: {} }, state, null, { dryRun: false, autoSpellEnabled: false });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "autoSpellEnabled=false");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate(), state, null, { dryRun: true, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.dryRun, true);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate(), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: false });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "allowFtHoFCast=false");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign(fthofCandidate().target, { predictionConfidence: "unknown" }) }), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "spell_prediction_not_trusted");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign(fthofCandidate().target, { predictedBackfire: true }) }), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "spell_backfire_blocked");
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    game.Objects["Wizard tower"].minigame = {
      magic: 100,
      spellsCastTotal: 1,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() { throw new Error("should not cast stale FtHoF"); }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const candidate = fthofCandidate({
      target: Object.assign({}, fthofCandidate().target, {
        expectedSpellCountBeforeCast: 0
      })
    });
    const result = await runtime.ActionExecutor.execute(candidate, state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "fthof_prediction_stale");
    assert.strictEqual(game.Objects["Wizard tower"].minigame.magic, 100);
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    game.Objects["Wizard tower"].minigame = {
      magic: 10,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() { throw new Error("should not cast"); }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate(), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "insufficient_magic");
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    game.Objects["Wizard tower"].minigame = {
      magic: 100,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() {
        this.magic -= 60;
        this.spellsCastTotal += 1;
        return true;
      }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate(), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.method, "game_api");
    assert.strictEqual(game.Objects["Wizard tower"].minigame.magic, 40);
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    const spawned = {
      id: "new-fthof",
      type: "golden",
      pop() {
        this.popped = true;
        game.shimmers = [];
        return true;
      }
    };
    game.Objects["Wizard tower"].minigame = {
      magic: 100,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() {
        this.magic -= 60;
        this.spellsCastTotal += 1;
        game.shimmers.push(spawned);
        return true;
      }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign({}, fthofCandidate().target, { clickSpawnedShimmerAfterCast: true, shimmerTimeoutMs: 0 }) }), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(spawned.popped, true);
    assert.strictEqual(result.clickedShimmer.id, "new-fthof");
  }

  {
    const game = createGame();
    game.cookies = 1e9;
    const wizardTower = game.Objects["Wizard tower"];
    wizardTower.amount = 88;
    wizardTower.price = 100;
    wizardTower.switchMinigame = function switchMinigame() {
      this.onMinigame = true;
      this.minigameLoaded = true;
      return true;
    };
    wizardTower.l = {
      scrollIntoView() {},
      click() {
        wizardTower.productClickCalled = (wizardTower.productClickCalled || 0) + 1;
        wizardTower.buy();
      }
    };
    const fthof = { name: "Force the Hand of Fate" };
    const spawned = {
      id: "preserve-wizard-count",
      type: "golden",
      pop() {
        this.popped = true;
        game.shimmers = [];
        return true;
      }
    };
    wizardTower.minigame = {
      magic: 100,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() {
        this.magic -= 60;
        this.spellsCastTotal += 1;
        game.shimmers.push(spawned);
        return true;
      }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign({}, fthofCandidate().target, { clickSpawnedShimmerAfterCast: true, shimmerTimeoutMs: 0 }) }), state, null, {
      dryRun: false,
      autoSpellEnabled: true,
      allowFtHoFCast: true,
      allowFtHoFDualCast: false,
      allowWizardTowerSellForDualCast: false,
      allowGodzamokSell: false,
      allowComboBuildingQuantityActions: false,
      allowHighFrequencyClickBurst: false
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(wizardTower.amount, 88);
    assert.strictEqual(wizardTower.buyCalled || 0, 0);
    assert.strictEqual(wizardTower.sellCalled || 0, 0);
    assert.strictEqual(wizardTower.productClickCalled || 0, 0);
    assert.strictEqual(result.afterSnapshotSummary.buildingCounts[7], 88);
    assert.strictEqual(result.wizardTowerCountTrace.beforeCandidateExecution, 88);
    assert.strictEqual(result.wizardTowerCountTrace.afterNavigation, 88);
    assert.strictEqual(result.wizardTowerCountTrace.beforeCast, 88);
    assert.strictEqual(result.wizardTowerCountTrace.afterSpellCast, 88);
    assert.strictEqual(result.wizardTowerCountTrace.afterSpawnedShimmerClick, 88);
    assert.strictEqual(result.wizardTowerCountTrace.finalAfterSnapshot, 88);
    const ledger = runtime.getActionLedger();
    assert.strictEqual(ledger[0].execution.wizardTowerCountTrace.finalAfterSnapshot, 88);
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    game.shimmers = [{ id: "old", type: "golden", pop() { throw new Error("old shimmer should not be clicked"); } }];
    game.Objects["Wizard tower"].minigame = {
      magic: 100,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() {
        this.magic -= 60;
        this.spellsCastTotal += 1;
        return true;
      }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign({}, fthofCandidate().target, { clickSpawnedShimmerAfterCast: true, shimmerTimeoutMs: 0 }) }), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "fthof_shimmer_not_found");
  }

  {
    const game = createGame();
    const fthof = { name: "Force the Hand of Fate" };
    const wrath = { id: "wrath", type: "golden", wrath: 1, pop() { this.popped = true; return true; } };
    game.Objects["Wizard tower"].minigame = {
      magic: 100,
      spellsCastTotal: 0,
      spells: { "hand of fate": fthof },
      getSpellCost() { return 60; },
      castSpell() {
        this.magic -= 60;
        this.spellsCastTotal += 1;
        game.shimmers.push(wrath);
        return true;
      }
    };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(fthofCandidate({ target: Object.assign({}, fthofCandidate().target, { clickSpawnedShimmerAfterCast: true, shimmerTimeoutMs: 0 }) }), state, null, { dryRun: false, autoSpellEnabled: true, allowFtHoFCast: true, goldenCookieAllowWrathDuringCombo: false });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "wrath_fthof_shimmer_blocked");
    assert.strictEqual(wrath.popped, undefined);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute({ id: "garden", action: "harvest_garden_target", target: {} }, state, null, { dryRun: false, autoGardenEnabled: false });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "autoGardenEnabled=false");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute({ id: "wait", action: "wait", reason: "waiting for reserve" }, state, null, { dryRun: false });
    assert.strictEqual(result.ok, true);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    state.bankReserveState.hardReserve = 950;
    const result = await runtime.ActionExecutor.execute(buildingCandidate({ cost: 100 }), state, null, {
      dryRun: false,
      autoPurchaseEnabled: true,
      neverSpendBelowHardReserve: true
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "breaks_hard_reserve");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    state.bankReserveState.hardReserve = 2000;
    const result = await runtime.ActionExecutor.execute(buildingCandidate({ cost: 100 }), state, null, {
      dryRun: false,
      autoPurchaseEnabled: true,
      neverSpendBelowHardReserve: true
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.blockedReason, null);
    assert.strictEqual(game.ObjectsById[0].amount, 1);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute({ id: "slot", action: "pantheon_slot", target: { slot: "diamond" } }, state, null, { dryRun: false });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.method, "not_supported");
  }

  {
    const game = createGame();
    game.ObjectsById[7].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(wizardTowerDualCastCandidate(), state, null, { dryRun: true, allowWizardTowerSellForDualCast: true, allowFtHoFDualCast: true, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[7].amount, 10);
  }

  {
    const game = createGame();
    game.ObjectsById[7].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(wizardTowerDualCastCandidate(), state, null, { dryRun: false, allowWizardTowerSellForDualCast: false, allowFtHoFDualCast: true, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "allowWizardTowerSellForDualCast=false");
  }

  {
    const game = createGame();
    game.ObjectsById[7].amount = 5;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(wizardTowerDualCastCandidate({ target: { sellAmount: 5, targetCountAfterSell: 0, restoreAfter: true } }), state, null, { dryRun: false, allowWizardTowerSellForDualCast: true, allowFtHoFDualCast: true, allowComboBuildingQuantityActions: true, wizardTowerMinKeep: 1 });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "wizardTowerMinKeep");
  }

  {
    const game = createGame();
    game.ObjectsById[7].amount = 10;
    game.cookies = 10000;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(wizardTowerDualCastCandidate(), state, null, { dryRun: false, allowWizardTowerSellForDualCast: true, allowFtHoFDualCast: true, allowComboBuildingQuantityActions: true, wizardTowerMinKeep: 1 });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[7].amount, 7);
    const recovery = await runtime.ActionExecutor.execute({ id: "recovery:wizard", action: "combo_recovery", target: { restoreWizardTowers: { buildingId: 7, buildingName: "Wizard tower", amount: 3, reason: "restore_after_dual_cast" } } }, runtime.captureGameStateV2(), null, { dryRun: false, allowComboBuildingQuantityActions: true });
    assert.strictEqual(recovery.ok, true);
    assert.strictEqual(game.ObjectsById[7].amount, 10);
    assert.strictEqual(recovery.restoredWizardTowers, 3);
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(godzamokCandidate(), state, null, runtime.config);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.dryRun, true);
    assert.strictEqual(game.ObjectsById[2].amount, 10);
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(godzamokCandidate(), state, null, { dryRun: false, allowGodzamokSell: false, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "allowGodzamokSell=false");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(godzamokCandidate({ target: { sellPlan: [] } }), state, null, { dryRun: false, allowGodzamokSell: true, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "empty_sell_plan");
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const protectedCandidate = godzamokCandidate({
      target: {
        sellPlan: [{ buildingId: 2, buildingName: "Farm", amount: 5 }],
        sellPlanDetails: [{ buildingId: 2, protected: true }],
        rebuildAfter: false
      }
    });
    const result = await runtime.ActionExecutor.execute(protectedCandidate, state, null, { dryRun: false, allowGodzamokSell: true, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "protected_building_in_sell_plan");
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const result = await runtime.ActionExecutor.execute(godzamokCandidate(), state, null, { dryRun: false, allowGodzamokSell: true, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[2].amount, 5);
    const ledger = runtime.getActionLedger();
    assert.ok(ledger[0].comboSummary);
    assert.strictEqual(ledger[0].candidateSummary.target.sellPlan[0].buildingName, "Farm");
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 5;
    game.cookies = 10000;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const plan = { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 3, reason: "test" }], stopClicker: false, verifyStateAfter: true };
    const result = await runtime.ActionExecutor.execute({ id: "recovery", action: "combo_recovery", target: plan }, state, null, { dryRun: false, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[2].amount, 8);
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 5;
    game.ObjectsById[2].price = 1000;
    game.cookies = 10;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const plan = { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 3, reason: "test" }] };
    const result = await runtime.ActionExecutor.execute({ id: "recovery", action: "combo_recovery", target: plan }, state, null, { dryRun: false, allowComboBuildingQuantityActions: true });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "insufficient_cookies_for_rebuild");
    assert.strictEqual(game.ObjectsById[2].amount, 5);
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 5;
    game.ObjectsById[2].price = 100;
    game.cookies = 250;
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const plan = { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 3, reason: "test" }] };
    const result = await runtime.ActionExecutor.execute({ id: "recovery", action: "combo_recovery", target: plan }, state, null, { dryRun: false, allowComboBuildingQuantityActions: true, comboAllowPartialRecovery: true });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(game.ObjectsById[2].amount, 7);
    assert.strictEqual(result.restoredBuildings[0].amount, 2);
    assert.strictEqual(result.failedBuildings[0].amount, 1);
  }

  {
    const game = createGame();
    game.ClickCookie = () => { game.clicked = (game.clicked || 0) + 1; };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const burst = { id: "burst", action: "high_frequency_click_burst", target: { durationSeconds: 1, clicksPerSecond: 10, triggerReason: "test" } };
    const dry = await runtime.ActionExecutor.execute(burst, state, null, { dryRun: true, allowHighFrequencyClickBurst: true });
    assert.strictEqual(dry.ok, true);
    assert.strictEqual(game.clicked, undefined);
    const disabled = await runtime.ActionExecutor.execute(burst, state, null, { dryRun: false, allowHighFrequencyClickBurst: false });
    assert.strictEqual(disabled.blockedReason, "allowHighFrequencyClickBurst=false");
    const enabled = await runtime.ActionExecutor.execute(burst, state, null, { dryRun: false, allowHighFrequencyClickBurst: true, comboMaxBurstSeconds: 15, comboMaxClicksPerSecond: 80 });
    assert.strictEqual(enabled.ok, true);
    assert.strictEqual(enabled.clickBurst.clicksPerSecond, 10);
    assert.ok(game.clicked >= 1);
    const stopped = runtime.__testOnly.stopHighFrequencyClickBurst("test stop");
    assert.strictEqual(stopped.ok, true);
  }

  {
    const game = createGame();
    game.ClickCookie = () => { game.clicked = (game.clicked || 0) + 1; };
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    const zero = await runtime.ActionExecutor.execute({ id: "burst", action: "high_frequency_click_burst", target: { durationSeconds: 1, clicksPerSecond: 0, triggerReason: "zero" } }, state, null, { dryRun: false, allowHighFrequencyClickBurst: true, comboMaxBurstSeconds: 15, comboMaxClicksPerSecond: 80 });
    assert.strictEqual(zero.clickBurst.clicksPerSecond, 80);
    runtime.__testOnly.stopHighFrequencyClickBurst("test stop");
    const twenty = await runtime.ActionExecutor.execute({ id: "burst", action: "high_frequency_click_burst", target: { durationSeconds: 1, clicksPerSecond: 20, triggerReason: "twenty" } }, runtime.captureGameStateV2(), null, { dryRun: false, allowHighFrequencyClickBurst: true, comboMaxBurstSeconds: 15, comboMaxClicksPerSecond: 80 });
    assert.strictEqual(twenty.clickBurst.clicksPerSecond, 20);
    runtime.__testOnly.stopHighFrequencyClickBurst("test stop");
    const capped = await runtime.ActionExecutor.execute({ id: "burst", action: "high_frequency_click_burst", target: { durationSeconds: 1, clicksPerSecond: 999, triggerReason: "cap" } }, runtime.captureGameStateV2(), null, { dryRun: false, allowHighFrequencyClickBurst: true, comboMaxBurstSeconds: 15, comboMaxClicksPerSecond: 80 });
    assert.strictEqual(capped.clickBurst.clicksPerSecond, 80);
    runtime.__testOnly.stopHighFrequencyClickBurst("test stop");
  }

  console.log("runtime-executor tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
