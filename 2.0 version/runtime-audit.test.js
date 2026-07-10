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

function createBuilding(id, name, game) {
  return {
    id,
    name,
    amount: 0,
    level: 0,
    price: 15,
    storedCps: 1,
    getPrice() { return this.price; },
    getSumPrice(amount) { return this.price * amount; },
    sellPrice(amount) { return this.price * 0.25 * amount; },
    cps() { return this.storedCps; },
    buy() {
      if (game.cookies < this.price) return false;
      game.cookies -= this.price;
      this.amount += 1;
      return true;
    }
  };
}

function createGame() {
  const game = {
    ready: true,
    version: "test",
    fps: 30,
    cookies: 1000,
    cookiesPs: 100,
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

function installFtHoFMinigame(game, options = {}) {
  const fthof = { name: "Force the Hand of Fate" };
  let castCount = 0;
  game.Objects["Wizard tower"].minigame = {
    magic: options.magic === undefined ? 100 : options.magic,
    spellsCastTotal: options.spellsCastTotal === undefined ? 10 : options.spellsCastTotal,
    spells: { "hand of fate": fthof },
    getSpellCost() { return options.cost === undefined ? 1 : options.cost; },
    getFailChance() { return options.failChance === undefined ? 0.15 : options.failChance; },
    castSpell(spell) {
      assert.strictEqual(spell, fthof);
      castCount += 1;
      this.magic -= this.getSpellCost(spell);
      this.spellsCastTotal += 1;
      if (typeof options.afterCast === "function") options.afterCast(this, game);
      return options.castResult === undefined ? true : options.castResult;
    }
  };
  return {
    get castCount() {
      return castCount;
    }
  };
}

function bestCandidate(overrides = {}) {
  return Object.assign({
    id: "building:0:buy1",
    action: "buy_building",
    score: 100,
    normalizedScore: 100,
    target: { buildingId: 0, buyAmount: 1 },
    cost: 15,
    confidence: "high",
    executable: true,
    riskFlags: [],
    reason: "test best"
  }, overrides);
}

function fthofCastStep(id, phase, expectedSpellCountBeforeCast, expectedOutcome, overrides = {}) {
  const expectedBackfire = overrides.expectedBackfire === true;
  const confidence = overrides.expectedPredictionConfidence || "exact";
  return Object.assign({
    id,
    phase,
    action: "cast_spell",
    target: {
      spellKey: "forceTheHandOfFate",
      spellGameKey: "hand of fate",
      spellDisplayName: "Force the Hand of Fate",
      predictedOutcome: expectedOutcome,
      predictedBackfire: expectedBackfire,
      predictionConfidence: confidence,
      magicCost: 1,
      clickSpawnedShimmerAfterCast: false
    },
    expectedSpellCountBeforeCast,
    expectedOutcome,
    expectedBackfire,
    expectedPredictionConfidence: confidence,
    plannedPredictionOffset: phase === "CASTING_SECOND_FTHOF" ? 1 : 0,
    required: true,
    status: "pending"
  }, overrides.stepOverrides || {});
}

function singleStepPlan(step, overrides = {}) {
  return Object.assign({
    id: `plan-${step.id}`,
    comboScore: 1000,
    comboTier: "major",
    activeBuffSnapshot: { signature: "" },
    steps: [step],
    recoveryPlan: {}
  }, overrides);
}

async function executeSingleFtHoFStep({ spellCount, expectedSpellCount, expectedOutcome, recapturedNextOutcome, recapturedSecondOutcome, phase = "CASTING_SECOND_FTHOF", confidence = "exact" }) {
  const game = createGame();
  const minigame = installFtHoFMinigame(game, { spellsCastTotal: spellCount });
  const runtime = loadRuntime(game);
  runtime.__testOnly.setMathModel({
    predictForceTheHandOfFate(input) {
      return {
        canPredict: true,
        confidence,
        next: { outcome: recapturedNextOutcome, backfire: false, observedSpellCount: input.totalSpellsCast },
        second: { outcome: recapturedSecondOutcome, backfire: false },
        warnings: [],
        riskFlags: []
      };
    }
  });
  runtime.config.dryRun = false;
  runtime.config.autoSpellEnabled = true;
  runtime.config.allowFtHoFCast = true;
  runtime.config.comboAutoExecuteEnabled = true;
  const step = fthofCastStep(phase === "CASTING_SECOND_FTHOF" ? "second-fthof" : "first-fthof", phase, expectedSpellCount, expectedOutcome);
  const plan = singleStepPlan(step);
  runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true, activePlan: plan });
  const result = await runtime.__testOnly.executeArmedComboPlan({}, runtime.captureGameStateV2(), plan);
  return { game, runtime, minigame, plan, result };
}

