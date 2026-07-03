"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PANEL_STATE_KEY = "CookieClickerV2Runtime.panelUiState";

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.className = "";
    this.id = "";
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children.forEach((child) => {
      child.parentNode = null;
    });
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "id") this.id = String(value);
    if (name === "class") this.className = String(value);
  }

  getAttribute(name) {
    if (name === "id") return this.id || this.attributes[name] || null;
    if (name === "class") return this.className || this.attributes[name] || null;
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry !== handler);
  }

  click() {
    (this.listeners.click || []).forEach((handler) => handler({ target: this, currentTarget: this, preventDefault() {} }));
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const results = [];
    const visit = (node) => {
      if (matchesSelector(node, selector)) results.push(node);
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return makeNodeList(results);
  }

  getBoundingClientRect() {
    const width = this.className.includes("ccv2-compact") ? 300 : this.className.includes("ccv2-collapsed") || this.className.includes("ccv2-hidden") ? 120 : 360;
    return {
      left: Number.parseFloat(this.style.left || "12") || 12,
      top: Number.parseFloat(this.style.top || "12") || 12,
      width,
      height: this.className.includes("ccv2-collapsed") || this.className.includes("ccv2-hidden") ? 34 : 420,
      right: width + 12,
      bottom: 432
    };
  }
}

function makeNodeList(items) {
  const output = { length: items.length };
  items.forEach((item, index) => {
    output[index] = item;
  });
  output.item = (index) => output[index] || null;
  output.forEach = (callback) => items.forEach(callback);
  output[Symbol.iterator] = function iterator() {
    return items[Symbol.iterator]();
  };
  return output;
}

function matchesSelector(node, selector) {
  if (!node || !selector) return false;
  if (selector[0] === "#") return node.id === selector.slice(1);
  const attrMatch = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
  if (!attrMatch) return false;
  const value = node.getAttribute(attrMatch[1]);
  if (attrMatch[2] === undefined) return value !== null;
  return value === attrMatch[2];
}

class FakeDocument {
  constructor() {
    this.readyState = "complete";
    this.body = new FakeElement("body", this);
    this.listeners = {};
  }

  createElement(tagName) {
    return new FakeElement(tagName, this);
  }

  getElementById(id) {
    if (this.body.id === id) return this.body;
    return this.body.querySelector(`#${id}`);
  }

  querySelector(selector) {
    return this.body.querySelector(selector);
  }

  querySelectorAll(selector) {
    return this.body.querySelectorAll(selector);
  }

  addEventListener(type, handler) {
    this.listeners[type] = this.listeners[type] || [];
    this.listeners[type].push(handler);
  }

  removeEventListener(type, handler) {
    this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry !== handler);
  }
}

function createStorage(initial = {}) {
  const data = Object.assign({}, initial);
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    }
  };
}

function createBuilding(id, name, game) {
  return {
    id,
    name,
    amount: name === "Wizard tower" ? 50 : 0,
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
    },
    sell(amount) {
      this.amount -= amount;
      return true;
    }
  };
}

