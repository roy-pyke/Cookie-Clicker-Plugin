const assert = require("assert");
const mathModel = require("./math-modeling-layer.js");

const FIXED_TIME = 1700000000;

function mergeDeep(base, override) {
  if (!override || typeof override !== "object" || Array.isArray(override)) return override === undefined ? base : override;
  const result = Array.isArray(base) ? base.slice() : Object.assign({}, base || {});
  Object.keys(override).forEach((key) => {
    result[key] = mergeDeep(result[key], override[key]);
  });
  return result;
}

function buildBaseFixtureState(overrides = {}) {
  const counts = Array.from({ length: 20 }, (_, index) => (index < 8 ? 10 + index : 0));
  const levels = Array.from({ length: 20 }, (_, index) => (index >= 2 && index <= 7 ? 1 : 0));
  const prices = Array.from({ length: 20 }, (_, index) => (index + 1) * 1000);
  const gameState = {
    economyState: {
      cookies: 1000000,
      bank: 1000000,
      baseCps: 1000,
      liveCps: 7000,
      rawCps: 900,
      cookiesPerClick: 10,
      effectiveClickCps: 100,
      cookiesEarnedThisAscension: 100000000,
      cookiesBakedThisRun: 10000000,
      cookiesBakedAllTime: 10000000000,
      highestUnbuffedCpsThisAscension: 1200
    },
    bankReserveState: {},
    buildingState: {
      buildingCounts: counts,
      buildingLevels: levels,
      buildingPrices: prices,
      buildingSellValues: prices.map((price) => price * 0.25),
      nextBuildingThresholds: []
    },
    upgradeState: {
      ownedUpgrades: [{ id: 1, name: "Get Lucky", type: "golden" }],
      storeUpgrades: [
        { id: 2, name: "Kitten helpers", price: 500000, type: "kitten", isKittenUpgrade: true },
        { id: 9, name: "Mystery upgrade", price: 1000 }
      ],
      affordableStoreUpgrades: [
        { id: 2, name: "Kitten helpers", price: 500000, type: "kitten", isKittenUpgrade: true },
        { id: 9, name: "Mystery upgrade", price: 1000 }
      ],
      visibleButUnaffordableUpgrades: [
        { id: 4, name: "Lucky day", price: 2000000, type: "golden", isGoldenCookieUpgrade: true }
      ],
      lockedKnownUpgrades: [
        { id: 5, name: "Research facility", price: 5000000, type: "research", isResearch: true }
      ],
      nextUnlocks: { buildingThresholdUnlocks: [] }
    },
    achievementMilkState: {
      normalAchievementCount: 100,
      shadowAchievementCount: 3,
      ownedKittenUpgrades: ["Kitten helpers"],
      availableKittenUpgrades: ["Kitten workers"],
      nextAchievementTargets: []
    },
    buffState: {
      buffs: [
        { name: "Frenzy", remainingTime: 60 },
        { name: "Click Frenzy", remainingTime: 10 }
      ]
    },
    shimmerState: {
      shimmersOnScreen: [{ id: "gc1", type: "golden_cookie", remainingTime: 8 }],
      goldenCookieSystem: { clickedCount: 50, missedCount: 5, nextSpawnMin: 120, nextSpawnMax: 300 }
    },
    grandmapocalypseState: {
      grandmapocalypseStage: 1,
      wrinklers: [{ id: 1, phase: "sucking", suckedCookies: 10000, rewardIfPopped: 12000, isSucking: true }]
    },
    pantheonState: { unlocked: true, slots: { diamond: "Godzamok" }, godzamokState: {} },
    grimoireState: {
      unlocked: true,
      currentMagic: 50,
      maxMagic: 100,
      magicRegen: 0.1,
      spellCosts: { forceTheHandOfFate: 60 },
      predictedSpellOutcomes: { nextFtHoF: "Click Frenzy", confidence: "parsed" }
    },
    gardenState: {
      unlocked: true,
      isFrozen: false,
      plants: [{ slot: 1, plantType: "Bakeberry", isMature: true, canHarvest: true, effects: ["cps"] }],
      gardenEffects: { cpsMultiplier: 1.02, milkModifier: 1.01 }
    },
    stockMarketState: {
      unlocked: true,
      loans: { canTakeLoan: true, loanDebuffs: [{ multiplier: 0.8 }] },
      goods: [{ id: 1, name: "Cereal", currentPrice: 10, restingValue: 20 }]
    },
    dragonState: {
      unlocked: true,
      dragonAuras: { primary: "Radiant Appetite", secondary: "Dragonflight" },
      auraSlots: 2,
      canSwitchAura: true,
      switchAuraCost: 100000
    },
    sugarLumpState: { sugarLumps: 2, timeToRipe: 3600, harvestChance: 0.5 },
    seasonState: { currentSeason: "christmas", reindeerState: { onScreen: true, remainingTime: 10 } },
    ascensionState: { prestigeLevel: 100, prestigeGainIfAscendNow: 10, currentRunDuration: 3600 },
    priceModifierState: { globalPriceMultiplier: 1 },
    automationState: {
      clickerEnabled: true,
      clicksPerSecond: 10,
      autoGoldenCookieEnabled: true,
      autoPurchaseEnabled: true,
      autoSpellEnabled: false,
      autoWrinklerEnabled: false,
      mode: "active",
      safetyRules: {
        neverSpendBelowHardReserve: true,
        doNotSellKeyBuildings: true,
        doNotCastBadSpells: true,
        doNotClickWrathDuringUnsafeState: true,
        doNotAscendAutomaticallyWithoutApproval: true
      }
    },
    environmentState: { gameVersion: "test", platform: "web", currentTime: FIXED_TIME, tickRate: 5 }
  };
  return mergeDeep(gameState, overrides);
}

function buildThresholdFixtureState(overrides = {}) {
  const state = buildBaseFixtureState({
    economyState: { cookies: 1000000, bank: 1000000, baseCps: 100, liveCps: 100, rawCps: 100 },
    buildingState: {
      buildingCounts: [49].concat(Array(19).fill(0)),
      buildingPrices: [100].concat(Array.from({ length: 19 }, (_, index) => (index + 2) * 1000)),
      nextBuildingThresholds: [{ buildingId: 0, targetCount: 50, reason: "achievement milk threshold", unlocks: ["achievement"], achievementGain: 10000, milkGain: 1000, kittenGain: 1000, strategicValue: 15000 }]
    },
    achievementMilkState: {
      normalAchievementCount: 50,
      ownedKittenUpgrades: ["Kitten helpers"],
      nextAchievementTargets: [{ achievement: "Own 50 cursors", buildingId: 0, targetCount: 50, remaining: 1, requirement: "building count 50" }]
    },
    buffState: { buffs: [] }
  });
  return mergeDeep(state, overrides);
}

function buildReserveShortfallFixtureState(overrides = {}) {
  return buildBaseFixtureState(mergeDeep({
    economyState: { cookies: 1000, bank: 1000, baseCps: 1000, liveCps: 1000, rawCps: 1000 },
    buffState: { buffs: [] },
    buildingState: { buildingPrices: Array(20).fill(10000000) },
    upgradeState: { affordableStoreUpgrades: [], storeUpgrades: [], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] },
    automationState: { mode: "idle", safetyRules: { neverSpendBelowHardReserve: true } }
  }, overrides));
}

function buildReserveShortfallNoShimmerFixtureState(overrides = {}) {
  return buildReserveShortfallFixtureState(mergeDeep({
    automationState: { autoGoldenCookieEnabled: false },
    shimmerState: { shimmersOnScreen: [] }
  }, overrides));
}

function buildVisibleUpgradeWaitFixtureState() {
  return buildBaseFixtureState({
    economyState: { cookies: 100, bank: 100, baseCps: 1000, liveCps: 1000, rawCps: 1000, cookiesPerClick: 0, effectiveClickCps: 0 },
    buffState: { buffs: [] },
    shimmerState: { shimmersOnScreen: [], goldenCookieSystem: { clickedCount: 0, missedCount: 0 } },
    gardenState: { unlocked: false, isFrozen: true, plants: [], gardenEffects: {} },
    sugarLumpState: { sugarLumps: 0, timeToRipe: "unknown", timeToMature: "unknown", timeToFall: "unknown", harvestChance: 0 },
    buildingState: { buildingPrices: Array(20).fill(9000000) },
    upgradeState: {
      storeUpgrades: [{ id: 44, name: "Lucky day", price: 100000, isGoldenCookieUpgrade: true }],
      affordableStoreUpgrades: [],
      visibleButUnaffordableUpgrades: [{ id: 44, name: "Lucky day", price: 100000, isGoldenCookieUpgrade: true }],
      lockedKnownUpgrades: []
    }
  });
}

function buildLongVisibleUpgradeWaitFixtureState() {
  return buildBaseFixtureState({
    economyState: { cookies: 1000, bank: 1000, baseCps: 1000, liveCps: 1000, rawCps: 1000, cookiesPerClick: 0, effectiveClickCps: 0 },
    bankReserveState: { hardReserve: 0, softReserve: 0, targetCookies: 0 },
    automationState: {
      autoGoldenCookieEnabled: false,
      autoPurchaseEnabled: true,
      autoSpellEnabled: false,
      safetyRules: { neverSpendBelowHardReserve: false }
    },
    buffState: { buffs: [] },
    shimmerState: { shimmersOnScreen: [], goldenCookieSystem: { clickedCount: 0, missedCount: 0 } },
    grimoireState: { unlocked: false, currentMagic: 0, maxMagic: 0, magicRegen: 0, spellCosts: {}, predictedSpellOutcomes: {} },
    buildingState: {
      buildingCounts: Array(20).fill(1000),
      buildingPrices: [100].concat(Array(19).fill(9000000)),
      buildingBaseCps: [1].concat(Array(19).fill(0)),
      buildingEffectiveCps: [1].concat(Array(19).fill(0))
    },
    upgradeState: {
      storeUpgrades: [{ id: 462, name: "Kitten marketeers", price: 1e12, type: "kitten", isKittenUpgrade: true }],
      affordableStoreUpgrades: [],
      visibleButUnaffordableUpgrades: [{ id: 462, name: "Kitten marketeers", price: 1e12, type: "kitten", isKittenUpgrade: true }],
      lockedKnownUpgrades: []
    }
  });
}