function fakeModel(candidate, options = {}) {
  return {
    buildMathModel() {
      const chosen = candidate || bestCandidate();
      const allCandidates = [chosen];
      if (options.includeUpgradeFallback !== false) {
        allCandidates.push({ id: "upgrade:1", action: "buy_upgrade", score: 90, target: { id: 1, name: "Upgrade A" }, cost: 100, confidence: "parsed", riskFlags: [], reason: "test upgrade" });
      }
      return {
        bestCandidate: chosen,
        candidateState: {
          allCandidates,
          buildingCandidates: chosen.action === "buy_building" ? [chosen] : [],
          upgradeCandidates: [],
          chainCandidates: [],
          comboCandidates: [],
          waitCandidates: []
        },
        diagnostics: {
          whyThisCandidate: "selected because test",
          whyNotBuyNow: "",
          whyWait: "",
          whyReserve: "",
          modelWarnings: []
        }
      };
    }
  };
}

function fakeComboModel() {
  return {
    buildMathModel() {
      const comboCandidate = {
        id: "combo:cast:fthof",
        action: "cast_spell",
        type: "combo",
        score: 50,
        normalizedScore: 50,
        target: { predictedOutcome: "Click Frenzy", predictionConfidence: "exact" },
        confidence: "exact",
        executable: false,
        blockedReason: "allowFtHoFCast=false",
        comboTier: "god_combo",
        comboScore: 1200,
        predictionConfidence: "exact",
        predictedOutcome: "Click Frenzy",
        riskFlags: [],
        reason: "combo test"
      };
      return {
        bestCandidate: comboCandidate,
        comboOrchestrationState: {
          comboScore: 1200,
          comboTier: "god_combo",
          activeBuffSummary: [{ name: "Frenzy" }],
          fthofPlan: { nextOutcome: "Click Frenzy", predictionConfidence: "exact" },
          towerDualCastPlan: { possible: false },
          godzamokPlan: { totalBuildingsToSell: 0 },
          highFrequencyClickPlan: { shouldClick: true },
          recoveryPlan: {}
        },
        candidateState: {
          allCandidates: [
            comboCandidate,
            { id: "combo:godzamok:sell-plan", action: "sell_buildings_for_godzamok", type: "combo", score: 40, target: {}, blockedReason: "allowGodzamokSell=false", confidence: "high", riskFlags: [] },
            { id: "combo:high-frequency-click-burst", action: "high_frequency_click_burst", type: "combo", score: 30, target: {}, blockedReason: "allowHighFrequencyClickBurst=false", confidence: "high", riskFlags: [] },
            { id: "combo:recovery", action: "combo_recovery", type: "combo", score: 1, target: {}, blockedReason: "recovery_runs_after_combo_actions", confidence: "high", riskFlags: [] }
          ],
          buildingCandidates: [],
          upgradeCandidates: [],
          chainCandidates: [],
          comboCandidates: [
            comboCandidate,
            { id: "combo:godzamok:sell-plan", action: "sell_buildings_for_godzamok", type: "combo", score: 40, target: {}, blockedReason: "allowGodzamokSell=false", confidence: "high", riskFlags: [] },
            { id: "combo:high-frequency-click-burst", action: "high_frequency_click_burst", type: "combo", score: 30, target: {}, blockedReason: "allowHighFrequencyClickBurst=false", confidence: "high", riskFlags: [] },
            { id: "combo:recovery", action: "combo_recovery", type: "combo", score: 1, target: {}, blockedReason: "recovery_runs_after_combo_actions", confidence: "high", riskFlags: [] }
          ],
          waitCandidates: []
        },
        diagnostics: { whyThisCandidate: "combo selected", modelWarnings: [] }
      };
    }
  };
}