function createGame() {
  const game = {
    ready: true,
    version: "test",
    fps: 30,
    seed: "qaoog",
    cookies: 1000000,
    cookiesPs: 1000,
    computedMouseCps: 1,
    ObjectsById: [],
    Objects: {},
    UpgradesById: [],
    UpgradesInStore: [],
    AchievementsById: [],
    buffs: {
      Frenzy: { name: "Frenzy", time: 300, multCpS: 7 }
    },
    shimmers: [],
    wrinklers: [],
    buyMode: 1,
    mods: {},
    BuildingsOwned: 50,
    Has() { return false; },
    hasBuff(name) { return Boolean(this.buffs[name]); },
    auraMult() { return 0; },
    getWrinklersMax() { return 10; }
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
  installFtHoFMinigame(game);
  return game;
}

function installFtHoFMinigame(game) {
  const fthof = { name: "Force the Hand of Fate" };
  game.Objects["Wizard tower"].minigame = {
    magic: 100,
    magicM: 100,
    magicPS: 1,
    spellsCastTotal: 13,
    spells: { "hand of fate": fthof },
    getSpellCost() { return 33; },
    getFailChance() { return 0.15; },
    castSpell() {
      this.magic -= 33;
      this.spellsCastTotal += 1;
      return true;
    }
  };
}

function fthofMathModel() {
  return {
    buildMathModel() {
      throw new Error("buildMathModel should not be called by renderPanel");
    },
    predictForceTheHandOfFate(input) {
      return {
        canPredict: true,
        confidence: "exact",
        reason: "test_exact_prediction",
        next: { outcome: "Click Frenzy", backfire: false, confidence: "exact", observedSpellCount: input.totalSpellsCast },
        second: { outcome: "Frenzy", backfire: false, confidence: "exact" },
        randomTrace: [{ offset: 1, label: "test_roll", value: 0.1 }],
        branchTrace: [{ offset: 1, branch: "test_branch" }],
        warnings: [],
        riskFlags: []
      };
    }
  };
}

function candidateMathModel(candidate) {
  return {
    buildMathModel() {
      return {
        bestCandidate: Object.assign({
          id: `${candidate.action}:candidate`,
          action: candidate.action,
          target: {},
          confidence: "high",
          executable: true,
          riskFlags: [],
          score: 1,
          reason: "test candidate"
        }, candidate),
        candidateState: {
          allCandidates: [candidate],
          buildingCandidates: candidate.action === "buy_building" ? [candidate] : [],
          upgradeCandidates: candidate.action === "buy_upgrade" ? [candidate] : [],
          chainCandidates: [],
          comboCandidates: [],
          waitCandidates: []
        },
        diagnostics: { modelWarnings: [], whyThisCandidate: "test candidate" }
      };
    },
    predictForceTheHandOfFate(input) {
      return fthofMathModel().predictForceTheHandOfFate(input);
    }
  };
}

function loadRuntime({ game = createGame(), storage = createStorage(), document = new FakeDocument() } = {}) {
  const source = fs.readFileSync(path.join(__dirname, "cookie-clicker-v2.user.js"), "utf8");
  const context = {
    console,
    Game: game,
    Date,
    Math,
    JSON,
    localStorage: storage,
    navigator: { clipboard: { writeText(text) { storage.setItem("__clipboard", text); return Promise.resolve(); } } },
    document,
    innerWidth: 1280,
    innerHeight: 800,
    __COOKIE_CLICKER_V2_TEST__: true,
    setInterval() { return 1; },
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {}
  };
  context.window = context;
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: "cookie-clicker-v2.user.js" });
  context.CookieClickerV2Runtime.__testOnly.setMathModel(fthofMathModel());
  return { runtime: context.CookieClickerV2Runtime, document, storage, game };
}

function clickAction(document, action) {
  const button = document.querySelector(`[data-action="${action}"]`);
  assert(button, `missing action button ${action}`);
  button.click();
}

function clickTab(document, tab) {
  const button = document.querySelector(`[data-tab="${tab}"]`);
  assert(button, `missing tab ${tab}`);
  button.click();
}

function collectText(node) {
  if (!node) return "";
  return `${node.textContent || ""}${(node.children || []).map(collectText).join("")}`;
}

function castStep() {
  return {
    id: "safe-fthof",
    phase: "CASTING_FTHOF",
    action: "cast_spell",
    required: true,
    status: "pending",
    target: {
      spellKey: "forceTheHandOfFate",
      spellGameKey: "hand of fate",
      predictedOutcome: "Click Frenzy",
      predictedBackfire: false,
      predictionConfidence: "exact",
      magicCost: 33,
      clickSpawnedShimmerAfterCast: true
    },
    expectedSpellCountBeforeCast: 13,
    expectedOutcome: "Click Frenzy",
    expectedBackfire: false,
    expectedPredictionConfidence: "exact",
    plannedPredictionOffset: 0
  };
}