function buildUnderReservePurchasableFixtureState() {
  const baseCps = 24e30;
  const bank = 117e33;
  return buildBaseFixtureState({
    economyState: {
      cookies: bank,
      bank,
      baseCps,
      liveCps: baseCps,
      rawCps: baseCps,
      cookiesPerClick: 0,
      effectiveClickCps: 0,
      cookiesEarnedThisAscension: 1e40,
      cookiesBakedThisRun: 1e40,
      cookiesBakedAllTime: 1e42,
      highestUnbuffedCpsThisAscension: baseCps
    },
    bankReserveState: {
      targetCookies: baseCps * 6000,
      hardReserve: baseCps * 6000,
      softReserve: baseCps * 3000,
      reason: "lucky_cap"
    },
    automationState: {
      autoPurchaseEnabled: true,
      autoGoldenCookieEnabled: true,
      autoSpellEnabled: false,
      mode: "active",
      safetyRules: { neverSpendBelowHardReserve: true, doNotSellKeyBuildings: true, doNotCastBadSpells: true }
    },
    buffState: { buffs: [] },
    shimmerState: { shimmersOnScreen: [], goldenCookieSystem: { clickedCount: 100, missedCount: 0, nextSpawnMin: 120, nextSpawnMax: 300 } },
    grimoireState: { unlocked: false, currentMagic: 0, maxMagic: 0, magicRegen: 0, spellCosts: {}, predictedSpellOutcomes: {} },
    gardenState: { unlocked: false, isFrozen: true, plants: [], gardenEffects: {} },
    sugarLumpState: { sugarLumps: 0, timeToRipe: "unknown", timeToMature: "unknown", timeToFall: "unknown", harvestChance: 0 },
    buildingState: {
      buildingCounts: [525, 495, 467, 450, 433, 416, 399, 377, 357, 338, 321, 306, 283, 267, 248, 252, 192, 163, 129, 97],
      buildingPrices: [0.27e30, 0.06e30, 0.03e30, 0.03e30, 0.03e30, 0.03e30, 0.04e30, 0.03e30, 0.03e30, 0.03e30, 0.04e30, 0.06e30, 0.03e30, 0.04e30, 0.03e30, 0.61e30, 0.04e30, 0.1e30, 0.13e30, 0.42e30],
      buildingLevels: Array(20).fill(0),
      nextBuildingThresholds: []
    },
    upgradeState: {
      ownedUpgrades: [{ id: 1, name: "Get Lucky", type: "golden" }],
      storeUpgrades: [],
      affordableStoreUpgrades: [],
      visibleButUnaffordableUpgrades: [],
      lockedKnownUpgrades: [],
      nextUnlocks: { buildingThresholdUnlocks: [] }
    }
  });
}

function buildFrenzyPollutionFixtureState() {
  return buildBaseFixtureState({
    economyState: { cookies: 10000, bank: 10000, baseCps: 100, liveCps: 700, rawCps: 100 },
    buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }] },
    buildingState: { buildingCounts: Array(20).fill(0), buildingPrices: [700].concat(Array(19).fill(1000000)), buildingBaseCps: [0].concat(Array(19).fill(0)), buildingEffectiveCps: [0].concat(Array(19).fill(0)) }
  });
}

function buildComboGodzamokFixtureState(overrides = {}) {
  const effective = [1, 1000].concat(Array(18).fill(1));
  return buildBaseFixtureState(mergeDeep({
    buffState: { buffs: [{ name: "Click Frenzy", remainingTime: 10 }] },
    automationState: { mode: "combo", safetyRules: { doNotSellKeyBuildings: true } },
    buildingState: { buildingCounts: Array(20).fill(100), buildingPrices: Array(20).fill(1000), buildingEffectiveCps: effective },
    pantheonState: { unlocked: true, slots: { diamond: "Godzamok" }, godzamokState: {} }
  }, overrides));
}

function buildUnknownUpgradeFixtureState() {
  return buildBaseFixtureState({
    upgradeState: {
      storeUpgrades: [{ id: 99, name: "Mystery upgrade", price: 1 }],
      affordableStoreUpgrades: [{ id: 99, name: "Mystery upgrade", price: 1 }],
      visibleButUnaffordableUpgrades: [],
      lockedKnownUpgrades: []
    }
  });
}

function buildWrinklerFixtureState() {
  return buildBaseFixtureState({
    automationState: { mode: "idle", autoWrinklerEnabled: false },
    grandmapocalypseState: { wrinklers: [{ id: 1, phase: "sucking", suckedCookies: 100000, rewardIfPopped: 110000, isSucking: true }] }
  });
}

function buildGrimoireFixtureState() {
  return buildBaseFixtureState({
    grimoireState: { unlocked: true, currentMagic: 100, maxMagic: 100, magicRegen: 1, spellCosts: { forceTheHandOfFate: 60 }, predictedSpellOutcomes: { nextFtHoF: "Click Frenzy", confidence: "parsed" } },
    automationState: { autoSpellEnabled: false, safetyRules: { doNotCastBadSpells: true } }
  });
}

function buildExactFtHoFFixtureState(overrides = {}) {
  return buildBaseFixtureState(mergeDeep({
    economyState: { cookies: 1000000, bank: 1000000, baseCps: 1000, liveCps: 7000, rawCps: 1000 },
    buffState: {
      buffs: [
        { name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] },
        { name: "High-five", multiplier: 10, remainingTime: 45, affects: ["building"] }
      ]
    },
    grimoireState: {
      unlocked: true,
      wizardTowerCount: 100,
      wizardTowerLevel: 1,
      currentMagic: 100,
      maxMagic: 100,
      magicRegen: 1,
      fthofFailChance: 0.15,
      fthofRuntimeCheck: { verified: true, reason: "test_runtime_fingerprint" },
      fthofSpellName: "Force the Hand of Fate",
      fthofSpellId: 1,
      spellCosts: { forceTheHandOfFate: 60 },
      castHistory: { totalSpellsCast: 12, spellsCastThisAscension: 12 },
      predictedSpellOutcomes: {
        __testOnlyExactFtHoFOutcomes: [
          { outcome: "Click Frenzy", backfire: false },
          { outcome: "Building Special", backfire: false }
        ]
      }
    },
    automationState: {
      autoSpellEnabled: true,
      allowFtHoFCast: true,
      mode: "combo",
      safetyRules: { neverSpendBelowHardReserve: false, doNotCastBadSpells: false, doNotSellKeyBuildings: true }
    },
    environmentState: { gameVersion: "test", platform: "web", currentTime: FIXED_TIME, tickRate: 5, seed: "seed" }
  }, overrides));
}

function buildAscensionPressureFixtureState() {
  return buildBaseFixtureState({
    automationState: { mode: "ascension_push" },
    ascensionState: { prestigeLevel: 100, prestigeGainIfAscendNow: 900, currentRunDuration: 900000 },
    upgradeState: {
      storeUpgrades: [
        { id: 101, name: "Long payback cookie", price: 10000000, type: "global_cps_multiplier", multiplier: 1.01 },
        { id: 102, name: "Quick payback cookie", price: 10, type: "global_cps_multiplier", multiplier: 2 }
      ],
      affordableStoreUpgrades: [
        { id: 101, name: "Long payback cookie", price: 10000000, type: "global_cps_multiplier", multiplier: 1.01 },
        { id: 102, name: "Quick payback cookie", price: 10, type: "global_cps_multiplier", multiplier: 2 }
      ],
      visibleButUnaffordableUpgrades: [],
      lockedKnownUpgrades: []
    }
  });
}

function buildThresholdUpgradePathFixtureState(overrides = {}) {
  const state = buildBaseFixtureState({
    economyState: { cookies: 1000000, bank: 1000000, baseCps: 1000, liveCps: 1000, rawCps: 1000, effectiveClickCps: 0 },
    bankReserveState: { hardReserve: 0, softReserve: 0, targetCookies: 0 },
    buffState: { buffs: [] },
    shimmerState: { shimmersOnScreen: [], goldenCookieSystem: { clickedCount: 0, missedCount: 0 } },
    grandmapocalypseState: { grandmapocalypseStage: 0, wrinklers: [] },
    pantheonState: { unlocked: true, slots: {}, godzamokState: {} },
    grimoireState: { unlocked: true, currentMagic: 0, maxMagic: 0, magicRegen: 0, spellCosts: {}, predictedSpellOutcomes: {} },
    gardenState: { unlocked: false, isFrozen: true, plants: [], gardenEffects: {} },
    stockMarketState: { unlocked: false, loans: { canTakeLoan: false, loanBuffs: [], loanDebuffs: [] }, goods: [] },
    dragonState: { unlocked: false, dragonAuras: {}, canSwitchAura: false },
    sugarLumpState: { sugarLumps: 0, timeToRipe: "unknown", timeToMature: "unknown", timeToFall: "unknown", harvestChance: 0 },
    buildingState: {
      buildingCounts: [49].concat(Array(19).fill(0)),
      buildingLevels: [20000].concat(Array(19).fill(0)),
      buildingPrices: [100].concat(Array(19).fill(1000000000)),
      buildingSellValues: Array(20).fill(0),
      nextBuildingThresholds: [{ buildingId: 0, targetCount: 50, reason: "threshold unlocks upgrade 5001", unlocks: ["upgrade:5001"], achievementGain: 1000, milkGain: 100, kittenGain: 100, strategicValue: 1000000 }]
    },
    achievementMilkState: { normalAchievementCount: 0, shadowAchievementCount: 0, ownedKittenUpgrades: [], availableKittenUpgrades: [], nextAchievementTargets: [] },
    upgradeState: {
      ownedUpgrades: [],
      storeUpgrades: [],
      affordableStoreUpgrades: [],
      visibleButUnaffordableUpgrades: [],
      lockedKnownUpgrades: [{
        id: 5001,
        name: "Threshold unlocked upgrade",
        price: 500,
        effectType: "global_cps_multiplier",
        multiplier: 2,
        unlockCondition: { buildingId: 0, targetCount: 50 },
        prerequisiteActions: ["building 0 count >= 50"]
      }],
      nextUnlocks: { buildingThresholdUnlocks: [{ buildingId: 0, targetCount: 50, name: "Threshold unlocked upgrade" }] }
    },
    automationState: { autoPurchaseEnabled: true, autoSpellEnabled: false, mode: "active", safetyRules: { neverSpendBelowHardReserve: false, doNotSellKeyBuildings: true, doNotCastBadSpells: true } }
  });
  return mergeDeep(state, overrides);
}

function buildStaleCandidateFixtureState(overrides = {}) {
  const state = buildThresholdUpgradePathFixtureState({
    economyState: { cookies: 10000, bank: 10000, baseCps: 100, liveCps: 100, rawCps: 100 },
    buildingState: {
      buildingCounts: Array(20).fill(0),
      buildingLevels: Array(20).fill(0),
      buildingPrices: [100].concat(Array(19).fill(1000000000)),
      nextBuildingThresholds: []
    },
    upgradeState: { ownedUpgrades: [], storeUpgrades: [], affordableStoreUpgrades: [], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [], nextUnlocks: { buildingThresholdUnlocks: [] } }
  });
  return mergeDeep(state, overrides);
}