function fakeOrderedComboModel() {
  return {
    buildMathModel() {
      const fthof = { id: "combo:cast:fthof", action: "cast_spell", type: "combo", score: 1000, target: { spellKey: "forceTheHandOfFate", spellGameKey: "hand of fate", predictedOutcome: "Click Frenzy", predictedBackfire: false, predictionConfidence: "exact" }, confidence: "exact", executable: true, riskFlags: [] };
      const godzamok = { id: "combo:godzamok:sell-plan", action: "sell_buildings_for_godzamok", type: "combo", score: 800, target: { sellPlan: [{ buildingId: 2, buildingName: "Farm", amount: 1 }], sellPlanDetails: [], rebuildAfter: true, startClickBurst: false, clickBurstDurationSeconds: 1 }, confidence: "high", executable: true, riskFlags: [] };
      const burst = { id: "combo:high-frequency-click-burst", action: "high_frequency_click_burst", type: "combo", score: 700, target: { durationSeconds: 1, clicksPerSecond: 10, triggerReason: "test" }, confidence: "high", executable: true, riskFlags: [] };
      return {
        bestCandidate: fthof,
        comboOrchestrationState: {
          comboScore: 1200,
          comboTier: "god_combo",
          activeBuffSummary: [{ name: "Frenzy" }],
          fthofPlan: { shouldCastNow: true, nextOutcome: "Click Frenzy", nextBackfire: false, predictionConfidence: "exact" },
          towerDualCastPlan: { possible: false },
          godzamokPlan: { totalBuildingsToSell: 1 },
          highFrequencyClickPlan: { shouldClick: true, durationSeconds: 1 },
          recoveryPlan: { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 1, reason: "test" }], stopClicker: true, verifyStateAfter: true }
        },
        grimoireModel: { predictedSpellOutcomes: { confidence: "exact", nextFtHoF: "Click Frenzy", nextFtHoFBackfire: false } },
        candidateState: { allCandidates: [fthof, godzamok, burst], comboCandidates: [fthof, godzamok, burst], buildingCandidates: [], upgradeCandidates: [], chainCandidates: [], waitCandidates: [] },
        diagnostics: { whyThisCandidate: "ordered combo", modelWarnings: [] }
      };
    },
    predictForceTheHandOfFate() {
      return { canPredict: true, confidence: "exact", next: { outcome: "Click Frenzy", backfire: false }, second: null, warnings: [], riskFlags: [] };
    }
  };
}

function fakeLowComboModel() {
  return {
    buildMathModel() {
      return {
        bestCandidate: null,
        comboOrchestrationState: { comboScore: 10, comboTier: "none", activeBuffSummary: [], recoveryPlan: {}, fthofPlan: {}, highFrequencyClickPlan: {} },
        candidateState: { allCandidates: [], comboCandidates: [], buildingCandidates: [], upgradeCandidates: [], chainCandidates: [], waitCandidates: [] },
        diagnostics: { modelWarnings: [] }
      };
    }
  };
}

function fakeHypotheticalRecoveryOnlyModel() {
  return {
    buildMathModel() {
      return {
        bestCandidate: null,
        comboOrchestrationState: {
          comboScore: 1200,
          comboTier: "major",
          activeBuffSummary: [{ name: "Click Frenzy" }],
          recoveryPlan: { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 1, reason: "hypothetical_godzamok" }], stopClicker: true, verifyStateAfter: true },
          fthofPlan: {},
          godzamokPlan: { totalBuildingsToSell: 1 },
          highFrequencyClickPlan: { shouldClick: false }
        },
        candidateState: {
          allCandidates: [],
          comboCandidates: [
            { id: "combo:godzamok:sell-plan", action: "sell_buildings_for_godzamok", blockedReason: "allowGodzamokSell=false", executable: false },
            { id: "combo:high-frequency-click-burst", action: "high_frequency_click_burst", blockedReason: "no_click_window", executable: false }
          ],
          buildingCandidates: [],
          upgradeCandidates: [],
          chainCandidates: [],
          waitCandidates: []
        },
        diagnostics: { modelWarnings: [] }
      };
    }
  };
}