async function runAutoPurchaseSkipCase(action) {
  const { runtime, game } = loadRuntime();
  let executeCount = 0;
  runtime.__testOnly.setMathModel(candidateMathModel({
    id: `${action}:test`,
    action,
    target: action === "buy_building" ? { buildingId: 0, buyAmount: 1 } : action === "buy_upgrade" ? { id: 0, name: "Upgrade" } : {},
    candidateKind: action
  }));
  runtime.ActionExecutor.execute = async () => {
    executeCount += 1;
    return { ok: false, action, blockedReason: "should_not_execute" };
  };
  runtime.config.autoEnabled = true;
  runtime.config.dryRun = false;
  runtime.config.allowBulkBuildingBuyExecution = false;
  const beforeDryRun = runtime.config.dryRun;
  const result = await runtime.__testOnly.autoTick();
  assert.strictEqual(executeCount, 0, `${action} should be skipped before executor`);
  assert.strictEqual(runtime.config.autoEnabled, true, `${action} should leave auto enabled`);
  assert.strictEqual(runtime.config.dryRun, beforeDryRun, `${action} should not change dryRun`);
  assert.strictEqual(runtime.__testOnly.getConsecutiveExecutorErrors(), 0, `${action} should not count as executor failure`);
  assert.strictEqual(runtime.getLastExecutionResult().skipped, true);
  assert.strictEqual(runtime.getLastExecutionResult().blockedReason, "bulk_buy_disabled");
  assert.strictEqual(game.ObjectsById[0].amount, 0);
  assert(runtime.logs.some((entry) => entry.phase === "auto" && entry.blockedReason === "bulk_buy_disabled" && entry.action === action));
  return result;
}