function run(gameState, options = {}) {
  return mathModel.buildMathModel(gameState, Object.assign({ currentTime: FIXED_TIME, searchDepth: 2, beamWidth: 4 }, options));
}

function byId(candidates, id) {
  return candidates.find((candidate) => candidate.id === id || candidate.id.includes(id));
}

function approx(actual, expected, epsilon = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} !== ${expected}`);
}

function modelContext(result) {
  return {
    economyModel: result.economyModel,
    priceModel: result.priceModel,
    buildingModel: result.buildingModel,
    upgradeModel: result.upgradeModel,
    achievementMilkModel: result.achievementMilkModel,
    buffModel: result.buffModel,
    shimmerModel: result.shimmerModel,
    bankReserveModel: result.bankReserveModel,
    grandmapocalypseModel: result.grandmapocalypseModel,
    pantheonModel: result.pantheonModel,
    grimoireModel: result.grimoireModel,
    gardenModel: result.gardenModel,
    stockMarketModel: result.stockMarketModel,
    dragonModel: result.dragonModel,
    sugarLumpModel: result.sugarLumpModel,
    seasonModel: result.seasonModel,
    ascensionModel: result.ascensionModel
  };
}

function compactState(gameState, result = run(gameState)) {
  return mathModel.createCompactSimulatedState({ states: gameState, math: {}, summary: {} }, modelContext(result));
}

function derivedState(gameState, options = {}) {
  const result = run(gameState, options);
  return mathModel.deriveModelsForSimulatedState(compactState(gameState, result), modelContext(result));
}

function buildDerivedFixtureState(overrides = {}) {
  const state = buildThresholdUpgradePathFixtureState({
    economyState: { cookies: 100000, bank: 100000, baseCps: 1, liveCps: 1, rawCps: 1, cookiesPerClick: 1, effectiveClickCps: 0 },
    buildingState: {
      buildingCounts: [10].concat(Array(19).fill(0)),
      buildingLevels: Array(20).fill(0),
      buildingPrices: [100].concat(Array(19).fill(1000000000)),
      buildingEffectiveCps: Array(20).fill("unknown"),
      nextBuildingThresholds: []
    },
    achievementMilkState: { normalAchievementCount: 0, shadowAchievementCount: 0, ownedKittenUpgrades: [], availableKittenUpgrades: [], nextAchievementTargets: [] },
    upgradeState: { ownedUpgrades: [], storeUpgrades: [], affordableStoreUpgrades: [], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [], upgradeMetadata: [], nextUnlocks: { buildingThresholdUnlocks: [] } },
    buffState: { buffs: [] }
  });
  return mergeDeep(state, overrides);
}

function testSegmentedEta() {
  const segments = mathModel.buildIncomeProjectionSegments(100, 0, [{ name: "Frenzy", remainingTime: 10, multiplier: 7, affects: ["cps"], confidence: "high" }], 100);
  assert.strictEqual(mathModel.estimateTimeToAfford(8000, 0, segments, 100), 20);
}

function testModelOutputShape() {
  const result = run(buildBaseFixtureState());
  [
    "modelVersion", "generatedAt",
    "normalizedGameStateSummary", "economyModel", "priceModel", "buildingModel", "upgradeModel",
    "achievementMilkModel", "bankReserveModel", "buffModel", "shimmerModel", "grandmapocalypseModel",
    "pantheonModel", "grimoireModel", "gardenModel", "stockMarketModel", "dragonModel", "sugarLumpModel",
    "seasonModel", "ascensionModel", "candidateState", "searchResult", "bestCandidate", "diagnostics"
  ].forEach((key) => assert.ok(Object.prototype.hasOwnProperty.call(result, key), key));
  assert.strictEqual(result.modelVersion, mathModel.MODEL_VERSION);
  assert.strictEqual(result.generatedAt, result.diagnostics.timestamp);
  assert.strictEqual(result.searchResult.algorithm, "beam_search_rederived");
}

function testReserveWaitHasNoViolationPenalty() {
  const result = run(buildReserveShortfallFixtureState());
  const wait = byId(result.candidateState.waitCandidates, "wait:lucky-reserve");
  assert.ok(wait);
  assert.strictEqual(wait.breaksHardReserve, false);
  assert.strictEqual(wait.breaksSoftReserve, false);
  assert.strictEqual(wait.reservePenalty, 0);
}

function testReserveWaitHasRecoveryValue() {
  const wait = byId(run(buildReserveShortfallFixtureState()).candidateState.waitCandidates, "wait:lucky-reserve");
  assert.ok(wait.reserveRecoveryValue > 0);
  assert.ok(wait.scoreBreakdown.positive.reserveRecoveryValue > 0);
  assert.ok(Object.prototype.hasOwnProperty.call(wait.scoreBreakdown.negative, "waitOpportunityCost"));
}

function testReserveConsumingPurchaseBreaksHardReserve() {
  const result = run(buildBaseFixtureState({
    economyState: { cookies: 1000, bank: 1000, baseCps: 1, liveCps: 1, rawCps: 1 },
    bankReserveState: { hardReserve: 950, softReserve: 2000, targetCookies: 2000, reason: "manual_override" },
    buffState: { buffs: [] },
    buildingState: { buildingPrices: Array(20).fill(500) },
    upgradeState: { storeUpgrades: [], affordableStoreUpgrades: [], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [], nextUnlocks: { buildingThresholdUnlocks: [] } },
    automationState: { safetyRules: { neverSpendBelowHardReserve: true } }
  }), { standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 });
  const building = result.candidateState.buildingCandidates.find((candidate) => candidate.cost > 0);
  assert.ok(building.isReserveConsuming);
  assert.ok(building.breaksHardReserve);
  assert.ok(building.riskFlags.includes(mathModel.RISK_FLAGS.breaksHardReserve));
  assert.strictEqual(building.executable, false);
}

function testSoftReservePenalizesButDoesNotAlwaysBlock() {
  const result = run(buildBaseFixtureState({ bankReserveState: { softReserve: 1500000, hardReserve: 10 }, automationState: { safetyRules: { neverSpendBelowHardReserve: false } } }));
  const building = result.candidateState.buildingCandidates.find((candidate) => candidate.breaksSoftReserve && !candidate.breaksHardReserve);
  assert.ok(building);
  assert.ok(building.reservePenalty > 0);
}

function testManualReserveOverrideStillExplained() {
  const result = run(buildBaseFixtureState({ bankReserveState: { targetCookies: 2000000, reason: "manual_override" } }));
  assert.strictEqual(result.bankReserveModel.reason, "manual_override");
  assert.ok(result.bankReserveModel.reserveDiagnostics);
}

function testSimulatedBuyBuildingChangesCountAndBank() {
  const result = run(buildBaseFixtureState());
  const state = mathModel.createCompactSimulatedState({ states: buildBaseFixtureState(), math: {}, summary: {} }, { economyModel: result.economyModel, priceModel: result.priceModel, buildingModel: result.buildingModel, upgradeModel: result.upgradeModel, achievementMilkModel: result.achievementMilkModel, buffModel: result.buffModel, shimmerModel: result.shimmerModel, bankReserveModel: result.bankReserveModel, grandmapocalypseModel: result.grandmapocalypseModel, pantheonModel: result.pantheonModel, grimoireModel: result.grimoireModel, gardenModel: result.gardenModel, stockMarketModel: result.stockMarketModel, dragonModel: result.dragonModel, sugarLumpModel: result.sugarLumpModel, seasonModel: result.seasonModel, ascensionModel: result.ascensionModel });
  const transition = mathModel.applySimulatedAction(state, { action: "buy_building", buildingId: 0, buyAmount: 1, cost: 100 }, result);
  assert.strictEqual(transition.simulatedState.buildingCounts[0], state.buildingCounts[0] + 1);
  assert.strictEqual(transition.simulatedState.bank, state.bank - 100);
}

function testSimulatedWaitIncreasesBankUsingSegments() {
  const result = run(buildBaseFixtureState());
  const transition = mathModel.applySimulatedAction(result.searchResult.bestPath.simulatedState, { action: "wait", timeToComplete: 10 }, result);
  assert.ok(transition.simulatedState.bank > result.searchResult.bestPath.simulatedState.bank);
}

function testSimulatedBuyUpgradeAddsOwnedUpgrade() {
  const result = run(buildBaseFixtureState());
  const transition = mathModel.applySimulatedAction(result.searchResult.bestPath.simulatedState, { action: "buy_upgrade", target: { id: 200, name: "Test upgrade" }, cost: 1, effectModel: { effectType: "global_cps_multiplier", multiplier: 1.01 } }, result);
  assert.ok(transition.simulatedState.ownedUpgradeKeys.has("id:200"));
}

function testTransitionResultHasDiffFields() {
  const candidate = run(buildBaseFixtureState()).candidateState.buildingCandidates[0];
  ["directCpsGain", "effectiveCpsGain", "bankAfterAction", "reserveImpact", "gainSource", "explanation"].forEach((field) => assert.ok(Object.prototype.hasOwnProperty.call(candidate.transitionDiff, field), field));
}

function testTransitionGainSourceIsStateDiffForBuilding() {
  assert.strictEqual(run(buildBaseFixtureState()).candidateState.buildingCandidates[0].gainSource, "state_diff");
}

function testBuy10CostUsesGeometricSeries() {
  const result = run(buildBaseFixtureState({ buildingState: { buildingPrices: [100].concat(Array(19).fill(1000)) } }));
  const candidate = result.candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy10");
  const expected = Array.from({ length: 10 }).reduce((total, _, index) => total + 100 * Math.pow(1.15, index), 0);
  assert.ok(Math.abs(candidate.cost - expected) < 1e-6);
}

function testBuy100CostUsesGeometricSeries() {
  const result = run(buildBaseFixtureState({ buildingState: { buildingPrices: [100].concat(Array(19).fill(1000)) } }));
  const candidate = result.candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy100");
  const expected = Array.from({ length: 100 }).reduce((total, _, index) => total + 100 * Math.pow(1.15, index), 0);
  assert.ok(Math.abs(candidate.cost - expected) < 1e-3);
}

function testBuyToThresholdCandidateGeneratedAt49To50() {
  const candidate = run(buildThresholdFixtureState()).candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy_to_threshold" && item.buyAmount === 1);
  assert.ok(candidate);
}

function testBuyToThresholdKeepsCandidateKindWhenAmountIsOne() {
  const candidate = run(buildThresholdFixtureState()).candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.buyAmount === 1 && item.candidateKind === "buy_to_threshold");
  assert.strictEqual(candidate.candidateKind, "buy_to_threshold");
}

function testBuyToThresholdCanOutrankPlainBuy10OnRoi() {
  const result = run(buildThresholdFixtureState({ buildingState: { buildingCounts: [47].concat(Array(19).fill(0)), nextBuildingThresholds: [{ buildingId: 0, targetCount: 50, achievementGain: 1000000, milkGain: 10000, kittenGain: 10000, strategicValue: 1000000, reason: "concentrated threshold", unlocks: ["achievement"] }] } }));
  const threshold = result.candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy_to_threshold");
  const buy10 = result.candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy10");
  assert.ok(threshold.roi > buy10.roi || threshold.normalizedScore > buy10.normalizedScore);
}

function testBuildingCandidateHasTransitionDiff() {
  assert.ok(run(buildBaseFixtureState()).candidateState.buildingCandidates[0].transitionDiff);
}

function testKittenUpgradeUsesRegistry() {
  const candidate = byId(run(buildBaseFixtureState()).candidateState.upgradeCandidates, "upgrade:2");
  assert.strictEqual(candidate.effectType, "kitten_milk_multiplier");
  assert.notStrictEqual(candidate.confidence, "unknown");
}

function testGoldenCookieUpgradeHasShimmerValueWithoutDirectCps() {
  const candidate = byId(run(buildBaseFixtureState()).candidateState.upgradeCandidates, "upgrade:4");
  assert.strictEqual(candidate.effectType, "golden_cookie_upgrade");
  assert.ok(candidate.shimmerEVGain > 0);
}

function testResearchUpgradeCreatesResearchRouteGain() {
  const candidate = byId(run(buildBaseFixtureState()).candidateState.upgradeCandidates, "upgrade:5");
  assert.strictEqual(candidate.effectType, "research_upgrade");
  assert.ok(candidate.researchRouteGain > 0);
}

function testToggleUpgradeBlockedByDefault() {
  const result = run(buildBaseFixtureState({ upgradeState: { storeUpgrades: [{ id: 7, name: "Golden switch", price: 1, isToggle: true }], affordableStoreUpgrades: [{ id: 7, name: "Golden switch", price: 1, isToggle: true }] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:7");
  assert.strictEqual(candidate.effectType, "toggle_upgrade");
  assert.strictEqual(candidate.executable, false);
}

function testUnknownUpgradePreservedButNotExecutable() {
  const candidate = byId(run(buildUnknownUpgradeFixtureState()).candidateState.upgradeCandidates, "upgrade:99");
  assert.ok(candidate);
  assert.strictEqual(candidate.confidence, "unknown");
  assert.strictEqual(candidate.executable, false);
}

function testUpgradeEffectMatchingPriority() {
  const result = run(buildBaseFixtureState({ upgradeState: { storeUpgrades: [{ id: 8, name: "Kitten but explicit global", price: 1, effectType: "global_cps_multiplier", isKittenUpgrade: true }], affordableStoreUpgrades: [{ id: 8, name: "Kitten but explicit global", price: 1, effectType: "global_cps_multiplier", isKittenUpgrade: true }] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:8");
  assert.strictEqual(candidate.effectType, "global_cps_multiplier");
}

function testLuckyDayRegistryExactName() {
  const result = run(buildBaseFixtureState({ economyState: { cookies: 1000000000, bank: 1000000000 }, upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 201, name: "Lucky day", price: 1 }], affordableStoreUpgrades: [{ id: 201, name: "Lucky day", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:201");
  assert.strictEqual(candidate.effectType, "golden_cookie_upgrade");
  assert.strictEqual(candidate.effectModel.source, "library_name");
  assert.strictEqual(candidate.gainBreakdown.luckyValueGain, result.economyModel.baseCps * 600);
  assert.ok(candidate.gainBreakdown.shimmerEVGain > 0);
  assert.strictEqual(candidate.confidence, "parsed");
  assert.ok(!candidate.riskFlags.includes(mathModel.RISK_FLAGS.unknownUpgradeEffect));
  assert.notStrictEqual(candidate.executable, false);
}

function testSerendipityRegistryExactName() {
  const result = run(buildBaseFixtureState({ upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 202, name: "Serendipity", price: 1 }], affordableStoreUpgrades: [{ id: 202, name: "Serendipity", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:202");
  assert.strictEqual(candidate.effectModel.source, "library_name");
  assert.strictEqual(candidate.gainBreakdown.luckyValueGain, result.economyModel.baseCps * 900);
  assert.strictEqual(candidate.gainBreakdown.comboOverlapGain, result.economyModel.baseCps * 450);
  assert.strictEqual(candidate.confidence, "parsed");
  assert.ok(!candidate.riskFlags.includes(mathModel.RISK_FLAGS.unknownUpgradeEffect));
}

function testGetLuckyHasFrenzyLuckyReserveImpact() {
  const result = run(buildBaseFixtureState({ upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 203, name: "Get Lucky", price: 1 }], affordableStoreUpgrades: [{ id: 203, name: "Get Lucky", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:203");
  assert.strictEqual(candidate.effectModel.source, "library_name");
  assert.strictEqual(candidate.gainBreakdown.reserveTargetChange, result.economyModel.baseCps * 42000);
  assert.ok(candidate.gainBreakdown.frenzyLuckyValueGain > 0);
  assert.strictEqual(candidate.confidence, "parsed");
}

function testKittenUpgradeUsesMilkFormula() {
  const state = buildBaseFixtureState({
    economyState: { baseCps: 1000, liveCps: 1000 },
    gardenState: { isFrozen: true, gardenEffects: {} },
    achievementMilkState: { normalAchievementCount: 100, ownedKittenUpgrades: [], availableKittenUpgrades: [] },
    upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 204, name: "Kitten helpers", price: 1 }], affordableStoreUpgrades: [{ id: 204, name: "Kitten helpers", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] }
  });
  const result = run(state);
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:204");
  approx(candidate.directCpsGain, result.economyModel.baseCps * result.achievementMilkModel.milk * 0.1, 1e-6);
  assert.ok(candidate.gainBreakdown.kittenGain > 0);
  assert.strictEqual(candidate.confidence, "parsed");
}

function testBuildingTierMultiplierUsesAffectedBuildingCps() {
  const effectModel = { effectType: "building_tier_multiplier", affectedBuildings: [0], multiplier: 2 };
  const result = run(buildBaseFixtureState({ buildingState: { buildingEffectiveCps: [10].concat(Array(19).fill(0)) }, upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 205, name: "Cursor doubler", price: 1, effectModel }], affordableStoreUpgrades: [{ id: 205, name: "Cursor doubler", price: 1, effectModel }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:205");
  assert.strictEqual(candidate.effectType, "building_tier_multiplier");
  approx(candidate.directCpsGain, result.buildingModel.buildingEffectiveCps[0], 1e-6);
  assert.ok(candidate.gainBreakdown.futureMarginalGainChange > 0);
  assert.strictEqual(candidate.effectModel.confidence, "exact");
  assert.strictEqual(candidate.confidence, "high");
}

function testSynergyUpgradeUsesBothBuildingCounts() {
  const effectModel = { effectType: "synergy_upgrade", baseBuilding: 0, boostedBuilding: 1 };
  const state = buildBaseFixtureState({ buildingState: { buildingCounts: [10, 20].concat(Array(18).fill(0)), buildingEffectiveCps: [10, 20].concat(Array(18).fill(0)) }, upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 206, name: "Cursor Grandma synergy", price: 1, effectModel }], affordableStoreUpgrades: [{ id: 206, name: "Cursor Grandma synergy", price: 1, effectModel }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } });
  const result = run(state);
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:206");
  const expected = result.buildingModel.buildingEffectiveCps[0] * (0.001 * result.buildingModel.buildingCounts[1]) + result.buildingModel.buildingEffectiveCps[1] * (0.05 * result.buildingModel.buildingCounts[0]);
  approx(candidate.directCpsGain, expected, 1e-6);
  assert.ok(candidate.gainBreakdown.futureMarginalGainChange > 0);
}

function testResearchUpgradeAddsGrandmapocalypseRisk() {
  const result = run(buildBaseFixtureState({ grandmapocalypseState: { grandmapocalypseStage: 0, wrinklers: [] }, upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 207, name: "One Mind", price: 1 }], affordableStoreUpgrades: [{ id: 207, name: "One Mind", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:207");
  assert.strictEqual(candidate.effectType, "research_upgrade");
  assert.ok(candidate.gainBreakdown.grandmapocalypseRouteValue > 0);
  assert.ok(candidate.riskFlags.includes(mathModel.RISK_FLAGS.grandmapocalypseTransition));
  assert.strictEqual(candidate.confidence, "parsed");
}

function testGoldenSwitchBlockedAsToggle() {
  const result = run(buildBaseFixtureState({ upgradeState: { ownedUpgrades: [], storeUpgrades: [{ id: 208, name: "Golden switch", price: 1 }], affordableStoreUpgrades: [{ id: 208, name: "Golden switch", price: 1 }], visibleButUnaffordableUpgrades: [], lockedKnownUpgrades: [] } }));
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:208");
  assert.strictEqual(candidate.effectType, "toggle_upgrade");
  assert.strictEqual(candidate.executable, false);
  assert.ok(candidate.riskFlags.includes(mathModel.RISK_FLAGS.unsafeToggle));
  assert.ok(/toggle upgrades are non-executable/i.test(candidate.blockedReason));
}

function testUnknownUpgradeStillBlocked() {
  const result = run(buildUnknownUpgradeFixtureState());
  const candidate = byId(result.candidateState.upgradeCandidates, "upgrade:99");
  assert.strictEqual(candidate.effectType, "unknown_upgrade");
  assert.strictEqual(candidate.executable, false);
  assert.ok(candidate.riskFlags.includes(mathModel.RISK_FLAGS.unknownUpgradeEffect));
  assert.ok(/unknown upgrade effect/i.test(candidate.blockedReason));
  assert.ok(result.diagnostics.whyBlocked.some((text) => /upgrade:99|unknown upgrade effect/i.test(text)));
}

function testProductionCandidateScoreBreakdown() {
  const candidate = run(buildBaseFixtureState()).candidateState.buildingCandidates[0];
  assert.ok(candidate.scoreBreakdown.positive);
  assert.ok(candidate.scoreBreakdown.negative);
}

function testWaitCandidateScoreBreakdown() {
  const candidate = byId(run(buildReserveShortfallFixtureState()).candidateState.waitCandidates, "wait:lucky-reserve");
  assert.ok(candidate.scoreBreakdown.positive.reserveRecoveryValue > 0);
}

function testComboCandidateUsesComboWindow() {
  const candidate = run(buildComboGodzamokFixtureState()).candidateState.comboCandidates[0];
  assert.ok(Object.prototype.hasOwnProperty.call(candidate.scoreBreakdown.positive, "remainingComboWindowValue"));
}

function testComboFrenzyOnlyScore() {
  const result = run(buildBaseFixtureState({ buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }] } }));
  assert.ok(result.comboOrchestrationState.comboScore >= 40);
  assert.notStrictEqual(result.comboOrchestrationState.comboTier, "good");
}

function testComboFrenzyBuildingSpecialClickFrenzyGodCombo() {
  const result = run(buildBaseFixtureState({
    buffState: {
      buffs: [
        { name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] },
        { name: "High-five", multiplier: 10, remainingTime: 40, affects: ["building"] },
        { name: "Click Frenzy", multiplier: 777, remainingTime: 20, affects: ["click"] }
      ]
    }
  }));
  assert.ok(result.comboOrchestrationState.comboScore >= 1000);
  assert.strictEqual(result.comboOrchestrationState.comboTier, "god_combo");
}

function testComboClotReducesScore() {
  const frenzy = run(buildBaseFixtureState({ buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }] } }));
  const clot = run(buildBaseFixtureState({ buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }, { name: "Clot", multiplier: 0.5, remainingTime: 60, affects: ["cps"], isNegative: true }] } }));
  assert.ok(clot.comboOrchestrationState.comboScore < frenzy.comboOrchestrationState.comboScore);
}

function testComboClickFrenzyStartsClickPlan() {
  const result = run(buildBaseFixtureState({ buffState: { buffs: [{ name: "Click Frenzy", multiplier: 777, remainingTime: 10, affects: ["click"] }] } }));
  assert.strictEqual(result.comboOrchestrationState.highFrequencyClickPlan.shouldClick, true);
}

function testComboLowScoreDoesNotClick() {
  const result = run(buildBaseFixtureState({ buffState: { buffs: [] } }));
  assert.strictEqual(result.comboOrchestrationState.highFrequencyClickPlan.shouldClick, false);
}

function testFtHoFPredictorMissingSeed() {
  const prediction = mathModel.predictForceTheHandOfFate({ totalSpellsCast: 1 }, {});
  assert.strictEqual(prediction.canPredict, false);
  assert.strictEqual(prediction.confidence, "unknown");
  assert.ok(prediction.warnings.includes("missing_seed"));
}

function testFtHoFPredictorMissingSpellCount() {
  const prediction = mathModel.predictForceTheHandOfFate({ seed: "seed" }, {});
  assert.strictEqual(prediction.canPredict, false);
  assert.ok(prediction.warnings.includes("missing_total_spells_cast"));
}

function testFtHoFExactMockedOutcome() {
  const prediction = mathModel.predictForceTheHandOfFate({ seed: "seed", totalSpellsCast: 1 }, { __testOnlyExactFtHoFOutcomes: [{ outcome: "Click Frenzy", backfire: false }] });
  assert.strictEqual(prediction.canPredict, true);
  assert.strictEqual(prediction.confidence, "exact");
  assert.strictEqual(prediction.next.outcome, "Click Frenzy");
  assert.strictEqual(prediction.next.valueTier, "S");
}

function testFtHoFExactDeterministicPrediction() {
  const input = {
    seed: "abcde",
    totalSpellsCast: 2,
    currentSeason: "",
    goldenCookiesOnScreen: 0,
    wrathCookiesOnScreen: 0,
    buildingsOwned: 100,
    activeBuffNames: [],
    dragonflightActive: false,
    diminishIneptitudeActive: false,
    supremeIntellectActive: false,
    currentMagic: 100,
    maxMagic: 100,
    wizardTowerCount: 100,
    wizardTowerLevel: 1,
    fthofCost: 70,
    failChance: 0.15,
    runtimeAlgorithmVerified: true,
    runtimeAlgorithmReason: "test_runtime_fingerprint",
    spellName: "Force the Hand of Fate",
    spellId: 1
  };
  const before = JSON.stringify(input);
  const prediction = mathModel.predictForceTheHandOfFate(input, {});
  assert.strictEqual(prediction.canPredict, true);
  assert.strictEqual(prediction.confidence, "exact");
  assert.strictEqual(prediction.next.outcome, "Click Frenzy");
  assert.strictEqual(prediction.next.isClickBuff, true);
  assert.strictEqual(prediction.next.isCpsBuff, false);
  assert.ok(prediction.second);
  assert.ok(prediction.seasonVariants.some((variant) => variant.season === "halloween"));
  assert.strictEqual(JSON.stringify(input), before);
}

function testFtHoFExactBackfirePrediction() {
  const prediction = mathModel.predictForceTheHandOfFate({
    seed: "seed",
    totalSpellsCast: 0,
    currentSeason: "",
    goldenCookiesOnScreen: 0,
    wrathCookiesOnScreen: 0,
    buildingsOwned: 100,
    activeBuffNames: [],
    dragonflightActive: false,
    diminishIneptitudeActive: false,
    supremeIntellectActive: false,
    currentMagic: 100,
    maxMagic: 100,
    wizardTowerCount: 100,
    wizardTowerLevel: 1,
    fthofCost: 70,
    failChance: 0.15,
    runtimeAlgorithmVerified: true,
    runtimeAlgorithmReason: "test_runtime_fingerprint",
    spellName: "Force the Hand of Fate",
    spellId: 1
  }, {});
  assert.strictEqual(prediction.next.backfire, true);
  assert.ok(prediction.riskFlags.includes(mathModel.RISK_FLAGS.spellBackfireRisk));
}

function testFtHoFPredictorUnsafeWithoutRuntimeVerification() {
  const prediction = mathModel.predictForceTheHandOfFate({
    seed: "abcde",
    totalSpellsCast: 2,
    currentSeason: "",
    goldenCookiesOnScreen: 0,
    wrathCookiesOnScreen: 0,
    buildingsOwned: 100,
    activeBuffNames: [],
    dragonflightActive: false,
    diminishIneptitudeActive: false,
    supremeIntellectActive: false,
    currentMagic: 100,
    maxMagic: 100,
    wizardTowerCount: 100,
    wizardTowerLevel: 1,
    fthofCost: 70,
    failChance: 0.15
  }, {});
  assert.strictEqual(prediction.canPredict, false);
  assert.strictEqual(prediction.confidence, "unsafe");
  assert.strictEqual(prediction.reason, "fthof_runtime_algorithm_not_verified");
}

function testFtHoFUnknownPredictionBlocksCandidate() {
  const result = run(buildGrimoireFixtureState({ environmentState: { seed: null }, grimoireState: { castHistory: { totalSpellsCast: null } } }));
  const spell = result.candidateState.comboCandidates.find((candidate) => candidate.action === "cast_spell");
  assert.ok(spell);
  assert.strictEqual(spell.executable, false);
  assert.ok(/autoSpellEnabled|prediction|trust|seed/i.test(spell.blockedReason));
}

function testFtHoFBackfireAddsRisk() {
  const result = run(buildExactFtHoFFixtureState({
    grimoireState: { predictedSpellOutcomes: { __testOnlyExactFtHoFOutcomes: [{ outcome: "Ruin", backfire: true }] } }
  }), { allowFtHoFCast: true });
  const spell = result.candidateState.comboCandidates.find((candidate) => candidate.action === "cast_spell");
  assert.ok(spell.riskFlags.includes(mathModel.RISK_FLAGS.spellBackfireRisk));
  assert.strictEqual(spell.executable, false);
}

function testFtHoFExecutableWhenExactAndAllowed() {
  const result = run(buildExactFtHoFFixtureState(), { allowFtHoFCast: true });
  const spell = result.candidateState.comboCandidates.find((candidate) => candidate.action === "cast_spell");
  assert.ok(spell);
  assert.strictEqual(spell.executable, true);
  assert.strictEqual(spell.target.predictedOutcome, "Click Frenzy");
}

function testFtHoFInsufficientMagicBlocks() {
  const result = run(buildExactFtHoFFixtureState({ grimoireState: { currentMagic: 10 } }), { allowFtHoFCast: true });
  const spell = result.candidateState.comboCandidates.find((candidate) => candidate.action === "cast_spell");
  assert.strictEqual(spell.executable, false);
  assert.strictEqual(spell.blockedReason, "insufficient_magic");
}

function testWizardTowerMaxMagicFormula() {
  assert.strictEqual(mathModel.computeWizardTowerMaxMagic({ wizardTowerCount: 1, wizardTowerLevel: 1 }), 5);
  assert.strictEqual(mathModel.computeWizardTowerMaxMagic({ wizardTowerCount: 100, wizardTowerLevel: 1 }), 50);
}

function testFtHoFCostFormula() {
  assert.strictEqual(mathModel.computeFtHoFCost({ maxMagic: 100 }), 70);
  assert.strictEqual(mathModel.computeFtHoFCost({ maxMagic: 100, supremeIntellectAuraMult: 1 }), 63);
}

function testWizardDualCastPlannerPossibleWithExactFormula() {
  const result = run(buildExactFtHoFFixtureState({
    grimoireState: { wizardTowerCount: 600, wizardTowerLevel: 1, currentMagic: 145, maxMagic: 106, spellCosts: { forceTheHandOfFate: 73 } }
  }));
  const plan = result.comboOrchestrationState.towerDualCastPlan;
  assert.strictEqual(plan.possible, true);
  assert.strictEqual(plan.wizardTowersToSell, 17);
  assert.strictEqual(plan.targetWizardTowersAfterSell, 583);
  assert.strictEqual(plan.secondCastCostAfterSell <= plan.magicRemainingAfterFirstCast, true);
}

function testWizardDualCastPlannerRespectsMinKeep() {
  const plan = mathModel.planWizardTowerDualCast({ states: {}, math: {} }, { unlocked: true, wizardTowerCount: 1, wizardTowerLevel: 1, currentMagic: 100, maxMagic: 100, spellCosts: { forceTheHandOfFate: 60 } }, null, Object.assign({}, mathModel.DEFAULT_CONFIG, { wizardTowerMinKeep: 1 }));
  assert.strictEqual(plan.possible, false);
  assert.strictEqual(plan.reason, "wizardTowerMinKeep");
}

function testWizardDualCastPlannerImpossibleAfterSafeSell() {
  const plan = mathModel.planWizardTowerDualCast({ states: {}, math: {} }, { unlocked: true, wizardTowerCount: 100, wizardTowerLevel: 1, currentMagic: 70, maxMagic: 50, spellCosts: { forceTheHandOfFate: 40 } }, null, Object.assign({}, mathModel.DEFAULT_CONFIG, { wizardTowerMinKeep: 90, wizardTowerMaxSellForDualCast: 10 }));
  assert.strictEqual(plan.possible, false);
  assert.strictEqual(plan.reason, "no_target_count_allows_second_cast");
}

function testWizardDualCastCandidateBlockedWithoutFlags() {
  const result = run(buildExactFtHoFFixtureState({
    grimoireState: { wizardTowerCount: 600, wizardTowerLevel: 1, currentMagic: 120, maxMagic: 106, spellCosts: { forceTheHandOfFate: 73 } }
  }));
  const tower = result.candidateState.comboCandidates.find((candidate) => candidate.action === "sell_wizard_towers_for_dualcast");
  assert.ok(tower);
  assert.strictEqual(tower.executable, false);
  assert.ok(/allowWizardTowerSellForDualCast|allowFtHoFDualCast/.test(tower.blockedReason));
}

function testGodzamokComboPlanProtectsAndAllowsDefaultBuildings() {
  const result = run(buildComboGodzamokFixtureState({
    buffState: { buffs: [{ name: "Click Frenzy", multiplier: 777, remainingTime: 10, affects: ["click"] }, { name: "Frenzy", multiplier: 7, remainingTime: 10, affects: ["cps"] }, { name: "High-five", multiplier: 10, remainingTime: 10, affects: ["building"] }] }
  }));
  const plan = result.comboOrchestrationState.godzamokPlan.sellPlan;
  [0, 1, 6, 7, 19].forEach((id) => assert.strictEqual(plan.find((entry) => entry.buildingId === id).protected, true));
  [2, 3, 4, 5, 8, 9].forEach((id) => assert.ok(plan.find((entry) => entry.buildingId === id)));
  assert.ok(plan.some((entry) => entry.protected === false && entry.amount > 0));
}

function testGodzamokHighContributionProtected() {
  const result = run(buildComboGodzamokFixtureState({
    buffState: { buffs: [{ name: "Click Frenzy", multiplier: 777, remainingTime: 10, affects: ["click"] }, { name: "Frenzy", multiplier: 7, remainingTime: 10, affects: ["cps"] }, { name: "High-five", multiplier: 10, remainingTime: 10, affects: ["building"] }] }
  }));
  const protectedEntry = result.comboOrchestrationState.godzamokPlan.sellPlan.find((entry) => entry.cpsContribution > 0.05);
  assert.ok(protectedEntry);
  assert.strictEqual(protectedEntry.protected, true);
}

function testGodzamokCandidateBlockedByFlagsAndExecutableWhenAllowed() {
  const state = buildComboGodzamokFixtureState({
    automationState: { mode: "combo", safetyRules: { neverSpendBelowHardReserve: false, doNotSellKeyBuildings: false } }
  });
  const blocked = run(state, { comboMinimumScoreToExecute: 250 });
  const blockedCandidate = blocked.candidateState.comboCandidates.find((candidate) => candidate.action === "sell_buildings_for_godzamok");
  assert.ok(blockedCandidate);
  assert.strictEqual(blockedCandidate.executable, false);
  assert.strictEqual(blockedCandidate.blockedReason, "allowGodzamokSell=false");
  const executable = run(state, { comboMinimumScoreToExecute: 250, allowGodzamokSell: true, allowComboBuildingQuantityActions: true });
  const candidate = executable.candidateState.comboCandidates.find((item) => item.action === "sell_buildings_for_godzamok");
  assert.strictEqual(candidate.executable, true);
  [0, 1, 6, 7, 19].forEach((id) => assert.strictEqual(candidate.target.sellPlan.some((entry) => entry.buildingId === id), false));
}

function testGodzamokTotalSoldRespectsCap() {
  const result = run(buildComboGodzamokFixtureState({
    automationState: { mode: "combo", safetyRules: { neverSpendBelowHardReserve: false, doNotSellKeyBuildings: false } }
  }), { comboMinimumScoreToExecute: 250, godzamokMaxTotalBuildingsSold: 25 });
  assert.ok(result.comboOrchestrationState.godzamokPlan.totalBuildingsToSell <= 25);
}

function testUnknownCandidateCannotWinBestCandidate() {
  const result = run(buildUnknownUpgradeFixtureState());
  assert.notStrictEqual(result.bestCandidate.id, "upgrade:99");
}

function testExecutionPriorityIdleMode() {
  const result = run(buildReserveShortfallFixtureState());
  const wait = byId(result.candidateState.waitCandidates, "wait:lucky-reserve");
  assert.strictEqual(wait.executionPriority, 1);
}

function testExecutionPriorityComboMode() {
  const combo = run(buildComboGodzamokFixtureState()).candidateState.comboCandidates[0];
  assert.strictEqual(combo.executionPriority, 1);
}

function testDerivedSimulatedStateAppliesGlobalUpgradeMultiplier() {
  const derived = derivedState(buildDerivedFixtureState({ upgradeState: { ownedUpgrades: [{ id: 301, name: "Double cookies", effectType: "global_cps_multiplier", multiplier: 2 }], upgradeMetadata: [{ id: 301, name: "Double cookies", effectType: "global_cps_multiplier", multiplier: 2 }] } }));
  approx(derived.longTermBaseCps, sumForTest(derived.rawBuildingCps) * 2, 1e-6);
}

function testDerivedSimulatedStateAppliesBuildingTierUpgrade() {
  const effectModel = { effectType: "building_tier_multiplier", affectedBuildings: [0], multiplier: 2 };
  const derived = derivedState(buildDerivedFixtureState({ upgradeState: { ownedUpgrades: [{ id: 302, name: "Cursor doubler", effectModel }], upgradeMetadata: [{ id: 302, name: "Cursor doubler", effectModel }] } }));
  approx(derived.buildingEffectiveCps[0], derived.rawBuildingCps[0] * 2, 1e-6);
}

function testDerivedSimulatedStateAppliesKittenMilkMultiplier() {
  const derived = derivedState(buildDerivedFixtureState({
    achievementMilkState: { normalAchievementCount: 100, milk: "unknown" },
    upgradeState: { ownedUpgrades: [{ id: 303, name: "Kitten helpers" }], upgradeMetadata: [{ id: 303, name: "Kitten helpers" }] }
  }));
  assert.ok(derived.milk >= 4);
  assert.ok(derived.kittenMultiplier > 1);
  assert.ok(derived.longTermBaseCps > sumForTest(derived.rawBuildingCps));
}

function testDerivedSimulatedStateDoesNotApplyFrenzyToBaseCps() {
  const base = derivedState(buildDerivedFixtureState());
  const frenzy = derivedState(buildDerivedFixtureState({ buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }] } }));
  approx(frenzy.longTermBaseCps, base.longTermBaseCps, 1e-9);
}

function testDerivedSimulatedStateAppliesFrenzyToLiveCps() {
  const frenzy = derivedState(buildDerivedFixtureState({ buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }] } }));
  approx(frenzy.shortTermLiveCps, frenzy.longTermBaseCps * 7, 1e-9);
}

function testDerivedSimulatedStateComputesComboReadiness() {
  const derived = derivedState(buildDerivedFixtureState({
    buffState: { buffs: [{ name: "Frenzy", multiplier: 7, remainingTime: 60, affects: ["cps"] }, { name: "Click Frenzy", multiplier: 777, remainingTime: 10, affects: ["click"] }] },
    pantheonState: { unlocked: true, slots: { diamond: "Godzamok" }, godzamokState: { isSlotted: true } },
    grimoireState: { unlocked: true, currentMagic: 100, maxMagic: 100, spellCosts: { forceTheHandOfFate: 60 }, predictedSpellOutcomes: { nextFtHoF: "Click Frenzy" } },
    gardenState: { unlocked: true, isFrozen: false, plants: [{ plantType: "Bakeberry", isMature: true, canHarvest: true, effects: ["cps"] }] },
    stockMarketState: { unlocked: true, loans: { canTakeLoan: true, loanBuffs: [], loanDebuffs: [] } }
  }));
  assert.ok(derived.comboReadiness.score >= 5);
  assert.strictEqual(derived.comboReadiness.clickBuffActive, true);
  assert.strictEqual(derived.comboReadiness.cpsBuffActive, true);
}

function testDerivedSimulatedStateComputesWrinklerValue() {
  const derived = derivedState(buildDerivedFixtureState({ grandmapocalypseState: { wrinklers: [{ id: 1, phase: "sucking", suckedCookies: 1000, rewardIfPopped: 1100, isSucking: true }] } }));
  assert.strictEqual(derived.wrinklerValue.totalSuckedCookies, 1000);
  assert.strictEqual(derived.wrinklerValue.totalRewardIfPopped, 1100);
  assert.ok(derived.wrinklerValue.holdValue >= derived.wrinklerValue.popNowValue);
}

function testDerivedSimulatedStateHasDerivationSources() {
  const derived = derivedState(buildDerivedFixtureState());
  ["rawBuildingCps", "buildingEffectiveCps", "milk", "kittenMultiplier", "baseCps", "liveCps", "cookiesPerClick", "shimmerEV", "comboReadiness", "wrinklerValue", "ascensionPressure"].forEach((key) => assert.ok(derived.derivationSources[key], key));
}

function sumForTest(values) {
  return values.reduce((total, value) => total + value, 0);
}

function testNoExecutableFallsBackToReserveOrWait() {
  const result = run(buildReserveShortfallNoShimmerFixtureState({
    automationState: { autoPurchaseEnabled: false }
  }));
  assert.ok(["wait", "reserve", "observe"].some((word) => result.bestCandidate.action.includes(word) || result.bestCandidate.type === word));
}

function testBeamSearchRederivesCandidatesAfterFirstAction() {
  const result = run(buildThresholdUpgradePathFixtureState(), { searchDepth: 2, beamWidth: 12, buildingSlotCount: 1, waitCandidateLimit: 0, standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 });
  assert.strictEqual(result.searchResult.algorithm, "beam_search_rederived");
  const rootThreshold = result.searchResult.rootCandidateSummary.find((candidate) => candidate.buildingId === 0 && candidate.candidateKind === "buy_to_threshold");
  assert.ok(rootThreshold);
  const firstLayer = result.searchResult.pathAudits.find((audit) => audit.depth === 0 && /building:0/.test(audit.action));
  assert.ok(firstLayer);
  assert.ok(firstLayer.diff.thresholdCrossed.includes(50));
  const unlockText = JSON.stringify(firstLayer.diff.upgradeUnlocks.concat(firstLayer.diff.chainUnlocks));
  const secondDepth = result.searchResult.perDepthCandidateSummaries.find((summary) => summary.depth === 1 && summary.source === "rederived_from_simulated_node" && /upgrade:5001/.test(JSON.stringify(summary)));
  assert.ok(/5001/.test(unlockText) || /upgrade:5001/.test(JSON.stringify(secondDepth)));
  assert.ok(secondDepth);
  assert.ok(secondDepth.rawCandidateIds.includes("upgrade:5001") || secondDepth.candidateIds.includes("upgrade:5001"));
}

function testBeamSearchFindsBuildingThenUpgradePath() {
  const result = run(buildThresholdUpgradePathFixtureState(), { searchDepth: 2, beamWidth: 12, buildingSlotCount: 1, waitCandidateLimit: 0, standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 });
  const path = result.searchResult.bestPath.path;
  assert.ok(path.length >= 2, JSON.stringify(path.map((candidate) => candidate.id)));
  assert.ok(path[0].buildingId === 0 && (path[0].candidateKind === "buy_to_threshold" || path[0].action === "buy_building"));
  assert.strictEqual(path[1].id, "upgrade:5001");
}

function testBeamSearchDoesNotReuseStaleCandidate() {
  const result = run(buildStaleCandidateFixtureState(), { searchDepth: 2, beamWidth: 8, buildingSlotCount: 1, waitCandidateLimit: 0, standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 });
  const firstLayer = result.searchResult.pathAudits.find((audit) => audit.depth === 0 && audit.action === "building:0:buy1:x1");
  assert.ok(firstLayer);
  assert.strictEqual(firstLayer.before.buildingCounts[0], 0);
  assert.strictEqual(firstLayer.after.buildingCounts[0], 1);
  const secondDepth = result.searchResult.perDepthCandidateSummaries.find((summary) => summary.depth === 1 && summary.source === "rederived_from_simulated_node" && summary.simulatedStateSummary.buildingCounts[0] === 1);
  assert.ok(secondDepth);
  const secondBuy1 = secondDepth.candidates.find((candidate) => candidate.id === "building:0:buy1:x1");
  assert.ok(secondBuy1);
  approx(secondBuy1.cost, 115);
  assert.strictEqual(secondBuy1.simulatedBuildingCounts[0], 1);
  assert.ok(/count before action is 1/.test(secondBuy1.reason));
}

function testBeamSearchPathAuditExists() {
  assert.ok(run(buildBaseFixtureState()).searchResult.pathAudits.length > 0);
}

function testSearchResultAlgorithmNameUpdated() {
  assert.strictEqual(run(buildBaseFixtureState()).searchResult.algorithm, "beam_search_rederived");
}

function testBeamSearchFallsBackWhenAllCandidatesBlocked() {
  const result = run(buildUnknownUpgradeFixtureState({ automationState: { autoPurchaseEnabled: false }, buildingState: { buildingPrices: Array(20).fill(999999999) } }));
  assert.ok(result.searchResult.bestCandidate || result.bestCandidate);
}

function testDiagnosticsDecisionTraceExists() {
  assert.ok(run(buildBaseFixtureState()).diagnostics.decisionTrace.length >= 10);
}

function testDiagnosticsReserveAuditExplainsWait() {
  const audit = run(buildReserveShortfallFixtureState()).diagnostics.reserveAudit;
  assert.ok(audit.reserveShortfall > 0);
  assert.ok(audit.reserveWaitScoreExplanation.length > 0);
}

function testDiagnosticsScoreAuditHasPositiveAndNegative() {
  const audit = run(buildBaseFixtureState()).diagnostics.scoreAudit[0];
  assert.ok(audit.positive);
  assert.ok(audit.negative);
}

function testDiagnosticsTransitionAuditTracksBestPath() {
  assert.ok(run(buildBaseFixtureState()).diagnostics.transitionAudit.length > 0);
}

function testDiagnosticsWhyBlockedForUnknownUpgrade() {
  const result = run(buildUnknownUpgradeFixtureState());
  assert.ok(result.diagnostics.whyBlocked.some((text) => text.includes("unknown")));
}

function testDecisionTraceUsesObjectSteps() {
  const trace = run(buildBaseFixtureState()).diagnostics.decisionTrace;
  const titles = trace.map((step) => step.title);
  ["normalized_state", "economy", "reserve", "buffs", "top_building_candidates", "top_upgrade_candidates", "top_chain_candidates", "top_wait_candidates", "top_combo_candidates", "blocked_candidates", "search_result", "selected_best_candidate"].forEach((title) => assert.ok(titles.includes(title), title));
  trace.forEach((step) => {
    assert.ok(Object.prototype.hasOwnProperty.call(step, "step"));
    assert.ok(Object.prototype.hasOwnProperty.call(step, "summary"));
    assert.ok(Object.prototype.hasOwnProperty.call(step, "data"));
  });
}

function testWhyNotBuyNowExplainsSkippedProduction() {
  const text = run(buildReserveShortfallFixtureState()).diagnostics.whyNotBuyNow;
  assert.ok(/Top affordable production candidate=/.test(text));
  assert.ok(/breaksReserve=/.test(text));
  assert.ok(/final reason/i.test(text));
}

function testWhyWaitExplainsReserveRecovery() {
  const text = run(buildReserveShortfallNoShimmerFixtureState()).diagnostics.whyWait;
  assert.ok(/reserveRecoveryValue=/.test(text));
  assert.ok(/waitOpportunityCost=/.test(text));
  assert.ok(/expectedLuckyRecovery=/.test(text));
}

function testWhyReserveIncludesShortfallAndRecovery() {
  const text = run(buildReserveShortfallFixtureState()).diagnostics.whyReserve;
  assert.ok(/currentBank=/.test(text));
  assert.ok(/hardReserve=/.test(text));
  assert.ok(/softReserve=/.test(text));
  assert.ok(/shortfall=/.test(text));
  assert.ok(/expectedRecoveryTime=/.test(text));
}

function testWhyBlockedIncludesRiskAndSafety() {
  const result = run(buildGrimoireFixtureState());
  assert.ok(result.diagnostics.whyBlocked.some((text) => /combo:cast:fthof/.test(text) && /riskFlags=/.test(text) && /safetyRule=/.test(text) && /confidence=/.test(text)));
}

function testWhyThisCandidateIncludesScoreComponents() {
  const text = run(buildBaseFixtureState()).diagnostics.whyThisCandidate;
  assert.ok(/Top positive score components=/.test(text));
  assert.ok(/Top negative score components=/.test(text));
  assert.ok(/Reserve impact/.test(text));
  assert.ok(/Search path=/.test(text));
}

function testScoreAuditNumericPositiveNegative() {
  const audit = run(buildBaseFixtureState()).diagnostics.scoreAudit[0];
  assert.strictEqual(typeof Object.values(audit.positive)[0], "number");
  assert.strictEqual(typeof Object.values(audit.negative)[0], "number");
  assert.ok(Object.prototype.hasOwnProperty.call(audit, "executionPriority"));
  assert.ok(Object.prototype.hasOwnProperty.call(audit, "reason"));
}

function testSearchAuditIncludesPerDepthCandidateSummaries() {
  const audit = run(buildThresholdUpgradePathFixtureState(), { searchDepth: 2, beamWidth: 12, buildingSlotCount: 1, waitCandidateLimit: 0, standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 }).diagnostics.searchAudit;
  assert.strictEqual(audit.algorithm, "beam_search_rederived");
  assert.ok(audit.perDepthCandidateSummaries.some((summary) => summary.source === "root_candidates"));
  assert.ok(audit.perDepthCandidateSummaries.some((summary) => summary.source === "rederived_from_simulated_node"));
}

function testStrategyFrenzyDoesNotPolluteLongTermPayback() {
  const result = run(buildFrenzyPollutionFixtureState());
  const candidate = result.candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy1");
  assert.ok(candidate.paybackTime >= 600);
  assert.ok(!result.diagnostics.modelWarnings.includes("incorrect long-term liveCps usage"));
}

function testStrategyBuyToThresholdAt49() {
  const candidate = run(buildThresholdFixtureState()).candidateState.buildingCandidates.find((item) => item.buildingId === 0 && item.candidateKind === "buy_to_threshold" && item.buyAmount === 1);
  assert.ok(candidate);
  assert.ok(candidate.achievementGain > 0 || candidate.milkGain > 0 || candidate.kittenGain > 0);
  assert.ok(/threshold/i.test(candidate.reason) && /achievement|milk/i.test(candidate.reason));
}

function testStrategyBuyToThresholdBeatsBuy10OnEfficiency() {
  testBuyToThresholdCanOutrankPlainBuy10OnRoi();
}

function testStrategyVisibleUnaffordableUpgradeCreatesWait() {
  const result = run(buildVisibleUpgradeWaitFixtureState(), { buildingSlotCount: 0, standardLuckyReserveSeconds: 0, frenzyLuckyReserveSeconds: 0 });
  const wait = result.candidateState.waitCandidates.find((candidate) => candidate.id.includes("upgrade:44"));
  assert.ok(wait);
  assert.strictEqual(wait.target.id, 44);
  assert.strictEqual(wait.target.name, "Lucky day");
  assert.ok(wait.timeToComplete >= 100 - 1e-9 && wait.timeToComplete <= 120 + 1e-9);
  assert.ok(wait.strategicValue > 0 || (wait.scoreBreakdown.positive && wait.scoreBreakdown.positive.targetValue > 0));
  assert.ok(/visible unaffordable|upgrade/i.test(wait.reason));
}

function testStrategyLongVisibleUpgradeWaitDoesNotBlockAffordableBuilding() {
  const result = run(buildLongVisibleUpgradeWaitFixtureState(), {
    standardLuckyReserveSeconds: 0,
    frenzyLuckyReserveSeconds: 0,
    maxStrategicWaitSeconds: 300
  });
  const cursor = result.candidateState.buildingCandidates.find((candidate) => candidate.buildingId === 0 && candidate.candidateKind === "buy1");
  assert.ok(cursor);
  assert.notStrictEqual(cursor.executable, false);
  assert.ok(!result.candidateState.waitCandidates.some((candidate) => candidate.id.includes("upgrade:462")));
  assert.strictEqual(result.bestCandidate.action, "buy_building");
  assert.strictEqual(result.bestCandidate.buildingId, 0);
}

function testStrategyLongReserveWaitDoesNotBlockAffordableBuilding() {
  const result = run(buildUnderReservePurchasableFixtureState(), { maxStrategicWaitSeconds: 300 });
  const buy1 = result.candidateState.buildingCandidates.find((candidate) => candidate.action === "buy_building" && candidate.buyAmount === 1 && candidate.cost <= result.economyModel.bank);
  assert.ok(buy1);
  assert.notStrictEqual(buy1.executable, false);
  assert.strictEqual(buy1.breaksHardReserve, false);
  assert.ok(!result.candidateState.waitCandidates.some((candidate) => ["wait:lucky-reserve", "wait:frenzy-lucky-reserve"].includes(candidate.id)));
  assert.strictEqual(result.bestCandidate.action, "buy_building");
}

function testStrategyUnknownUpgradeBlocked() {
  testUnknownUpgradePreservedButNotExecutable();
}

function testStrategyReserveShortfallWaits() {
  const result = run(buildReserveShortfallNoShimmerFixtureState());
  const wait = byId(result.candidateState.waitCandidates, "wait:lucky-reserve");
  assert.strictEqual(wait.executable, true);
  assert.strictEqual(wait.reservePenalty, 0);
  assert.ok(wait.reserveRecoveryValue > 0);
  assert.ok(["wait_for_lucky_reserve", "wait_for_frenzy_lucky_reserve", "observe"].includes(result.bestCandidate.action) || result.bestCandidate.type === "wait");
}

function testStrategyComboGodzamokBlockedBySafety() {
  const result = run(buildComboGodzamokFixtureState());
  const godzamok = result.candidateState.comboCandidates.find((candidate) => candidate.action === "sell_buildings_for_godzamok");
  assert.ok(godzamok);
  const highContribution = result.buildingModel.sellEfficiency.find((plan) => plan.cpsContribution >= 0.5);
  assert.ok(highContribution);
  assert.strictEqual(highContribution.protectedBySafety, true);
  assert.ok(!result.pantheonModel.godzamokState.recommendedSellPlan.some((plan) => plan.buildingId === highContribution.buildingId && plan.sellCount > 0));
  assert.ok(result.pantheonModel.godzamokState.recommendedSellPlan.some((plan) => plan.sellCount > 0));
  assert.strictEqual(godzamok.executable, false);
  assert.ok(godzamok.riskFlags.includes(mathModel.RISK_FLAGS.godzamokSellRisk) || /key building|sell/i.test(godzamok.blockedReason));
  assert.notStrictEqual(result.bestCandidate.action, "sell_buildings_for_godzamok");
  assert.ok(result.diagnostics.whyBlocked.some((text) => /sell|Godzamok|safety/i.test(text)));
}

function testStrategyFtHoFCandidateNonExecutableWhenAutoSpellDisabled() {
  const result = run(buildGrimoireFixtureState());
  const spell = result.candidateState.comboCandidates.find((candidate) => candidate.action === "cast_spell");
  assert.ok(spell);
  assert.strictEqual(spell.executable, false);
  assert.ok(/autoSpellEnabled|spell/i.test(spell.blockedReason));
}

function testStrategyWrinklerHoldInIdleMode() {
  const result = run(buildWrinklerFixtureState());
  assert.ok(result.grandmapocalypseModel.wrinklerValue.holdValue >= result.grandmapocalypseModel.wrinklerValue.popNowValue);
  const popCandidates = result.candidateState.allCandidates.filter((candidate) => candidate.action === "pop_wrinkler");
  assert.ok(popCandidates.every((candidate) => candidate.executable === false));
  const diagnosticText = JSON.stringify([result.diagnostics.whyWait, result.diagnostics.whyThisCandidate, result.diagnostics.modelWarnings, result.diagnostics.decisionTrace]);
  assert.ok(/idle mode preserves wrinklers|wrinkler/i.test(diagnosticText));
}

function testStrategyAscensionPressureCompressesLongPayback() {
  const result = run(buildAscensionPressureFixtureState());
  const longPayback = byId(result.candidateState.upgradeCandidates, "upgrade:101");
  const quick = byId(result.candidateState.upgradeCandidates, "upgrade:102");
  assert.ok(result.ascensionModel.ascensionPressure > 0.75);
  assert.ok(result.ascensionModel.paybackCompressionFactor < 1);
  assert.ok(longPayback.riskFlags.includes(mathModel.RISK_FLAGS.ascensionHorizonRisk) || Object.prototype.hasOwnProperty.call(longPayback.scoreBreakdown.negative, "ascensionHorizonCompression"));
  assert.ok(longPayback.normalizedScore < quick.normalizedScore);
  assert.ok(quick.executable !== false);
  assert.notStrictEqual(result.bestCandidate.id, longPayback.id);
  assert.ok(result.candidateState.allCandidates.some((candidate) => candidate.achievementGain > 0 || candidate.milkGain > 0 || candidate.type !== "upgrade"));
}

[
  testSegmentedEta,
  testModelOutputShape,
  testReserveWaitHasNoViolationPenalty,
  testReserveWaitHasRecoveryValue,
  testReserveConsumingPurchaseBreaksHardReserve,
  testSoftReservePenalizesButDoesNotAlwaysBlock,
  testManualReserveOverrideStillExplained,
  testSimulatedBuyBuildingChangesCountAndBank,
  testSimulatedWaitIncreasesBankUsingSegments,
  testSimulatedBuyUpgradeAddsOwnedUpgrade,
  testTransitionResultHasDiffFields,
  testTransitionGainSourceIsStateDiffForBuilding,
  testBuy10CostUsesGeometricSeries,
  testBuy100CostUsesGeometricSeries,
  testBuyToThresholdCandidateGeneratedAt49To50,
  testBuyToThresholdKeepsCandidateKindWhenAmountIsOne,
  testBuyToThresholdCanOutrankPlainBuy10OnRoi,
  testBuildingCandidateHasTransitionDiff,
  testKittenUpgradeUsesRegistry,
  testGoldenCookieUpgradeHasShimmerValueWithoutDirectCps,
  testResearchUpgradeCreatesResearchRouteGain,
  testToggleUpgradeBlockedByDefault,
  testUnknownUpgradePreservedButNotExecutable,
  testUpgradeEffectMatchingPriority,
  testLuckyDayRegistryExactName,
  testSerendipityRegistryExactName,
  testGetLuckyHasFrenzyLuckyReserveImpact,
  testKittenUpgradeUsesMilkFormula,
  testBuildingTierMultiplierUsesAffectedBuildingCps,
  testSynergyUpgradeUsesBothBuildingCounts,
  testResearchUpgradeAddsGrandmapocalypseRisk,
  testGoldenSwitchBlockedAsToggle,
  testUnknownUpgradeStillBlocked,
  testProductionCandidateScoreBreakdown,
  testWaitCandidateScoreBreakdown,
  testComboCandidateUsesComboWindow,
  testComboFrenzyOnlyScore,
  testComboFrenzyBuildingSpecialClickFrenzyGodCombo,
  testComboClotReducesScore,
  testComboClickFrenzyStartsClickPlan,
  testComboLowScoreDoesNotClick,
  testFtHoFPredictorMissingSeed,
  testFtHoFPredictorMissingSpellCount,
  testFtHoFExactMockedOutcome,
  testFtHoFExactDeterministicPrediction,
  testFtHoFExactBackfirePrediction,
  testFtHoFPredictorUnsafeWithoutRuntimeVerification,
  testFtHoFUnknownPredictionBlocksCandidate,
  testFtHoFBackfireAddsRisk,
  testFtHoFExecutableWhenExactAndAllowed,
  testFtHoFInsufficientMagicBlocks,
  testWizardTowerMaxMagicFormula,
  testFtHoFCostFormula,
  testWizardDualCastPlannerPossibleWithExactFormula,
  testWizardDualCastPlannerRespectsMinKeep,
  testWizardDualCastPlannerImpossibleAfterSafeSell,
  testWizardDualCastCandidateBlockedWithoutFlags,
  testGodzamokComboPlanProtectsAndAllowsDefaultBuildings,
  testGodzamokHighContributionProtected,
  testGodzamokCandidateBlockedByFlagsAndExecutableWhenAllowed,
  testGodzamokTotalSoldRespectsCap,
  testUnknownCandidateCannotWinBestCandidate,
  testExecutionPriorityIdleMode,
  testExecutionPriorityComboMode,
  testDerivedSimulatedStateAppliesGlobalUpgradeMultiplier,
  testDerivedSimulatedStateAppliesBuildingTierUpgrade,
  testDerivedSimulatedStateAppliesKittenMilkMultiplier,
  testDerivedSimulatedStateDoesNotApplyFrenzyToBaseCps,
  testDerivedSimulatedStateAppliesFrenzyToLiveCps,
  testDerivedSimulatedStateComputesComboReadiness,
  testDerivedSimulatedStateComputesWrinklerValue,
  testDerivedSimulatedStateHasDerivationSources,
  testNoExecutableFallsBackToReserveOrWait,
  testBeamSearchRederivesCandidatesAfterFirstAction,
  testBeamSearchFindsBuildingThenUpgradePath,
  testBeamSearchDoesNotReuseStaleCandidate,
  testBeamSearchPathAuditExists,
  testSearchResultAlgorithmNameUpdated,
  testBeamSearchFallsBackWhenAllCandidatesBlocked,
  testDiagnosticsDecisionTraceExists,
  testDiagnosticsReserveAuditExplainsWait,
  testDiagnosticsScoreAuditHasPositiveAndNegative,
  testDiagnosticsTransitionAuditTracksBestPath,
  testDiagnosticsWhyBlockedForUnknownUpgrade,
  testDecisionTraceUsesObjectSteps,
  testWhyNotBuyNowExplainsSkippedProduction,
  testWhyWaitExplainsReserveRecovery,
  testWhyReserveIncludesShortfallAndRecovery,
  testWhyBlockedIncludesRiskAndSafety,
  testWhyThisCandidateIncludesScoreComponents,
  testScoreAuditNumericPositiveNegative,
  testSearchAuditIncludesPerDepthCandidateSummaries,
  testStrategyFrenzyDoesNotPolluteLongTermPayback,
  testStrategyBuyToThresholdAt49,
  testStrategyBuyToThresholdBeatsBuy10OnEfficiency,
  testStrategyVisibleUnaffordableUpgradeCreatesWait,
  testStrategyLongVisibleUpgradeWaitDoesNotBlockAffordableBuilding,
  testStrategyLongReserveWaitDoesNotBlockAffordableBuilding,
  testStrategyUnknownUpgradeBlocked,
  testStrategyReserveShortfallWaits,
  testStrategyComboGodzamokBlockedBySafety,
  testStrategyFtHoFCandidateNonExecutableWhenAutoSpellDisabled,
  testStrategyWrinklerHoldInIdleMode,
  testStrategyAscensionPressureCompressesLongPayback
].forEach((testFn) => testFn());

console.log("math-modeling-layer tests passed");