function fakeDualCastComboModel() {
  return {
    buildMathModel() {
      const fthof = { id: "combo:cast:fthof", action: "cast_spell", type: "combo", score: 1000, target: { spellKey: "forceTheHandOfFate", spellGameKey: "hand of fate", predictedOutcome: "Click Frenzy", predictedBackfire: false, predictionConfidence: "exact" }, confidence: "exact", executable: true, riskFlags: [] };
      const tower = { id: "combo:sell-wizard-towers-for-dualcast", action: "sell_wizard_towers_for_dualcast", type: "combo", score: 900, target: { buildingId: 7, buildingName: "Wizard tower", sellAmount: 3, targetCountAfterSell: 7, restoreAfter: true }, confidence: "exact", executable: true, riskFlags: [] };
      return {
        bestCandidate: fthof,
        comboOrchestrationState: {
          comboScore: 1200,
          comboTier: "god_combo",
          activeBuffSummary: [{ name: "Frenzy" }],
          fthofPlan: { shouldCastNow: true, nextOutcome: "Click Frenzy", nextBackfire: false, predictionConfidence: "exact" },
          towerDualCastPlan: { possible: true, secondCastCostAfterSell: 20 },
          godzamokPlan: { totalBuildingsToSell: 0 },
          highFrequencyClickPlan: { shouldClick: false },
          recoveryPlan: { restoreWizardTowers: { buildingId: 7, buildingName: "Wizard tower", amount: 3, reason: "restore_after_dual_cast" }, stopClicker: false, verifyStateAfter: true }
        },
        grimoireModel: { predictedSpellOutcomes: { confidence: "exact", nextFtHoF: "Click Frenzy", nextFtHoFBackfire: false, secondFtHoF: "Frenzy", secondFtHoFBackfire: false } },
        candidateState: { allCandidates: [fthof, tower], comboCandidates: [fthof, tower], buildingCandidates: [], upgradeCandidates: [], chainCandidates: [], waitCandidates: [] },
        diagnostics: { whyThisCandidate: "dual cast combo", modelWarnings: [] }
      };
    },
    predictForceTheHandOfFate() {
      return { canPredict: true, confidence: "exact", next: { outcome: "Click Frenzy", backfire: false }, second: { outcome: "Frenzy", backfire: false }, warnings: [], riskFlags: [] };
    }
  };
}