async function run() {
  {
    const { runtime, document } = loadRuntime();
    assert.doesNotThrow(() => runtime.__testOnly.renderPanel());
    assert(document.getElementById("cookie-clicker-v2-runtime-panel"));
  }

  {
    const { runtime, document, storage } = loadRuntime();
    assert(document.querySelector('[data-action="collapsePanel"]'));
    clickAction(document, "collapsePanel");
    assert.strictEqual(runtime.__testOnly.getPanelUiState().collapsed, true);
    assert.strictEqual(JSON.parse(storage.getItem(PANEL_STATE_KEY)).collapsed, true);
    const pill = document.querySelector('[data-role="collapsed-pill"]');
    assert(pill);
    pill.click();
    assert.strictEqual(runtime.__testOnly.getPanelUiState().collapsed, false);
  }

  {
    const { runtime, document } = loadRuntime();
    clickAction(document, "hidePanel");
    assert.strictEqual(runtime.__testOnly.getPanelUiState().hidden, true);
    const pill = document.querySelector('[data-role="restore-pill"]');
    assert(pill);
    pill.click();
    assert.strictEqual(runtime.__testOnly.getPanelUiState().hidden, false);
  }

  {
    const storage = createStorage();
    const first = loadRuntime({ storage });
    clickTab(first.document, "Combo");
    assert.strictEqual(JSON.parse(storage.getItem(PANEL_STATE_KEY)).selectedTab, "Combo");
    const second = loadRuntime({ storage, document: new FakeDocument() });
    assert.strictEqual(second.runtime.__testOnly.getPanelUiState().selectedTab, "Combo");
  }

  {
    const { runtime, document } = loadRuntime();
    runtime.config.dryRun = false;
    runtime.config.allowFtHoFCast = true;
    runtime.config.allowFtHoFDualCast = true;
    runtime.config.allowWizardTowerSellForDualCast = true;
    runtime.config.allowGodzamokSell = true;
    runtime.config.allowComboBuildingQuantityActions = true;
    runtime.config.allowHighFrequencyClickBurst = true;
    runtime.config.allowBulkBuildingBuyExecution = true;
    runtime.__testOnly.updatePanelUiState({ selectedTab: "Actions" });
    runtime.__testOnly.renderPanel();
    clickAction(document, "safeMode");
    assert.strictEqual(runtime.config.dryRun, true);
    assert.strictEqual(runtime.config.allowFtHoFCast, false);
    assert.strictEqual(runtime.config.allowFtHoFDualCast, false);
    assert.strictEqual(runtime.config.allowWizardTowerSellForDualCast, false);
    assert.strictEqual(runtime.config.allowGodzamokSell, false);
    assert.strictEqual(runtime.config.allowComboBuildingQuantityActions, false);
    assert.strictEqual(runtime.config.allowHighFrequencyClickBurst, false);
    assert.strictEqual(runtime.config.allowBulkBuildingBuyExecution, false);
  }

  {
    const { runtime, document } = loadRuntime();
    runtime.__testOnly.updatePanelUiState({ selectedTab: "Actions" });
    runtime.__testOnly.renderPanel();
    clickAction(document, "setupFtHoFOnly");
    assert.strictEqual(runtime.config.dryRun, true);
    assert.strictEqual(runtime.config.allowFtHoFCast, true);
    assert.strictEqual(runtime.config.allowFtHoFDualCast, false);
    assert.strictEqual(runtime.config.allowWizardTowerSellForDualCast, false);
    assert.strictEqual(runtime.config.allowGodzamokSell, false);
    assert.strictEqual(runtime.config.allowComboBuildingQuantityActions, false);
    assert.strictEqual(runtime.config.allowHighFrequencyClickBurst, false);
  }

  {
    await runAutoPurchaseSkipCase("buy_to_threshold");
    for (const action of ["buy_building", "buy_upgrade", "bulk_buy", "buy_best", "purchase"]) {
      await runAutoPurchaseSkipCase(action);
    }
  }

  {
    const { runtime } = loadRuntime();
    let executeCount = 0;
    runtime.__testOnly.setMathModel(candidateMathModel({ id: "unsupported:test", action: "unsupported_ritual", target: {} }));
    runtime.ActionExecutor.execute = async (candidate) => {
      executeCount += 1;
      return {
        ok: false,
        dryRun: runtime.config.dryRun,
        action: candidate.action,
        candidateId: candidate.id,
        method: "not_supported",
        message: `Action ${candidate.action} is not supported`,
        blockedReason: "not_supported",
        error: null
      };
    };
    runtime.config.autoEnabled = true;
    runtime.config.dryRun = true;
    runtime.config.maxConsecutiveActionFailures = 3;
    await runtime.__testOnly.autoTick();
    assert.strictEqual(executeCount, 1);
    assert.strictEqual(runtime.__testOnly.getConsecutiveExecutorErrors(), 1);
    assert.strictEqual(runtime.config.autoEnabled, true);
    await runtime.__testOnly.autoTick();
    await runtime.__testOnly.autoTick();
    assert.strictEqual(executeCount, 3);
    assert.strictEqual(runtime.config.autoEnabled, false);
  }

  {
    const { runtime, document } = loadRuntime();
    runtime.config.autoEnabled = true;
    runtime.__testOnly.updatePanelUiState({ selectedTab: "Actions" });
    runtime.__testOnly.renderPanel();
    clickAction(document, "stop");
    assert.strictEqual(runtime.config.autoEnabled, false);
  }

  {
    const { runtime } = loadRuntime();
    const result = await runtime.castArmedSafeFtHoF();
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "no_armed_safe_fthof_plan");
  }

  {
    const { runtime } = loadRuntime();
    runtime.__testOnly.setComboStateForTest({
      phase: "ARMED",
      armed: true,
      activePlan: {
        id: "unsafe-wizard",
        steps: [{ id: "sell", action: "sell_wizard_towers_for_dualcast", target: { sellAmount: 1 }, status: "pending", required: true }, castStep()],
        recoveryPlan: {}
      }
    });
    const result = await runtime.castArmedSafeFtHoF();
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "wizard_tower_sell_not_allowed");
  }

  {
    const { runtime } = loadRuntime();
    runtime.__testOnly.setComboStateForTest({
      phase: "ARMED",
      armed: true,
      activePlan: {
        id: "unsafe-godzamok",
        steps: [{ id: "sell", action: "sell_buildings_for_godzamok", target: { sellPlan: [{ buildingId: 2, amount: 1 }] }, status: "pending", required: true }, castStep()],
        recoveryPlan: {}
      }
    });
    const result = await runtime.castArmedSafeFtHoF();
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "godzamok_sell_not_allowed");
  }

  {
    const game = createGame();
    let wrathClicks = 0;
    game.buffs = {};
    game.shimmers = [{ id: "wrath", type: "wrath", wrath: true, pop() { wrathClicks += 1; return true; } }];
    const { runtime } = loadRuntime({ game });
    runtime.config.dryRun = false;
    runtime.config.autoGoldenCookieEnabled = true;
    runtime.config.allowWrathCookieClick = false;
    runtime.config.goldenCookieAllowWrathDuringCombo = false;
    const result = await runtime.clickGoldenCookiesOnceAndRefresh();
    assert.strictEqual(result.clicked, 0);
    assert.strictEqual(wrathClicks, 0);
  }

  {
    const usefulCases = ["Winning streak", "Frenzy", "Elder frenzy", "Dragon Harvest"];
    for (const name of usefulCases) {
      const { runtime } = loadRuntime();
      const diagnostics = runtime.__testOnly.buildActiveBuffDiagnostics({ buffState: { buffs: [{ name, remainingTime: 120 }] } });
      assert.strictEqual(diagnostics.usefulCpsBuff, true, `${name} should be useful`);
      assert(diagnostics.usefulCpsBuffNames.includes(name));
    }
  }

  {
    const notUsefulCases = ["Click frenzy", "Dragonflight", "Lucky", "Cookie storm", "Cookie chain", "Blab", "Ruin", "Clot", "Cursed finger"];
    for (const name of notUsefulCases) {
      const { runtime } = loadRuntime();
      const diagnostics = runtime.__testOnly.buildActiveBuffDiagnostics({ buffState: { buffs: [{ name, remainingTime: 120 }] } });
      assert.strictEqual(diagnostics.usefulCpsBuff, false, `${name} should not satisfy CpS readiness`);
    }
  }

  {
    const { runtime } = loadRuntime();
    const diagnostics = runtime.__testOnly.buildActiveBuffDiagnostics({ buffState: { buffs: [{ name: "  WINNING   STREAK  ", remainingTime: 120 }] } });
    assert.strictEqual(diagnostics.usefulCpsBuff, true);
    assert.strictEqual(diagnostics.usefulCpsBuffNames[0], "  WINNING   STREAK  ");
  }

  {
    const game = createGame();
    game.buffs = { "Winning streak": { name: "Winning streak", time: 300, multCpS: 10 } };
    const { runtime } = loadRuntime({ game });
    const prediction = runtime.checkFtHoFForPanel();
    const readiness = runtime.__testOnly.buildSafeFtHoFReadiness(runtime.getLastGameState(), prediction, null);
    assert.strictEqual(readiness.usefulCpsBuff, true);
    assert(readiness.usefulCpsBuffNames.includes("Winning streak"));
    assert.strictEqual(readiness.ready, true);
    assert(!String(readiness.reason).includes("useful_cps_buff_required"));
    const plan = runtime.planSafeFtHoF();
    assert.strictEqual(plan.ok, true);
    assert.notStrictEqual(runtime.getComboStatus().abortReason, "useful_cps_buff_required");
  }

  {
    const game = createGame();
    game.buffs = { "Winning streak": { name: "Winning streak", time: 300, multCpS: 10 } };
    const { runtime } = loadRuntime({ game });
    runtime.__testOnly.setMathModel({
      predictForceTheHandOfFate(input) {
        return {
          canPredict: true,
          confidence: "unknown",
          reason: "test_unknown_confidence",
          next: { outcome: "Click Frenzy", backfire: false, confidence: "unknown", observedSpellCount: input.totalSpellsCast },
          second: null,
          warnings: [],
          riskFlags: []
        };
      }
    });
    const prediction = runtime.checkFtHoFForPanel();
    const readiness = runtime.__testOnly.buildSafeFtHoFReadiness(runtime.getLastGameState(), prediction, null);
    assert.strictEqual(readiness.ready, false);
    assert.strictEqual(readiness.predictionExact, false);
    assert(String(readiness.reason).includes("prediction_confidence_not_exact"));
    const plan = runtime.planSafeFtHoF();
    assert.strictEqual(plan.ok, false);
  }

  {
    const game = createGame();
    game.buffs = { "Winning streak": { name: "Winning streak", time: 300, multCpS: 10 } };
    const { runtime } = loadRuntime({ game });
    runtime.__testOnly.setMathModel({
      predictForceTheHandOfFate(input) {
        return {
          canPredict: true,
          confidence: "unknown",
          reason: "test_unknown_confidence",
          next: { outcome: "Click Frenzy", backfire: false, confidence: "unknown", observedSpellCount: input.totalSpellsCast },
          second: null,
          warnings: [],
          riskFlags: []
        };
      }
    });
    runtime.__testOnly.setComboStateForTest({
      phase: "ARMED",
      armed: true,
      activePlan: {
        id: "safe-unknown-confidence",
        steps: [castStep()],
        recoveryPlan: {}
      }
    });
    const result = await runtime.castArmedSafeFtHoF();
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.blockedReason, "prediction_confidence_too_low_before_cast");
    assert.strictEqual(game.Objects["Wizard tower"].minigame.spellsCastTotal, 13);
  }

  {
    const game = createGame();
    game.buffs = { "Winning streak": { name: "Winning streak", time: 300, multCpS: 10 } };
    const storage = createStorage();
    const document = new FakeDocument();
    const { runtime } = loadRuntime({ game, storage, document });
    runtime.checkFtHoFForPanel();
    runtime.__testOnly.renderPanel();
    const summaryText = collectText(document.querySelector('[data-role="status-summary"]'));
    assert(summaryText.includes("Winning streak"));
    runtime.__testOnly.updatePanelUiState({ selectedTab: "Actions" });
    runtime.__testOnly.renderPanel();
    clickAction(document, "copyComboStatus");
    await Promise.resolve();
    await Promise.resolve();
    const copied = JSON.parse(storage.getItem("__clipboard"));
    assert.strictEqual(copied.predictedFtHoFOutcome, "Click Frenzy");
    assert.strictEqual(copied.predictionConfidence, "exact");
    assert.strictEqual(copied.predictionReason, "test_exact_prediction");
    assert.strictEqual(copied.fthofPredictionDiagnostics.seedUsedByPredictor, "qaoog");
    assert.strictEqual(copied.fthofPredictionDiagnostics.spellsCastTotalUsedByPredictor, 13);
    assert.strictEqual(copied.fthofPredictionDiagnostics.spellName, "Force the Hand of Fate");
    assert.strictEqual(copied.fthofPredictionDiagnostics.magic, 100);
    assert.strictEqual(copied.fthofPredictionDiagnostics.maxMagic, 100);
    assert.strictEqual(copied.fthofPredictionDiagnostics.spellCost, 33);
    assert.strictEqual(copied.fthofPredictionDiagnostics.failChance, 0.15);
    assert.strictEqual(copied.fthofPredictionDiagnostics.buildingsOwned, 50);
    assert.strictEqual(copied.fthofPredictionDiagnostics.buildingSpecialEligible, true);
    assert(copied.fthofPredictionDiagnostics.activeBuffNames.includes("Winning streak"));
    assert.strictEqual(copied.fthofPredictionDiagnostics.randomTrace[0].label, "test_roll");
    assert.strictEqual(copied.fthofPredictionDiagnostics.branchTrace[0].branch, "test_branch");
    assert(copied.activeBuffDiagnostics.rawActiveBuffNames.includes("Winning streak"));
    assert.strictEqual(copied.activeBuffDiagnostics.usefulCpsBuff, true);
    assert(copied.activeBuffDiagnostics.usefulCpsBuffNames.includes("Winning streak"));
    assert.strictEqual(copied.safeFtHoFReadiness.usefulCpsBuff, true);
  }

  {
    const { runtime } = loadRuntime();
    assert.doesNotThrow(() => runtime.__testOnly.renderPanel());
  }

  {
    const adapterSource = fs.readFileSync(path.join(__dirname, "runtime-adapter.js"), "utf8");
    const renderBody = adapterSource.match(/function renderPanel\(gameState, modelResult\) \{([\s\S]*?)\n  \}/);
    assert(renderBody, "renderPanel body not found");
    assert(!/buildMathModel\s*\(/.test(renderBody[1]), "renderPanel must not call buildMathModel");
    assert(!/captureGameStateV2\s*\(/.test(renderBody[1]), "renderPanel must not call captureGameStateV2");
  }

  console.log("runtime-panel tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