async function run() {
  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const gameState = runtime.captureGameStateV2();
    const fakeModelResult = fakeModel().buildMathModel();
    const audit = runtime.__testOnly.buildDecisionAudit(gameState, fakeModelResult);
    assert.strictEqual(audit.topCandidates.length, 2);
    assert.strictEqual(audit.bestCandidateId, "building:0:buy1");
    assert(audit.topCandidates[0].targetLabel.includes("Building #0"));
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const gameState = runtime.captureGameStateV2();
    const bulkCandidate = bestCandidate({
      id: "building:0:buy10",
      target: { buildingId: 0, buyAmount: 10 },
      candidateKind: "buy10",
      cost: 1000
    });
    const fakeModelResult = fakeModel(bulkCandidate).buildMathModel();
    const audit = runtime.__testOnly.buildDecisionAudit(gameState, fakeModelResult);
    assert.strictEqual(audit.topCandidates[0].isBulkBuildingBuy, true);
    assert.strictEqual(audit.topCandidates[0].realExecutionBlockedReason, "bulk_buy_not_enabled");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const gameState = runtime.captureGameStateV2();
    const fakeModelResult = fakeComboModel().buildMathModel();
    const audit = runtime.__testOnly.buildDecisionAudit(gameState, fakeModelResult);
    assert.strictEqual(audit.candidateCounts.comboCandidateCount, 4);
    assert.strictEqual(audit.candidateCounts.fthofCandidateCount, 1);
    assert.strictEqual(audit.candidateCounts.godzamokCandidateCount, 1);
    assert.strictEqual(audit.candidateCounts.highFrequencyClickCandidateCount, 1);
    assert.strictEqual(audit.candidateCounts.recoveryCandidateCount, 1);
    assert.strictEqual(audit.topByType.comboCandidates[0].comboTier, "god_combo");
    assert.strictEqual(audit.topByType.comboCandidates[0].predictionConfidence, "exact");
    assert.strictEqual(audit.topByType.comboCandidates[0].predictedOutcome, "Click Frenzy");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    const state = runtime.captureGameStateV2();
    await runtime.ActionExecutor.execute(bestCandidate(), state, null, runtime.config);
    const ledger = runtime.getActionLedger();
    assert.strictEqual(ledger.length, 1);
    assert.strictEqual(ledger[0].action, "buy_building");
    assert.strictEqual(ledger[0].dryRun, true);
    assert.strictEqual(ledger[0].execution.ok, true);
    assert.notStrictEqual(ledger[0].before.cookies, undefined);
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.resetRuntimeStateForTest();
    for (let index = 0; index < 105; index += 1) {
      runtime.__testOnly.appendActionLedgerEntry({ source: "manual_run_once", action: "observe", execution: { ok: true } });
    }
    assert.strictEqual(runtime.getActionLedger().length, 100);
    assert.strictEqual(runtime.getActionLedger()[0].id, 6);
    runtime.clearActionLedger();
    assert.strictEqual(runtime.getActionLedger().length, 0);
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.resetRuntimeStateForTest();
    for (let index = 0; index < 105; index += 1) {
      runtime.__testOnly.appendActionLedgerEntry({ source: "manual_run_once", action: "cast_spell", execution: { ok: true }, comboSummary: { comboScore: index } });
    }
    assert.strictEqual(runtime.getComboLedger().length, 100);
    const exported = runtime.exportComboLedgerJSON();
    assert.doesNotThrow(() => JSON.parse(exported));
    runtime.clearComboLedger();
    assert.strictEqual(runtime.getComboLedger().length, 0);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeModel(bestCandidate({
      id: "building:0:buy10",
      target: { buildingId: 0, buyAmount: 10 },
      candidateKind: "buy10",
      cost: 1000,
      confidence: "high"
    }), { includeUpgradeFallback: false }));
    runtime.config.dryRun = false;
    runtime.config.conservativeAutoEnabled = true;
    runtime.config.requireStableCandidateCaptures = true;
    runtime.config.stableCandidateRequiredCount = 2;
    runtime.config.neverSpendBelowHardReserve = false;
    const result = await runtime.runOnce({ source: "auto_loop" });
    assert.strictEqual(result.executionResult.ok, true);
    assert.strictEqual(result.executionResult.skipped, true);
    assert.strictEqual(result.executionResult.blockedReason, "bulk_buy_disabled");
    assert.strictEqual(game.ObjectsById[0].amount, 0);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeModel(bestCandidate()));
    runtime.config.dryRun = false;
    runtime.config.conservativeAutoEnabled = true;
    runtime.config.allowBulkBuildingBuyExecution = true;
    runtime.config.requireStableCandidateCaptures = true;
    runtime.config.stableCandidateRequiredCount = 2;
    runtime.config.neverSpendBelowHardReserve = false;
    const first = await runtime.runOnce({ source: "auto_loop" });
    assert.strictEqual(first.executionResult.blockedReason, "candidate_not_stable");
    assert.strictEqual(game.ObjectsById[0].amount, 0);
    const second = await runtime.runOnce({ source: "auto_loop" });
    assert.strictEqual(second.executionResult.ok, true);
    assert.strictEqual(game.ObjectsById[0].amount, 1);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeModel(bestCandidate({ confidence: "unknown" })));
    runtime.config.dryRun = false;
    runtime.config.allowBulkBuildingBuyExecution = true;
    runtime.config.neverSpendBelowHardReserve = false;
    const result = await runtime.runOnce({ source: "auto_loop" });
    assert.strictEqual(result.executionResult.blockedReason, "candidate_confidence_too_low");
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeModel(bestCandidate({ id: "spell", action: "cast_spell", target: {} })));
    runtime.config.dryRun = false;
    const result = await runtime.runOnce({ source: "auto_loop" });
    assert.strictEqual(result.executionResult.blockedReason, "action_not_allowed_by_conservative_auto");
  }

  {
    const game = createGame();
    const shimmer = { id: "g1", type: "golden", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [shimmer];
    const runtime = loadRuntime(game);
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = true;
    await runtime.goldenCookieTick();
    assert.notStrictEqual(shimmer.popped, true);
    const ledger = runtime.getActionLedger();
    assert.strictEqual(ledger[0].source, "golden_cookie_channel");
    assert.strictEqual(ledger[0].dryRun, true);
  }

  {
    const game = createGame();
    const shimmer = { id: "g1", type: "golden", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [shimmer];
    const runtime = loadRuntime(game);
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = false;
    runtime.config.autoGoldenCookieEnabled = true;
    await runtime.goldenCookieTick();
    assert.strictEqual(shimmer.popped, true);
  }

  {
    const game = createGame();
    const shimmer = { id: "g1", type: "golden", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [shimmer];
    const runtime = loadRuntime(game);
    runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true });
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = false;
    runtime.config.autoGoldenCookieEnabled = true;
    await runtime.goldenCookieTick();
    assert.notStrictEqual(shimmer.popped, true);
    assert(runtime.logs.some((entry) => entry.message === "held_for_combo_timing"));
  }

  {
    const game = createGame();
    game.buffs = { Click: { name: "Click Frenzy", multClick: 777, time: 90, maxTime: 120 } };
    const shimmer = { id: "g1", type: "golden", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [shimmer];
    const runtime = loadRuntime(game);
    runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true });
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = false;
    runtime.config.autoGoldenCookieEnabled = true;
    await runtime.goldenCookieTick();
    assert.strictEqual(shimmer.popped, true);
  }

  {
    const game = createGame();
    const wrath = { id: "w1", type: "wrath", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [wrath];
    const runtime = loadRuntime(game);
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = false;
    runtime.config.allowWrathCookieClick = false;
    await runtime.goldenCookieTick();
    assert.notStrictEqual(wrath.popped, true);
  }

  {
    const game = createGame();
    const reindeer = { id: "r1", type: "reindeer", pop() { this.popped = true; game.shimmers = []; return true; } };
    game.shimmers = [reindeer];
    const runtime = loadRuntime(game);
    runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true });
    runtime.config.goldenCookieChannelEnabled = true;
    runtime.config.dryRun = false;
    runtime.config.autoGoldenCookieEnabled = true;
    await runtime.goldenCookieTick();
    assert.strictEqual(reindeer.popped, true);
  }

  {
    const runtime = loadRuntime(createGame());
    const report = runtime.runCaptureCalibration();
    assert(report.verdict);
    assert(report.economy);
    assert(report.buildings);
    assert(report.upgrades);
    assert(report.safety);
  }

  {
    const game = createGame();
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeOrderedComboModel());
    const plan = runtime.runComboPlannerOnce();
    assert.deepStrictEqual(Array.from(plan.steps.map((step) => step.phase)), [
      "CASTING_FTHOF",
      "CLICKING_FTHOF_SHIMMER",
      "GODZAMOK_SELL",
      "CLICK_BURST",
      "RECOVERY"
    ]);
    assert.strictEqual(plan.steps[0].expectedSpellCountBeforeCast, 0);
    assert.strictEqual(plan.steps[0].expectedOutcome, "Click Frenzy");
    assert.strictEqual(plan.steps[0].expectedBackfire, false);
    assert.strictEqual(plan.steps[0].expectedPredictionConfidence, "exact");
    assert.strictEqual(plan.steps[0].plannedPredictionOffset, 0);
    assert.strictEqual(plan.steps[4].target.reason, "after_planned_sell_steps");
    assert.strictEqual(runtime.getActiveComboPlan().id, plan.id);
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.setMathModel(fakeLowComboModel());
    const plan = runtime.runComboPlannerOnce();
    assert.strictEqual(plan, null);
    assert.strictEqual(runtime.getComboStatus().activePlanType, "no_active_plan");
    assert.strictEqual(runtime.getComboStatus().recoveryPending, false);
    assert.strictEqual(runtime.getComboStatus().abortReason, "no_combo_action_available");
    const armed = runtime.armCombo();
    assert.strictEqual(armed.ok, false);
    assert.strictEqual(armed.blockedReason, "no_combo_action_available");
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.setMathModel(fakeHypotheticalRecoveryOnlyModel());
    const plan = runtime.runComboPlannerOnce();
    assert.strictEqual(plan, null);
    const status = runtime.getComboStatus();
    assert.strictEqual(status.activePlanType, "no_active_plan");
    assert.strictEqual(status.recoveryDebtPending, false);
    assert.strictEqual(status.abortReason, "no_combo_action_available");
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.setComboRecoveryPlanForTest({ rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 1, reason: "rebuild_after_godzamok" }], stopClicker: true, verifyStateAfter: true });
    runtime.__testOnly.setMathModel(fakeLowComboModel());
    const plan = runtime.runComboPlannerOnce();
    assert.strictEqual(plan.reason, "recovery_debt_pending");
    assert.deepStrictEqual(Array.from(plan.steps.map((step) => step.phase)), ["RECOVERY"]);
    assert.strictEqual(plan.steps[0].target.reason, "recovery_debt_pending");
    const status = runtime.getComboStatus();
    assert.strictEqual(status.activePlanType, "recovery_debt_plan");
    assert.strictEqual(status.recoveryDebtPending, true);
    const armed = runtime.armCombo();
    assert.strictEqual(armed.armed, true);
  }

  {
    const runtime = loadRuntime(createGame());
    runtime.__testOnly.appendActionLedgerEntry({ source: "auto_loop", action: "sell_buildings_for_godzamok", execution: { ok: true, method: "game_api", message: "sold", blockedReason: null, error: null } });
    assert.strictEqual(runtime.getComboStatus().recoveryDebtPending, true);
    runtime.clearComboLedger();
    assert.strictEqual(runtime.getComboStatus().recoveryDebtPending, false);
  }

  {
    const game = createGame();
    installFtHoFMinigame(game, { spellsCastTotal: 42 });
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel(fakeDualCastComboModel());
    const plan = runtime.runComboPlannerOnce();
    assert.deepStrictEqual(Array.from(plan.steps.map((step) => step.phase)), [
      "CASTING_FTHOF",
      "CLICKING_FTHOF_SHIMMER",
      "DUALCAST_TOWER_SELL",
      "CASTING_SECOND_FTHOF",
      "CLICKING_SECOND_FTHOF_SHIMMER",
      "RECOVERY"
    ]);
    assert.strictEqual(plan.steps[5].target.reason, "after_planned_sell_steps");
    assert.strictEqual(plan.steps[0].expectedSpellCountBeforeCast, 42);
    assert.strictEqual(plan.steps[3].expectedSpellCountBeforeCast, 43);
  }

  {
    const game = createGame();
    game.ClickCookie = () => { game.clicked = (game.clicked || 0) + 1; };
    const runtime = loadRuntime(game);
    const plan = {
      id: "manual-click-plan",
      comboScore: 1000,
      comboTier: "major",
      activeBuffSnapshot: { signature: runtime.__testOnly ? "" : "" },
      steps: [{ id: "click", phase: "CLICK_BURST", action: "high_frequency_click_burst", target: { durationSeconds: 1, clicksPerSecond: 0 }, required: true, status: "pending" }],
      recoveryPlan: {}
    };
    runtime.config.dryRun = false;
    runtime.config.comboAutoExecuteEnabled = false;
    runtime.config.allowHighFrequencyClickBurst = true;
    runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true, activePlan: plan });
    await runtime.__testOnly.executeArmedComboPlan({}, runtime.captureGameStateV2(), plan);
    assert.strictEqual(game.clicked, undefined);
    runtime.config.comboAutoExecuteEnabled = true;
    await runtime.__testOnly.executeArmedComboPlan({}, runtime.captureGameStateV2(), plan);
    assert.ok(game.clicked >= 1);
    assert.strictEqual(plan.steps[0].status, "complete");
  }

  {
    const { runtime, minigame, result, plan } = await executeSingleFtHoFStep({
      spellCount: 11,
      expectedSpellCount: 11,
      expectedOutcome: "Click Frenzy",
      recapturedNextOutcome: "Click Frenzy",
      recapturedSecondOutcome: "Lucky"
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(minigame.castCount, 1);
    assert.strictEqual(plan.steps[0].status, "complete");
    const preflight = runtime.getComboLedger().find((entry) => entry.ftHoFPrecastValidation);
    assert(preflight);
    assert.strictEqual(preflight.ftHoFPrecastValidation.recaptured.next.outcome, "Click Frenzy");
    assert.strictEqual(preflight.ftHoFPrecastValidation.recaptured.second.outcome, "Lucky");
    assert.strictEqual(preflight.ftHoFPrecastValidation.ok, true);
  }

  {
    const { minigame, result } = await executeSingleFtHoFStep({
      spellCount: 11,
      expectedSpellCount: 11,
      expectedOutcome: "Click Frenzy",
      recapturedNextOutcome: "Lucky",
      recapturedSecondOutcome: "Click Frenzy"
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "prediction_mismatch_before_cast");
    assert.strictEqual(minigame.castCount, 0);
  }

  {
    const { minigame, result } = await executeSingleFtHoFStep({
      spellCount: 12,
      expectedSpellCount: 11,
      expectedOutcome: "Click Frenzy",
      recapturedNextOutcome: "Click Frenzy",
      recapturedSecondOutcome: "Lucky"
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "fthof_prediction_stale");
    assert.strictEqual(minigame.castCount, 0);
  }

  {
    const { minigame, result, plan } = await executeSingleFtHoFStep({
      spellCount: 10,
      expectedSpellCount: 10,
      expectedOutcome: "Frenzy",
      recapturedNextOutcome: "Frenzy",
      recapturedSecondOutcome: "Click Frenzy",
      phase: "CASTING_FTHOF"
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(minigame.castCount, 1);
    assert.strictEqual(plan.steps[0].plannedPredictionOffset, 0);
  }

  {
    const { minigame, result } = await executeSingleFtHoFStep({
      spellCount: 11,
      expectedSpellCount: 11,
      expectedOutcome: "Click Frenzy",
      recapturedNextOutcome: "Click Frenzy",
      recapturedSecondOutcome: "Lucky",
      confidence: "heuristic"
    });
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "prediction_confidence_too_low_before_cast");
    assert.strictEqual(minigame.castCount, 0);
  }

  {
    const game = createGame();
    installFtHoFMinigame(game, { spellsCastTotal: 0 });
    const runtime = loadRuntime(game);
    runtime.__testOnly.setMathModel({
      predictForceTheHandOfFate() {
        return { canPredict: true, confidence: "exact", next: { outcome: "Lucky", backfire: false }, second: null, warnings: [], riskFlags: [] };
      }
    });
    runtime.config.comboAutoExecuteEnabled = true;
    const plan = {
      id: "prediction-mismatch",
      comboScore: 1000,
      comboTier: "major",
      activeBuffSnapshot: { signature: "" },
      steps: [fthofCastStep("cast", "CASTING_FTHOF", 0, "Click Frenzy")],
      recoveryPlan: {}
    };
    runtime.__testOnly.setComboStateForTest({ phase: "ARMED", armed: true, activePlan: plan });
    const result = await runtime.__testOnly.executeArmedComboPlan({}, runtime.captureGameStateV2(), plan);
    assert.strictEqual(result.blockedReason, "prediction_mismatch_before_cast");
    assert.strictEqual(runtime.getComboStatus().abortReason, "prediction_mismatch_before_cast");
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 5;
    game.cookies = 10000;
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.allowComboBuildingQuantityActions = true;
    const recoveryPlan = { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 2, reason: "test" }], stopClicker: true, verifyStateAfter: true };
    runtime.__testOnly.setComboRecoveryPlanForTest(recoveryPlan);
    runtime.__testOnly.setComboStateForTest({
      phase: "ARMED",
      armed: true,
      activePlan: { id: "abort-recovery", recoveryPlan }
    });
    await runtime.abortCombo("test abort");
    assert.strictEqual(game.ObjectsById[2].amount, 7);
    assert.strictEqual(runtime.getComboStatus().phase, "RECOVERY");
  }

  {
    const game = createGame();
    game.ObjectsById[2].amount = 5;
    game.cookies = 10000;
    const runtime = loadRuntime(game);
    runtime.config.dryRun = false;
    runtime.config.allowComboBuildingQuantityActions = true;
    runtime.__testOnly.setComboStateForTest({
      phase: "ARMED",
      armed: true,
      activePlan: { id: "abort-hypothetical-recovery", recoveryPlan: { rebuildBuildings: [{ buildingId: 2, buildingName: "Farm", amount: 2, reason: "hypothetical" }], stopClicker: true, verifyStateAfter: true } }
    });
    await runtime.abortCombo("test abort");
    assert.strictEqual(game.ObjectsById[2].amount, 5);
    assert.strictEqual(runtime.getComboStatus().phase, "ABORTED");
  }

  {
    const runtime = loadRuntime(createGame());
    assert(runtime.getLastDecisionAudit);
    assert(runtime.getActionLedger);
    assert(runtime.clearActionLedger);
    assert(runtime.exportActionLedgerJSON);
    assert(runtime.startGoldenCookieChannel);
    assert(runtime.stopGoldenCookieChannel);
    assert(runtime.toggleGoldenCookieChannel);
    assert(runtime.goldenCookieTick);
    assert(runtime.runCaptureCalibration);
    assert(runtime.runComboPlannerOnce);
    assert(runtime.armCombo);
    assert(runtime.disarmCombo);
    assert(runtime.abortCombo);
    assert(runtime.getComboStatus);
    assert(runtime.getActiveComboPlan);
    assert(runtime.exportActiveComboPlanJSON);
    assert(runtime.debugPredictFtHoF);
    assert(runtime.debugCompareFtHoFPredictionNonMutating);
    assert(runtime.getComboLedger);
    assert(runtime.clearComboLedger);
    assert(runtime.exportComboLedgerJSON);
    assert(runtime.getLastCaptureCalibrationReport);
    assert(runtime.__testOnly);
    assert(runtime.__testOnly.getBuildingBuyAmount);
    assert(runtime.__testOnly.isBulkBuildingBuyCandidate);
    assert(runtime.__testOnly.getBuildingCandidateKind);
    assert(runtime.__testOnly.isExecutableSingleBuildingBuy);
  }

  console.log("runtime-audit tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
