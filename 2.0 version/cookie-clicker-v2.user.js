// ==UserScript==
// @name         Cookie Clicker V2 Optimizer
// @namespace    cookie-clicker-v2
// @version      0.1.1
// @description  Capture Cookie Clicker state, run math model, and execute safe actions.
// @match        https://orteil.dashnet.org/cookieclicker/*
// @match        https://orteil.dashnet.org/experiments/cookie/*
// @grant        none
// ==/UserScript==

/*
 * Cookie Clicker 2.0 math modeling layer.
 *
 * This module is intentionally independent from the current userscript UI and
 * executor. It consumes a complete gameState-shaped object and returns model
 * outputs that a later executor can audit and consume.
 */
(function initMathModelingLayer(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CookieClickerMathModelV2 = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function createMathModelingLayer() {
  "use strict";

  const MODEL_VERSION = "2.0.0-math.1";

  const TOP_LEVEL_STATES = [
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

  const BUILDING_NAMES = [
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

  const BASE_BUILDING_PRICES = [
    15,
    100,
    1100,
    12000,
    130000,
    1400000,
    20000000,
    330000000,
    5100000000,
    75000000000,
    1000000000000,
    14000000000000,
    170000000000000,
    2100000000000000,
    26000000000000000,
    310000000000000000,
    71000000000000000000,
    12000000000000000000000,
    1900000000000000000000000,
    540000000000000000000000000
  ];

  const BASE_BUILDING_CPS = [
    0.1,
    1,
    8,
    47,
    260,
    1400,
    7800,
    44000,
    260000,
    1600000,
    10000000,
    65000000,
    430000000,
    2900000000,
    21000000000,
    150000000000,
    1100000000000,
    8300000000000,
    64000000000000,
    510000000000000
  ];

  const BUILDING_PRICE_GROWTH = 1.15;
  const DEFAULT_BUILDING_SLOT_COUNT = 20;
  const WIZARD_TOWER_BUILDING_ID = 7;
  const GODZAMOK_DEFAULT_SELL_BUILDING_IDS = [2, 3, 4, 5, 8, 9];
  const GODZAMOK_NEVER_SELL_BUILDING_IDS = [0, 1, 6, 7, 19];
  const FTHOF_SEASONS = ["", "valentines", "fools", "easter", "halloween", "christmas"];

  const STANDARD_BUILDING_THRESHOLDS = [
    1, 10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500,
    550, 600, 650, 700, 750, 800, 850, 900, 950, 1000
  ];

  const CONFIDENCE = {
    exact: 1,
    high: 0.9,
    parsed: 0.75,
    heuristic: 0.45,
    unknown: 0.15,
    unsafe: 0
  };

  const CONFIDENCE_ORDER = ["unsafe", "unknown", "heuristic", "parsed", "high", "exact"];

  const RISK_FLAGS = {
    invalidCost: "invalid_cost",
    missingGain: "missing_gain",
    liveCpsPollution: "live_cps_pollution",
    unknownUpgradeEffect: "unknown_upgrade_effect",
    unsafeToggle: "unsafe_toggle",
    breaksHardReserve: "breaks_hard_reserve",
    breaksSoftReserve: "breaks_soft_reserve",
    comboWindowActive: "combo_window_active",
    wrathCookieRisk: "wrath_cookie_risk",
    grandmapocalypseTransition: "grandmapocalypse_transition",
    wrinklerLiquidityRisk: "wrinkler_liquidity_risk",
    godzamokSellRisk: "godzamok_sell_risk",
    spellBackfireRisk: "spell_backfire_risk",
    gardenTimingRisk: "garden_timing_risk",
    loanDebuffRisk: "loan_debuff_risk",
    auraSwitchCostRisk: "aura_switch_cost_risk",
    sugarLumpSpendRisk: "sugar_lump_spend_risk",
    ascensionHorizonRisk: "ascension_horizon_risk",
    moddedGameRisk: "modded_game_risk",
    staleSnapshot: "stale_snapshot",
    purchaseCooldown: "purchase_cooldown",
    automationSafetyBlock: "automation_safety_block",
    thresholdAmountOverCap: "threshold_amount_over_cap"
  };

  const UPGRADE_EFFECT_LIBRARY = {
    "kitten helpers": { effectType: "kitten_milk_multiplier", source: "library_name", confidence: "parsed", kittenFactor: 0.1, formula: "baseCps * ((kittenMultiplier * (1 + milk * kittenFactor) / kittenMultiplier) - 1)", reason: "Exact kitten helper family entry uses milk-scaled kitten formula.", riskFlags: [] },
    "kitten workers": { effectType: "kitten_milk_multiplier", source: "library_name", confidence: "parsed", kittenFactor: 0.125, formula: "baseCps * ((kittenMultiplier * (1 + milk * kittenFactor) / kittenMultiplier) - 1)", reason: "Exact kitten worker family entry uses milk-scaled kitten formula.", riskFlags: [] },
    "kitten engineers": { effectType: "kitten_milk_multiplier", source: "library_name", confidence: "parsed", kittenFactor: 0.15, formula: "baseCps * ((kittenMultiplier * (1 + milk * kittenFactor) / kittenMultiplier) - 1)", reason: "Exact kitten engineer family entry uses milk-scaled kitten formula.", riskFlags: [] },
    "kitten overseers": { effectType: "kitten_milk_multiplier", source: "library_name", confidence: "parsed", kittenFactor: 0.175, formula: "baseCps * ((kittenMultiplier * (1 + milk * kittenFactor) / kittenMultiplier) - 1)", reason: "Exact kitten overseer family entry uses milk-scaled kitten formula.", riskFlags: [] },
    "kitten managers": { effectType: "kitten_milk_multiplier", source: "library_name", confidence: "parsed", kittenFactor: 0.2, formula: "baseCps * ((kittenMultiplier * (1 + milk * kittenFactor) / kittenMultiplier) - 1)", reason: "Exact kitten manager family entry uses milk-scaled kitten formula.", riskFlags: [] },
    "lucky day": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_lucky_day_golden_cookie_value", reason: "Lucky day improves golden cookie frequency and Lucky route value.", riskFlags: [] },
    "serendipity": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_serendipity_golden_cookie_value", reason: "Serendipity improves golden cookie frequency and Lucky route value.", riskFlags: [] },
    "get lucky": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_get_lucky_duration_and_frenzy_lucky_value", reason: "Get Lucky extends golden cookie durations and increases Frenzy+Lucky reserve value.", riskFlags: [] },
    "a golden idol": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_golden_idol_shimmer_value", reason: "A golden idol contributes golden cookie route value.", riskFlags: [] },
    "lucky digit": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_lucky_digit_shimmer_value", reason: "Lucky digit contributes golden cookie route value.", riskFlags: [] },
    "lucky number": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_lucky_number_shimmer_value", reason: "Lucky number contributes golden cookie route value.", riskFlags: [] },
    "lucky payout": { effectType: "golden_cookie_upgrade", source: "library_name", confidence: "parsed", formula: "fixed_lucky_payout_shimmer_value", reason: "Lucky payout contributes golden cookie route value.", riskFlags: [] },
    "bingo center/research facility": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research facility starts the Grandmapocalypse research route.", riskFlags: [] },
    "specialized chocolate chips": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "designer cocoa beans": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "ritual rolling pins": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "underworld ovens": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "one mind": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "One Mind advances Grandmapocalypse and adds transition risk.", riskFlags: [RISK_FLAGS.grandmapocalypseTransition] },
    "exotic nuts": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "communal brainsweep": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Communal brainsweep advances Grandmapocalypse and adds transition risk.", riskFlags: [RISK_FLAGS.grandmapocalypseTransition] },
    "arcane sugar": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Research upgrade advances the Grandmapocalypse route.", riskFlags: [] },
    "elder pact": { effectType: "research_upgrade", source: "library_name", confidence: "parsed", formula: "baseCps route values for research, wrinklers, and unlocks", reason: "Elder Pact advances Grandmapocalypse and adds transition risk.", riskFlags: [RISK_FLAGS.grandmapocalypseTransition] },
    "golden switch": { effectType: "toggle_upgrade", source: "library_name", confidence: "unsafe", formula: "non_executable_toggle_state", reason: "Golden Switch is a toggle and is non-executable by default.", riskFlags: [RISK_FLAGS.unsafeToggle] },
    "shimmering veil": { effectType: "toggle_upgrade", source: "library_name", confidence: "unsafe", formula: "non_executable_toggle_state", reason: "Shimmering Veil is a toggle and is non-executable by default.", riskFlags: [RISK_FLAGS.unsafeToggle] }
  };

  const DEFAULT_CONFIG = {
    planningHorizonSeconds: 8 * 60 * 60,
    terminalCpsValueSeconds: 60 * 60,
    searchDepth: 3,
    beamWidth: 8,
    maxCandidatesPerType: 24,
    maxBuyMaxSimulation: 10000,
    buildingSlotCount: DEFAULT_BUILDING_SLOT_COUNT,
    clicksPerSecondFallback: 0,
    standardLuckyReserveSeconds: 6000,
    frenzyLuckyReserveSeconds: 42000,
    softReservePenaltyRatio: 0.6,
    hardReserveBreakPenaltyRatio: 3,
    confidencePenaltyRatio: 0.35,
    riskPenaltyRatio: 0.08,
    waitCandidateLimit: 20,
    maxStrategicWaitSeconds: 5 * 60,
    staleSnapshotSeconds: 30,
    maxExecutableThresholdBuyAmount: 100,
    comboAutomationEnabled: false,
    comboPlanningEnabled: true,
    comboManualArmRequired: true,
    comboAutoExecuteEnabled: false,
    allowFtHoFCast: false,
    allowFtHoFDualCast: false,
    allowWizardTowerSellForDualCast: false,
    allowGodzamokSell: false,
    allowComboBuildingQuantityActions: false,
    allowHighFrequencyClickBurst: false,
    comboDecisionIntervalMs: 250,
    comboClickPollIntervalMs: 25,
    comboMaxClicksPerSecond: 80,
    comboMaxBurstSeconds: 15,
    comboAbortOnUnexpectedBuffChange: true,
    comboAbortOnPredictionMismatch: true,
    comboMinimumScoreToArm: 250,
    comboMinimumScoreToExecute: 500,
    godzamokDefaultSellAmount: 100,
    godzamokMaxTotalBuildingsSold: 600,
    godzamokMaxCpsContributionPerSoldBuilding: 0.05,
    godzamokMaxTotalCpsContributionSold: 0.20,
    godzamokProtectKeyBuildings: true,
    godzamokRebuildAfterBurst: true,
    wizardTowerMinKeep: 1,
    wizardTowerRestoreAfterDualCast: true,
    wizardTowerMaxSellForDualCast: 1000,
    goldenCookieNormalPolicy: "click_immediately",
    goldenCookieComboPolicy: "smart_combo_timing",
    goldenCookieHoldDuringComboSetup: true,
    goldenCookieAllowWrathDuringCombo: false,
    currentTime: null,
    allowUnsafeExecution: false,
    whitelistIds: [],
    manualOverride: false
  };

  function buildMathModel(gameState, options) {
    const config = mergeConfig(DEFAULT_CONFIG, options || {});
    const diagnostics = createDiagnostics(gameState, config);
    const normalized = normalizeGameState(gameState || {}, config, diagnostics);
    const modelState = {};

    modelState.buffModel = buildBuffModel(normalized, config, diagnostics);
    modelState.economyModel = buildEconomyModel(normalized, modelState.buffModel, config, diagnostics);
    modelState.achievementMilkModel = buildAchievementMilkModel(normalized, modelState.economyModel, config, diagnostics);
    modelState.priceModel = buildPriceModel(normalized, modelState.buffModel, config, diagnostics);
    modelState.buildingModel = buildBuildingProductionModel(
      normalized,
      modelState.economyModel,
      modelState.priceModel,
      modelState.achievementMilkModel,
      config,
      diagnostics
    );
    modelState.upgradeModel = buildUpgradeModel(
      normalized,
      modelState.economyModel,
      modelState.priceModel,
      modelState.buildingModel,
      modelState.achievementMilkModel,
      config,
      diagnostics
    );
    modelState.shimmerModel = buildShimmerModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      modelState.upgradeModel,
      config,
      diagnostics
    );
    modelState.bankReserveModel = buildBankReserveModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      modelState.shimmerModel,
      modelState.upgradeModel,
      config,
      diagnostics
    );
    modelState.grandmapocalypseModel = buildGrandmapocalypseModel(
      normalized,
      modelState.economyModel,
      modelState.shimmerModel,
      modelState.upgradeModel,
      config,
      diagnostics
    );
    modelState.pantheonModel = buildPantheonModel(
      normalized,
      modelState.economyModel,
      modelState.buildingModel,
      modelState.priceModel,
      config,
      diagnostics
    );
    modelState.grimoireModel = buildGrimoireModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      modelState.shimmerModel,
      config,
      diagnostics
    );
    modelState.gardenModel = buildGardenModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      modelState.achievementMilkModel,
      config,
      diagnostics
    );
    modelState.stockMarketModel = buildStockMarketModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      config,
      diagnostics
    );
    modelState.dragonModel = buildDragonModel(
      normalized,
      modelState.economyModel,
      modelState.buffModel,
      config,
      diagnostics
    );
    modelState.comboOrchestrationModel = buildComboOrchestrationModel(
      normalized,
      modelState,
      config,
      diagnostics
    );
    modelState.sugarLumpModel = buildSugarLumpModel(
      normalized,
      modelState.economyModel,
      modelState.buildingModel,
      modelState.gardenModel,
      modelState.grimoireModel,
      modelState.pantheonModel,
      modelState.stockMarketModel,
      config,
      diagnostics
    );
    modelState.seasonModel = buildSeasonModel(
      normalized,
      modelState.economyModel,
      modelState.shimmerModel,
      modelState.upgradeModel,
      modelState.achievementMilkModel,
      config,
      diagnostics
    );
    modelState.ascensionModel = buildAscensionModel(
      normalized,
      modelState.economyModel,
      modelState.upgradeModel,
      modelState.achievementMilkModel,
      config,
      diagnostics
    );
    modelState.rootSimulatedState = createCompactSimulatedState(normalized, modelState);

    const candidateState = generateCandidateState(normalized, modelState, config, diagnostics);
    const searchResult = runShortHorizonSearch(normalized, modelState, candidateState, config, diagnostics);
    const bestCandidate = searchResult.bestCandidate || candidateState.bestCandidate || null;
    finalizeDiagnostics(diagnostics, normalized, modelState, candidateState, searchResult, bestCandidate);

    return {
      modelVersion: MODEL_VERSION,
      generatedAt: diagnostics.timestamp,
      normalizedGameStateSummary: normalized.summary,
      economyModel: modelState.economyModel,
      priceModel: modelState.priceModel,
      buildingModel: modelState.buildingModel,
      upgradeModel: modelState.upgradeModel,
      achievementMilkModel: modelState.achievementMilkModel,
      bankReserveModel: modelState.bankReserveModel,
      buffModel: modelState.buffModel,
      shimmerModel: modelState.shimmerModel,
      grandmapocalypseModel: modelState.grandmapocalypseModel,
      pantheonModel: modelState.pantheonModel,
      grimoireModel: modelState.grimoireModel,
      gardenModel: modelState.gardenModel,
      stockMarketModel: modelState.stockMarketModel,
      dragonModel: modelState.dragonModel,
      comboOrchestrationState: modelState.comboOrchestrationModel,
      sugarLumpModel: modelState.sugarLumpModel,
      seasonModel: modelState.seasonModel,
      ascensionModel: modelState.ascensionModel,
      candidateState,
      searchResult,
      bestCandidate,
      diagnostics
    };
  }

  function createDiagnostics(gameState, config) {
    const now = getTimestamp(config);
    const environment = (gameState && gameState.environmentState) || {};
    return {
      modelVersion: MODEL_VERSION,
      timestamp: now,
      gameVersion: environment.gameVersion == null ? null : String(environment.gameVersion),
      confidenceSummary: {},
      riskSummary: {},
      missingFields: [],
      staleFields: [],
      blockedCandidates: [],
      topCandidatesByType: {},
      decisionTrace: [],
      modelWarnings: [],
      scoreAudit: [],
      transitionAudit: [],
      reserveAudit: null,
      searchAudit: null,
      candidateAudit: {},
      whyNotBuyNow: "",
      whyWait: "",
      whyReserve: "",
      whyBlocked: [],
      whyThisCandidate: "",
      explanation: "",
      riskFlags: []
    };
  }

  function normalizeGameState(gameState, config, diagnostics) {
    const states = {};
    const missingFields = [];
    const staleFields = [];
    const riskFlags = [];
    const buildingSlotCount = config.buildingSlotCount || DEFAULT_BUILDING_SLOT_COUNT;

    TOP_LEVEL_STATES.forEach((stateName) => {
      if (!isPlainObject(gameState[stateName])) {
        states[stateName] = {};
        missingFields.push(stateName);
      } else {
        states[stateName] = clonePlain(gameState[stateName]);
      }
    });

    const economyState = states.economyState;
    const automationState = states.automationState;
    const environmentState = states.environmentState;
    const buildingState = states.buildingState;

    const normalizedBuilding = {
      buildingCounts: normalizeFixedNumberArray(buildingState.buildingCounts, buildingSlotCount, "buildingState.buildingCounts", diagnostics),
      buildingLevels: normalizeFixedNumberArray(buildingState.buildingLevels, buildingSlotCount, "buildingState.buildingLevels", diagnostics),
      buildingPrices: normalizeFixedNumberArray(buildingState.buildingPrices, buildingSlotCount, "buildingState.buildingPrices", diagnostics),
      buildingSellValues: normalizeFixedNumberArray(buildingState.buildingSellValues, buildingSlotCount, "buildingState.buildingSellValues", diagnostics),
      buildingBaseCps: normalizeFixedNumberArray(buildingState.buildingBaseCps, buildingSlotCount, "buildingState.buildingBaseCps", diagnostics),
      buildingEffectiveCps: normalizeFixedNumberArray(buildingState.buildingEffectiveCps, buildingSlotCount, "buildingState.buildingEffectiveCps", diagnostics),
      buildingCpsContribution: normalizeFixedNumberArray(buildingState.buildingCpsContribution, buildingSlotCount, "buildingState.buildingCpsContribution", diagnostics),
      bulkBuyCosts: normalizeBulkGroup(buildingState.bulkBuyCosts, buildingSlotCount, diagnostics, "buildingState.bulkBuyCosts"),
      bulkBuyGains: normalizeBulkGroup(buildingState.bulkBuyGains, buildingSlotCount, diagnostics, "buildingState.bulkBuyGains"),
      nextBuildingThresholds: normalizeArray(buildingState.nextBuildingThresholds),
      sellEfficiency: normalizeArray(buildingState.sellEfficiency)
    };
    states.buildingState = normalizedBuilding;

    const currentTime = getTimestamp(config);
    if (numberOrNull(environmentState.currentTime) != null) {
      const age = Math.abs(currentTime - numberOrNull(environmentState.currentTime));
      if (age > config.staleSnapshotSeconds) {
        staleFields.push("environmentState.currentTime");
        riskFlags.push(RISK_FLAGS.staleSnapshot);
      }
    }
    if (environmentState.modded === true || normalizeArray(environmentState.activeMods).length > 0) {
      riskFlags.push(RISK_FLAGS.moddedGameRisk);
    }

    const safeCookies = safeNonNegative(economyState.cookies, 0);
    const safeBank = numberOrNull(economyState.bank) == null ? safeCookies : safeNonNegative(economyState.bank, safeCookies);
    const clickerEnabled = automationState.clickerEnabled === true;
    const clicksPerSecond = safeNonNegative(automationState.clicksPerSecond, clickerEnabled ? config.clicksPerSecondFallback : 0);

    const math = {
      cookies: safeCookies,
      bank: safeBank,
      baseCps: safeNonNegative(economyState.baseCps, null),
      liveCps: safeNonNegative(economyState.liveCps, null),
      rawCps: safeNonNegative(economyState.rawCps, null),
      cookiesPerClick: safeNonNegative(economyState.cookiesPerClick, null),
      effectiveClickCps: safeNonNegative(economyState.effectiveClickCps, null),
      clickerEnabled,
      clicksPerSecond,
      currentTime,
      buildingSlotCount
    };

    if (math.effectiveClickCps == null && math.cookiesPerClick != null) {
      math.effectiveClickCps = math.cookiesPerClick * clicksPerSecond;
    }
    if (math.effectiveClickCps == null) math.effectiveClickCps = 0;

    if (math.baseCps == null && math.rawCps != null) {
      math.baseCps = math.rawCps;
      riskFlags.push("base_cps_from_raw_cps");
    }
    if (math.baseCps == null) {
      math.baseCps = 0;
      missingFields.push("economyState.baseCps");
      riskFlags.push(RISK_FLAGS.liveCpsPollution);
    }
    if (math.liveCps == null) {
      math.liveCps = math.baseCps;
      missingFields.push("economyState.liveCps");
    }
    if (math.rawCps == null) {
      math.rawCps = math.baseCps;
      missingFields.push("economyState.rawCps");
    }

    diagnostics.missingFields = unique(diagnostics.missingFields.concat(missingFields));
    diagnostics.staleFields = unique(diagnostics.staleFields.concat(staleFields));
    diagnostics.riskFlags = unique(diagnostics.riskFlags.concat(riskFlags));

    return {
      states,
      math,
      summary: {
        cookies: math.cookies,
        bank: math.bank,
        baseCps: math.baseCps,
        liveCps: math.liveCps,
        rawCps: math.rawCps,
        effectiveClickCps: math.effectiveClickCps,
        buildingSlotCount,
        missingFields,
        staleFields,
        riskFlags,
        confidence: riskFlags.length ? "heuristic" : "high"
      }
    };
  }

  function buildBuffModel(normalized, config, diagnostics) {
    const buffState = normalized.states.buffState;
    const sourceBuffs = normalizeArray(buffState.buffs);
    const activeLoanBuffs = normalizeArray(getPath(normalized.states, ["stockMarketState", "loans", "loanBuffs"]));
    const activeLoanDebuffs = normalizeArray(getPath(normalized.states, ["stockMarketState", "loans", "loanDebuffs"]));
    const normalizedBuffs = [];

    sourceBuffs.concat(activeLoanBuffs).concat(activeLoanDebuffs).forEach((buff, index) => {
      const modeled = normalizeBuff(buff, index);
      normalizedBuffs.push(modeled);
      if (modeled.confidence === "unknown") diagnostics.missingFields.push(`buffState.buffs.${index}.multiplier`);
    });

    const cpsBuffs = normalizedBuffs.filter((buff) => buff.affects.includes("cps") || buff.affects.includes("building"));
    const clickBuffs = normalizedBuffs.filter((buff) => buff.affects.includes("click"));
    const negativeBuffs = normalizedBuffs.filter((buff) => buff.isNegative);
    const activePositiveBuffs = normalizedBuffs.filter((buff) => buff.remainingTime > 0 && buff.isPositive);
    const cpsMultiplier = multiplyBuffs(cpsBuffs);
    const clickMultiplier = multiplyBuffs(clickBuffs);
    const buildingMultiplier = multiplyBuffs(normalizedBuffs.filter((buff) => buff.affects.includes("building")));
    const priceMultiplier = multiplyBuffs(normalizedBuffs.filter((buff) => buff.affects.includes("price")));
    const activeComponents = activePositiveBuffs.map((buff) => buff.name);
    const clickWindow = clickBuffs.some((buff) => buff.remainingTime > 0 && buff.multiplier > 1);
    const cpsWindow = cpsBuffs.some((buff) => buff.remainingTime > 0 && buff.multiplier > 1);
    const isComboActive = clickWindow || activePositiveBuffs.length >= 2 || (cpsWindow && normalizedBuffs.some((buff) => buff.type === "special"));
    const remainingWindow = isComboActive
      ? Math.min.apply(null, activePositiveBuffs.map((buff) => buff.remainingTime).filter((value) => value > 0))
      : 0;
    const comboState = {
      isComboActive,
      comboType: inferComboType(activeComponents),
      activeComponents,
      estimatedValue: isComboActive ? normalized.math.baseCps * Math.max(1, cpsMultiplier) * Math.max(1, remainingWindow) : 0,
      remainingWindow: Number.isFinite(remainingWindow) ? remainingWindow : 0,
      recommendedAction: isComboActive ? "prefer_combo_candidates_and_protect_bank" : "normal_planning",
      confidence: normalizedBuffs.length ? aggregateConfidence(normalizedBuffs.map((buff) => buff.confidence)) : "high",
      riskFlags: isComboActive ? [RISK_FLAGS.comboWindowActive] : []
    };

    return {
      buffs: normalizedBuffs,
      cpsBuffs,
      clickBuffs,
      negativeBuffs,
      buffMultipliers: {
        cpsMultiplier,
        clickMultiplier,
        buildingMultiplier,
        priceMultiplier
      },
      buffRemainingTimes: Object.fromEntries(normalizedBuffs.map((buff) => [buff.name, buff.remainingTime])),
      comboState,
      confidence: aggregateConfidence(normalizedBuffs.map((buff) => buff.confidence).concat(comboState.confidence)),
      riskFlags: unique(normalizedBuffs.flatMap((buff) => buff.riskFlags).concat(comboState.riskFlags))
    };
  }

  function buildEconomyModel(normalized, buffModel, config, diagnostics) {
    const economyState = normalized.states.economyState;
    const baseCps = normalized.math.baseCps;
    const liveCps = normalized.math.liveCps;
    const rawCps = normalized.math.rawCps;
    const clickIncomeRate = normalized.math.effectiveClickCps;
    const shortTermIncomeRate = Math.max(0, liveCps);
    const longTermIncomeRate = Math.max(0, baseCps);
    const projectionSegments = buildIncomeProjectionSegments(
      baseCps,
      clickIncomeRate,
      buffModel.buffs,
      config.planningHorizonSeconds
    );

    return {
      cookies: normalized.math.cookies,
      bank: normalized.math.bank,
      baseCps,
      liveCps,
      rawCps,
      cookiesPerClick: normalized.math.cookiesPerClick,
      effectiveClickCps: clickIncomeRate,
      cookiesEarnedThisAscension: safeNonNegative(economyState.cookiesEarnedThisAscension, null),
      cookiesBakedThisRun: safeNonNegative(economyState.cookiesBakedThisRun, null),
      cookiesBakedAllTime: safeNonNegative(economyState.cookiesBakedAllTime, null),
      highestUnbuffedCpsThisAscension: safeNonNegative(economyState.highestUnbuffedCpsThisAscension, baseCps),
      shortTermIncomeRate,
      longTermIncomeRate,
      clickIncomeRate,
      totalEffectiveShortIncome: shortTermIncomeRate + clickIncomeRate * Math.max(1, buffModel.buffMultipliers.clickMultiplier),
      totalEffectiveLongIncome: longTermIncomeRate + clickIncomeRate,
      incomeProjectionSegments: projectionSegments,
      confidence: baseCps > 0 || liveCps > 0 ? "high" : "heuristic",
      riskFlags: baseCps <= 0 && liveCps > 0 ? [RISK_FLAGS.liveCpsPollution] : []
    };
  }

  function buildPriceModel(normalized, buffModel, config, diagnostics) {
    const buildingState = normalized.states.buildingState;
    const priceState = normalized.states.priceModifierState;
    const seasonState = normalized.states.seasonState;
    const dragonState = normalized.states.dragonState;
    const grandmapocalypseState = normalized.states.grandmapocalypseState;
    const upgradeState = normalized.states.upgradeState;
    const globalPriceMultiplier = multiplierOrOne(priceState.globalPriceMultiplier);
    const buildingPriceMultipliers = normalizeFixedNumberArray(priceState.buildingPriceMultipliers, config.buildingSlotCount, "priceModifierState.buildingPriceMultipliers", diagnostics)
      .map(multiplierOrOne);
    const upgradePriceMultipliers = normalizeArray(priceState.upgradePriceMultipliers).map(multiplierOrOne);
    const activeDiscounts = normalizeArray(priceState.activeDiscounts);
    const activePriceDebuffs = normalizeArray(priceState.activePriceDebuffs);
    const discountMultiplier = activeDiscounts.reduce((product, discount) => product * inferPriceModifier(discount, true), 1);
    const debuffMultiplier = activePriceDebuffs.reduce((product, debuff) => product * inferPriceModifier(debuff, false), 1);
    const priceBuffMultiplier = multiplierOrOne(buffModel.buffMultipliers.priceMultiplier);
    const realBuildingCost = [];
    const bulkBuyCosts = { buy1: [], buy10: [], buy100: [], buyMax: [] };
    const costBreakdown = [];
    const priceRiskFlags = [];

    for (let id = 0; id < config.buildingSlotCount; id += 1) {
      const count = safeNonNegative(buildingState.buildingCounts[id], 0);
      const givenPrice = numberOrNull(buildingState.buildingPrices[id]);
      const localMultiplier = globalPriceMultiplier * multiplierOrOne(buildingPriceMultipliers[id]) * discountMultiplier * debuffMultiplier * priceBuffMultiplier;
      const currentPrice = givenPrice != null
        ? Math.max(0, givenPrice)
        : BASE_BUILDING_PRICES[id] * Math.pow(BUILDING_PRICE_GROWTH, count) * localMultiplier;
      const confidence = givenPrice != null ? "exact" : "heuristic";
      if (givenPrice == null) priceRiskFlags.push(`building_${id}_price_estimated`);
      realBuildingCost[id] = currentPrice;
      bulkBuyCosts.buy1[id] = calculateBuildingBulkCost(currentPrice, 1, BUILDING_PRICE_GROWTH);
      bulkBuyCosts.buy10[id] = calculateBuildingBulkCost(currentPrice, 10, BUILDING_PRICE_GROWTH);
      bulkBuyCosts.buy100[id] = calculateBuildingBulkCost(currentPrice, 100, BUILDING_PRICE_GROWTH);
      bulkBuyCosts.buyMax[id] = calculateBuyMaxCost(currentPrice, normalized.math.bank, BUILDING_PRICE_GROWTH, config.maxBuyMaxSimulation);
      costBreakdown[id] = {
        buildingId: id,
        name: BUILDING_NAMES[id],
        currentCount: count,
        basePrice: BASE_BUILDING_PRICES[id],
        currentPrice,
        globalPriceMultiplier,
        buildingPriceMultiplier: multiplierOrOne(buildingPriceMultipliers[id]),
        discountMultiplier,
        debuffMultiplier,
        priceBuffMultiplier,
        confidence,
        riskFlags: givenPrice == null ? ["estimated_building_price"] : []
      };
    }

    const upgradePrices = buildUpgradePriceMap(upgradeState, globalPriceMultiplier, upgradePriceMultipliers, discountMultiplier, debuffMultiplier, priceBuffMultiplier);
    return {
      globalPriceMultiplier,
      buildingPriceMultipliers,
      upgradePriceMultipliers,
      activeDiscounts,
      activePriceDebuffs,
      realBuildingCost,
      realUpgradeCost: upgradePrices.realUpgradeCost,
      bulkBuyCosts,
      seasonSwitchCost: safeNonNegative(seasonState.seasonSwitchCost, null),
      dragonAuraSwitchCost: safeNonNegative(dragonState.switchAuraCost, null),
      santaUpgradeCost: safeNonNegative(getPath(seasonState, ["santaState", "upgradeCost"]), null),
      pledgeCost: safeNonNegative(getPath(grandmapocalypseState, ["pledgeState", "pledgeCost"]), null),
      revokeCost: safeNonNegative(getPath(grandmapocalypseState, ["covenantState", "revokeCost"]), null),
      spellOpportunityCost: estimateSpellOpportunityCost(normalized),
      sugarLumpOpportunityCost: estimateSugarLumpOpportunityCost(normalized),
      costBreakdown,
      upgradeCostBreakdown: upgradePrices.costBreakdown,
      priceConfidence: aggregateConfidence(costBreakdown.map((item) => item.confidence).concat(upgradePrices.confidence)),
      priceRiskFlags: unique(priceRiskFlags.concat(upgradePrices.riskFlags))
    };
  }

  function buildBuildingProductionModel(normalized, economyModel, priceModel, achievementMilkModel, config, diagnostics) {
    const buildingState = normalized.states.buildingState;
    const rawCounts = buildingState.buildingCounts;
    const levels = buildingState.buildingLevels.map((value) => safeNonNegative(value, 0));
    const buildingCounts = rawCounts.map((value) => safeNonNegative(value, 0));
    const nakedCps = buildingCounts.map((count, id) => {
      const givenBase = numberOrNull(buildingState.buildingBaseCps[id]);
      return givenBase != null ? Math.max(0, givenBase) : count * BASE_BUILDING_CPS[id] * (1 + levels[id] * 0.01);
    });
    const nakedTotal = sum(nakedCps);
    const longTermMultiplier = nakedTotal > 0 ? economyModel.baseCps / nakedTotal : 1;
    const buildingBaseCps = nakedCps;
    const buildingEffectiveCps = buildingCounts.map((count, id) => {
      const givenEffective = numberOrNull(buildingState.buildingEffectiveCps[id]);
      if (givenEffective != null) return Math.max(0, givenEffective);
      return nakedCps[id] * Math.max(0, longTermMultiplier || 1);
    });
    const effectiveTotal = sum(buildingEffectiveCps);
    const buildingCpsContribution = buildingEffectiveCps.map((value) => effectiveTotal > 0 ? value / effectiveTotal : 0);
    const bulkBuyGains = { buy1: [], buy10: [], buy100: [], buyMax: [] };
    const nextBuildingThresholds = [];
    const sellEfficiency = [];

    for (let id = 0; id < config.buildingSlotCount; id += 1) {
      [1, 10, 100].forEach((amount) => {
        bulkBuyGains[`buy${amount}`][id] = simulateBuildingBulkGain(id, amount, buildingCounts, levels, economyModel, achievementMilkModel, priceModel);
      });
      const buyMaxAmount = getBuyMaxAmount(priceModel.bulkBuyCosts.buyMax[id]);
      bulkBuyGains.buyMax[id] = simulateBuildingBulkGain(id, buyMaxAmount, buildingCounts, levels, economyModel, achievementMilkModel, priceModel);
      nextBuildingThresholds.push(...buildNextBuildingThresholds(id, buildingCounts[id], priceModel, achievementMilkModel, config));
      sellEfficiency.push(buildSellEfficiency(id, buildingCounts, buildingEffectiveCps, buildingCpsContribution, normalized, priceModel));
    }

    return {
      buildingCounts,
      buildingLevels: levels,
      buildingPrices: priceModel.realBuildingCost,
      buildingSellValues: buildingState.buildingSellValues.map((value, id) => {
        const given = numberOrNull(value);
        return given != null ? Math.max(0, given) : priceModel.realBuildingCost[id] * 0.25;
      }),
      buildingBaseCps,
      buildingEffectiveCps,
      buildingCpsContribution,
      bulkBuyCosts: priceModel.bulkBuyCosts,
      bulkBuyGains,
      nextBuildingThresholds,
      sellEfficiency,
      longTermMultiplier,
      confidence: aggregateConfidence(["heuristic"].concat(buildingState.buildingEffectiveCps.some((value) => numberOrNull(value) != null) ? "high" : "heuristic")),
      riskFlags: nakedTotal <= 0 && economyModel.baseCps > 0 ? [RISK_FLAGS.missingGain] : []
    };
  }

  function buildUpgradeModel(normalized, economyModel, priceModel, buildingModel, achievementMilkModel, config, diagnostics) {
    const upgradeState = normalized.states.upgradeState;
    const owned = normalizeUpgradeList(upgradeState.ownedUpgrades, "owned");
    const store = normalizeUpgradeList(upgradeState.storeUpgrades, "store");
    const affordable = normalizeUpgradeList(upgradeState.affordableStoreUpgrades, "visible_affordable");
    const visibleUnaffordable = normalizeUpgradeList(upgradeState.visibleButUnaffordableUpgrades, "visible_unaffordable");
    const lockedKnown = normalizeUpgradeList(upgradeState.lockedKnownUpgrades, "locked_but_known");
    const metadata = normalizeUpgradeList(upgradeState.upgradeMetadata, "metadata");
    const candidatesByKey = new Map();

    store.concat(affordable).concat(visibleUnaffordable).concat(lockedKnown).concat(metadata).forEach((upgrade) => {
      const key = upgrade.id != null ? `id:${upgrade.id}` : `name:${upgrade.name}`;
      if (!candidatesByKey.has(key)) candidatesByKey.set(key, upgrade);
      else candidatesByKey.set(key, mergeUpgrade(candidatesByKey.get(key), upgrade));
    });

    const ownedKeys = new Set(owned.map((upgrade) => upgrade.id != null ? `id:${upgrade.id}` : `name:${upgrade.name}`));
    const upgradeCandidates = Array.from(candidatesByKey.values()).map((upgrade) => {
      const key = upgrade.id != null ? `id:${upgrade.id}` : `name:${upgrade.name}`;
      const state = ownedKeys.has(key)
        ? "owned"
        : inferUpgradeState(upgrade, affordable, visibleUnaffordable, lockedKnown);
      return modelUpgradeCandidate(
        upgrade,
        state,
        economyModel,
        priceModel,
        buildingModel,
        achievementMilkModel,
        normalized,
        config
      );
    });

    const existingChains = normalizeArray(upgradeState.upgradeChains).map((chain, index) => normalizeUpgradeChain(chain, index));
    const generatedChains = upgradeCandidates
      .filter((candidate) => candidate.state === "locked_but_worth_unlocking" || candidate.state === "visible_unaffordable")
      .slice(0, config.maxCandidatesPerType)
      .map((candidate) => buildUpgradeChainFromCandidate(candidate, buildingModel, economyModel));
    const upgradeChains = existingChains.concat(generatedChains);

    return {
      ownedUpgrades: owned,
      storeUpgrades: store,
      affordableStoreUpgrades: affordable,
      visibleButUnaffordableUpgrades: visibleUnaffordable,
      lockedKnownUpgrades: lockedKnown,
      upgradeCandidates,
      upgradeChains,
      nextUnlocks: normalizeNextUnlocks(upgradeState.nextUnlocks),
      upgradeMetadata: metadata,
      toggleUpgradesState: normalizeArray(upgradeState.toggleUpgradesState).map(normalizeToggleUpgrade),
      researchState: normalizeResearchState(upgradeState.researchState),
      seasonalDrops: normalizeSeasonalDrops(upgradeState.seasonalDrops),
      heavenlyUpgrades: normalizeHeavenlyUpgrades(upgradeState.heavenlyUpgrades),
      confidence: aggregateConfidence(upgradeCandidates.map((candidate) => candidate.confidence).concat(upgradeChains.map((chain) => chain.confidence))),
      riskFlags: unique(upgradeCandidates.flatMap((candidate) => candidate.riskFlags).concat(upgradeChains.flatMap((chain) => chain.riskFlags)))
    };
  }

  function buildAchievementMilkModel(normalized, economyModel, config, diagnostics) {
    const state = normalized.states.achievementMilkState;
    const achievements = normalizeArray(state.achievements);
    const normalAchievementCount = safeNonNegative(state.normalAchievementCount, achievements.length || 0);
    const shadowAchievementCount = safeNonNegative(state.shadowAchievementCount, 0);
    const achievementCount = safeNonNegative(state.achievementCount, normalAchievementCount + shadowAchievementCount);
    const gardenMilkModifier = multiplierOrOne(getPath(normalized.states, ["gardenState", "gardenEffects", "milkModifier"]));
    const milkFromAchievements = normalAchievementCount * 0.04 * gardenMilkModifier;
    const milk = numberOrNull(state.milk) == null ? milkFromAchievements : safeNonNegative(state.milk, milkFromAchievements);
    const ownedKittenUpgrades = normalizeArray(state.ownedKittenUpgrades);
    const availableKittenUpgrades = normalizeArray(state.availableKittenUpgrades);
    const kittenPower = Math.max(0.1, ownedKittenUpgrades.length * 0.1);
    const kittenMultiplierBefore = numberOrNull(state.kittenMultiplier) == null
      ? 1 + milk * kittenPower
      : safeNonNegative(state.kittenMultiplier, 1);
    const milkGainFromNewAchievement = 0.04 * gardenMilkModifier;
    const kittenMultiplierAfter = 1 + (milk + milkGainFromNewAchievement) * kittenPower;
    const marginalCpsGainFromOneAchievement = economyModel.baseCps * Math.max(0, (kittenMultiplierAfter / Math.max(kittenMultiplierBefore, 1e-9)) - 1);
    const nextAchievementTargets = normalizeArray(state.nextAchievementTargets).map((target, index) => {
      const estimatedCost = safeNonNegative(target.estimatedCost, 0);
      const rewardValue = buildAchievementRewardValue(target, marginalCpsGainFromOneAchievement, milkGainFromNewAchievement, config);
      return {
        achievement: target.achievement || target.name || `achievement:${index}`,
        requirement: target.requirement || null,
        currentProgress: safeNonNegative(target.currentProgress, null),
        remaining: safeNonNegative(target.remaining, null),
        estimatedCost,
        rewardValue,
        unlockActions: normalizeArray(target.unlockActions),
        confidence: target.confidence || "heuristic",
        reason: target.reason || "Achievement target contributes milk, kitten multiplier and route value."
      };
    });

    return {
      achievements,
      achievementCount,
      normalAchievementCount,
      shadowAchievementCount,
      milk,
      milkProgress: safeNonNegative(state.milkProgress, null),
      kittenMultiplier: kittenMultiplierBefore,
      ownedKittenUpgrades,
      availableKittenUpgrades,
      nextAchievementTargets,
      milkFromAchievements,
      milkGainFromNewAchievement,
      kittenMultiplierBefore,
      kittenMultiplierAfter,
      marginalCpsGainFromOneAchievement,
      marginalCpsGainFromKittenUpgrade: economyModel.baseCps * Math.max(0.02, milk * 0.08),
      achievementTargetValue: sum(nextAchievementTargets.map((target) => target.rewardValue.total)),
      confidence: numberOrNull(state.kittenMultiplier) == null ? "heuristic" : "high",
      riskFlags: shadowAchievementCount > 0 ? ["shadow_achievements_excluded_from_milk"] : []
    };
  }

  function buildShimmerModel(normalized, economyModel, buffModel, upgradeModel, config, diagnostics) {
    const state = normalized.states.shimmerState;
    const automationState = normalized.states.automationState;
    const shimmerDetails = normalizeArray(state.shimmerDetails);
    const shimmers = normalizeArray(state.shimmersOnScreen).concat(shimmerDetails).map((shimmer, index) => normalizeShimmer(shimmer, index, economyModel, buffModel));
    const goldenCookieSystem = normalizeGoldenCookieSystem(state.goldenCookieSystem, normalized, economyModel, buffModel, config);
    const wrathCookieSystem = normalizeWrathCookieSystem(state.wrathCookieSystem, normalized);
    const reindeerSystem = normalizeReindeerSystem(state.reindeerSystem, normalized, economyModel);
    const autoCaptureBonus = automationState.autoGoldenCookieEnabled === true ? 0.25 : 0;
    goldenCookieSystem.modeledCaptureRate = clamp01(goldenCookieSystem.observedCaptureRate + autoCaptureBonus);
    goldenCookieSystem.expectedGoldenCookieHitsWithinHorizon = estimateGoldenCookieHits(goldenCookieSystem, config.planningHorizonSeconds);
    goldenCookieSystem.expectedGoldenCookieValueWithinHorizon = goldenCookieSystem.expectedGoldenCookieHitsWithinHorizon * estimateGoldenCookieValue(economyModel, buffModel, normalized.math.bank);

    return {
      shimmersOnScreen: shimmers,
      goldenCookiesOnScreen: numberOrNull(state.goldenCookiesOnScreen) == null
        ? shimmers.filter((shimmer) => shimmer.type === "golden_cookie").length
        : safeNonNegative(state.goldenCookiesOnScreen, 0),
      wrathCookiesOnScreen: numberOrNull(state.wrathCookiesOnScreen) == null
        ? shimmers.filter((shimmer) => shimmer.type === "wrath_cookie").length
        : safeNonNegative(state.wrathCookiesOnScreen, 0),
      reindeerOnScreen: numberOrNull(state.reindeerOnScreen) == null
        ? shimmers.filter((shimmer) => shimmer.type === "reindeer").length
        : safeNonNegative(state.reindeerOnScreen, 0),
      shimmerDetails: shimmers,
      goldenCookieSystem,
      wrathCookieSystem,
      reindeerSystem,
      confidence: aggregateConfidence(shimmers.map((shimmer) => shimmer.confidence).concat(goldenCookieSystem.confidence)),
      riskFlags: unique(shimmers.flatMap((shimmer) => shimmer.riskFlags).concat(wrathCookieSystem.riskFlags))
    };
  }

  function buildBankReserveModel(normalized, economyModel, buffModel, shimmerModel, upgradeModel, config, diagnostics) {
    const state = normalized.states.bankReserveState;
    const automationState = normalized.states.automationState;
    const ascensionState = normalized.states.ascensionState;
    const manualReserveTarget = safeNonNegative(state.targetCookies, 0);
    const luckyReserveTarget = config.standardLuckyReserveSeconds * economyModel.baseCps;
    const frenzyLuckyReserveTarget = config.frenzyLuckyReserveSeconds * economyModel.baseCps;
    const hasFrenzy = buffModel.buffs.some((buff) => /frenzy/i.test(buff.name) && !/click/i.test(buff.name) && buff.remainingTime > 0);
    const hasGetLucky = upgradeModel.ownedUpgrades.some((upgrade) => /get lucky/i.test(upgrade.name || ""));
    const captureRateUsed = chooseReserveCaptureRate(shimmerModel.goldenCookieSystem, automationState);
    const frenzyWeight = hasGetLucky ? 1 : 0.35;
    const luckyWeight = clamp(0.25 + captureRateUsed, 0.25, 1);
    const comboReserveTarget = buffModel.comboState.isComboActive ? economyModel.baseCps * 12000 : 0;
    const chainReserveTarget = estimateChainReserveTarget(upgradeModel, economyModel);
    const ascensionPressure = estimateAscensionPressure(ascensionState, economyModel);
    const ascensionCompression = ascensionPressure > 0.75 ? 0.45 : 1;
    const weightedLuckyTarget = luckyReserveTarget * luckyWeight;
    const weightedFrenzyTarget = hasFrenzy || hasGetLucky ? frenzyLuckyReserveTarget * frenzyWeight * luckyWeight : frenzyLuckyReserveTarget * 0.1;
    const targetBeforeCompression = Math.max(
      manualReserveTarget,
      weightedLuckyTarget,
      weightedFrenzyTarget,
      comboReserveTarget,
      chainReserveTarget
    );
    const targetCookies = targetBeforeCompression * ascensionCompression;
    const softReserve = Math.max(safeNonNegative(state.softReserve, 0), targetCookies);
    const hardReserveFromState = safeNonNegative(state.hardReserve, 0);
    const hardReserveCompression = ascensionCompression < 1 ? Math.max(0.05, ascensionCompression * ascensionCompression) : 1;
    const safetyHardReserve = automationState.safetyRules && automationState.safetyRules.neverSpendBelowHardReserve === false
      ? 0
      : softReserve * 0.15 * hardReserveCompression;
    const hardReserve = Math.max(hardReserveFromState, safetyHardReserve);
    const reserveSatisfied = economyModel.bank >= softReserve;
    const reserveShortfall = Math.max(0, softReserve - economyModel.bank);
    const reason = inferReserveReason(state.reason, {
      hasFrenzy,
      comboPreparationTarget: comboReserveTarget,
      ascensionPressure,
      providedTarget: manualReserveTarget
    });
    const penaltyIfViolated = softReserve > 0
      ? Math.max(0, softReserve - economyModel.bank) * config.softReservePenaltyRatio
      : 0;
    const reserveReasonWeights = {
      lucky_cap: luckyWeight,
      frenzy_lucky: frenzyWeight * luckyWeight,
      combo_preparation: comboReserveTarget > 0 ? 1 : 0,
      next_chain_upgrade: chainReserveTarget > 0 ? 0.75 : 0,
      manual_override: manualReserveTarget > 0 ? 1 : 0,
      ascension_compression: ascensionCompression
    };
    const reserveDiagnostics = {
      hasGetLucky,
      hasFrenzy,
      observedCaptureRate: shimmerModel.goldenCookieSystem.observedCaptureRate,
      modeledCaptureRate: shimmerModel.goldenCookieSystem.modeledCaptureRate,
      captureRateUsed,
      ascensionPressure,
      targetBeforeCompression,
      ascensionCompression,
      hardReserveCompression,
      compressionReason: ascensionCompression < 1 ? "ascension_pressure_high" : null,
      ordinaryLuckyRule: "6000 * baseCps",
      frenzyLuckyRule: "42000 * baseCps",
      getLuckyRule: hasGetLucky ? "frenzy_lucky_participates_full_weight" : "frenzy_lucky_kept_for_diagnostics_with_reduced_weight"
    };

    return {
      targetCookies,
      targetSecondsOfBaseCps: economyModel.baseCps > 0 ? targetCookies / economyModel.baseCps : null,
      targetSecondsOfLiveCps: economyModel.liveCps > 0 ? targetCookies / economyModel.liveCps : null,
      reason,
      hardReserve,
      softReserve,
      penaltyIfViolated,
      bankAfterCandidatePurchase: null,
      reserveSatisfied,
      reserveShortfall,
      luckyReserveTarget,
      frenzyLuckyReserveTarget,
      comboReserveTarget,
      chainReserveTarget,
      manualReserveTarget,
      captureRateUsed,
      reserveReasonWeights,
      reserveDiagnostics,
      luckyReserve: {
        baseLuckyTarget: luckyReserveTarget,
        frenzyPlusLuckyTarget: frenzyLuckyReserveTarget,
        hasGetLucky,
        captureRate: captureRateUsed,
        expectedLuckyLossAtEmptyBank: estimateGoldenCookieValue(economyModel, buffModel, 0)
      },
      applyToCandidate(candidate) {
        return applyReserveToCandidate(candidate, this, economyModel, config);
      },
      confidence: economyModel.baseCps > 0 ? "high" : "heuristic",
      riskFlags: reserveSatisfied ? [] : [RISK_FLAGS.breaksSoftReserve]
    };
  }

  function buildGrandmapocalypseModel(normalized, economyModel, shimmerModel, upgradeModel, config, diagnostics) {
    const state = normalized.states.grandmapocalypseState;
    const wrinklers = normalizeArray(state.wrinklers).map((wrinkler, index) => modelWrinkler(wrinkler, index, economyModel));
    const totalSuckedCookies = numberOrNull(state.totalSuckedCookies) == null
      ? sum(wrinklers.map((wrinkler) => wrinkler.suckedCookies))
      : safeNonNegative(state.totalSuckedCookies, 0);
    const totalPopValue = sum(wrinklers.map((wrinkler) => wrinkler.currentPopValue));
    const wrinklerCount = numberOrNull(state.wrinklerCount) == null
      ? wrinklers.filter((wrinkler) => wrinkler.phase !== "absent").length
      : safeNonNegative(state.wrinklerCount, 0);
    const idleHoldMode = getPath(normalized.states, ["automationState", "mode"]) === "idle" && getPath(normalized.states, ["automationState", "autoWrinklerEnabled"]) !== true;
    const longRunEffectiveCpsGain = economyModel.baseCps * wrinklerCount * 0.005;
    const visibleCpsLoss = economyModel.baseCps * wrinklerCount * 0.05;
    const wrinklerHoldValue = idleHoldMode ? Math.max(totalPopValue, totalSuckedCookies + longRunEffectiveCpsGain * 3600) : Math.max(0, totalSuckedCookies * 0.1);
    const wrathCookieRate = numberOrNull(state.wrathCookieRate) == null
      ? inferWrathRate(state.grandmapocalypseStage)
      : clamp01(state.wrathCookieRate);
    return {
      grandmapocalypseStage: normalizeGrandmapocalypseStage(state.grandmapocalypseStage),
      researchState: state.researchState || normalized.states.upgradeState.researchState || null,
      pledgeState: normalizePledgeState(state.pledgeState),
      covenantState: normalizeCovenantState(state.covenantState),
      wrinklers,
      wrinklerCount,
      maxWrinklers: safeNonNegative(state.maxWrinklers, Math.max(10, wrinklerCount)),
      totalSuckedCookies,
      wrathCookieRate,
      currentPopValue: totalPopValue,
      totalPopValue,
      longRunEffectiveCps: economyModel.baseCps * (1 + wrinklerCount * 0.005),
      shortTermVisibleCpsLoss: visibleCpsLoss,
      liquidityValue: totalPopValue,
      holdValue: wrinklerHoldValue,
      popNowValue: totalPopValue,
      wrinklerValue: {
        totalSuckedCookies,
        totalRewardIfPopped: totalPopValue,
        holdValue: wrinklerHoldValue,
        popNowValue: totalPopValue,
        visibleCpsLoss,
        longRunEffectiveCpsGain,
        idleHoldMode
      },
      popRisk: wrinklers.some((wrinkler) => wrinkler.isShiny) ? "protect_shiny_wrinkler" : null,
      confidence: aggregateConfidence(wrinklers.map((wrinkler) => wrinkler.confidence)),
      riskFlags: wrinklers.some((wrinkler) => wrinkler.isShiny) ? [RISK_FLAGS.wrinklerLiquidityRisk] : []
    };
  }

  function buildPantheonModel(normalized, economyModel, buildingModel, priceModel, config, diagnostics) {
    const state = normalized.states.pantheonState;
    const slots = {
      diamond: state.slots && state.slots.diamond ? state.slots.diamond : null,
      ruby: state.slots && state.slots.ruby ? state.slots.ruby : null,
      jade: state.slots && state.slots.jade ? state.slots.jade : null
    };
    const godzamokSlot = findGodzamokSlot(slots);
    const godzamokState = state.godzamokState || {};
    const sellableBuildings = buildingModel.sellEfficiency
      .filter((item) => item.sellCount > 0 && item.cpsContribution < 0.15)
      .map((item) => item.buildingId);
    const recommendedSellPlan = sellableBuildings
      .map((buildingId) => buildGodzamokSellPlan(buildingId, godzamokSlot, buildingModel, economyModel, priceModel, normalized))
      .filter((plan) => plan.sellCount > 0);
    return {
      unlocked: state.unlocked === true,
      templeLevel: safeNonNegative(state.templeLevel, null),
      slots,
      activeSpirits: normalizeArray(state.activeSpirits),
      swapsRemaining: safeNonNegative(state.swapsRemaining, null),
      maxSwaps: safeNonNegative(state.maxSwaps, null),
      nextSwapRechargeTime: safeNonNegative(state.nextSwapRechargeTime, null),
      spiritEffects: normalizeSpiritEffects(state.spiritEffects),
      godzamokState: {
        isSlotted: godzamokSlot != null,
        slot: godzamokSlot,
        active: godzamokState.active === true,
        remainingTime: safeNonNegative(godzamokState.remainingTime, 0),
        buildingsSoldForBuff: safeNonNegative(godzamokState.buildingsSoldForBuff, 0),
        currentClickMultiplier: safeNonNegative(godzamokState.currentClickMultiplier, godzamokSlot ? 1 : 0),
        sellableBuildings,
        recommendedSellPlan
      },
      confidence: state.unlocked === true ? "high" : "parsed",
      riskFlags: recommendedSellPlan.length ? [RISK_FLAGS.godzamokSellRisk] : []
    };
  }

  function buildGrimoireModel(normalized, economyModel, buffModel, shimmerModel, config, diagnostics) {
    const state = normalized.states.grimoireState;
    const spellCosts = normalizeSpellCosts(state.spellCosts);
    const canCast = Object.keys(spellCosts).map((spellName) => normalizeSpellCastability(spellName, spellCosts[spellName], state));
    const currentMagic = safeNonNegative(state.currentMagic, 0);
    const maxMagic = safeNonNegative(state.maxMagic, 0);
    const magicRegen = safeNonNegative(state.magicRegen, maxMagic > 0 ? maxMagic / 3600 : 0);
    const fthofCost = safeNonNegative(spellCosts.forceTheHandOfFate, null);
    const buildingCounts = normalizeArray(normalized.states.buildingState && normalized.states.buildingState.buildingCounts);
    const buildingsOwned = safeNonNegative(state.buildingsOwned, sum(buildingCounts.map((count) => safeNonNegative(count, 0))));
    const supremeIntellectAuraMult = safeNonNegative(state.supremeIntellectAuraMult, state.supremeIntellectActive === true ? 1 : 0);
    const timeToFtHoF = fthofCost == null || currentMagic >= fthofCost
      ? 0
      : magicRegen > 0 ? (fthofCost - currentMagic) / magicRegen : Infinity;
    const predicted = state.predictedSpellOutcomes || {};
    const castHistory = normalizeCastHistory(state.castHistory);
    const exactPrediction = predicted.confidence === "exact" ? {
      confidence: "exact",
      nextFtHoF: predicted.nextFtHoF,
      nextFtHoFBackfire: predicted.nextFtHoFBackfire === true,
      secondFtHoF: predicted.secondFtHoF,
      secondFtHoFBackfire: predicted.secondFtHoFBackfire === true,
      seasonVariants: predicted.seasonVariants
    } : null;
    const fthofPrediction = predictForceTheHandOfFate({
      seed: getPath(normalized.states, ["environmentState", "seed"]) || getPath(normalized.states, ["environmentState", "saveSeed"]),
      totalSpellsCast: castHistory.totalSpellsCast,
      currentSeason: getPath(normalized.states, ["seasonState", "currentSeason"]),
      goldenCookiesOnScreen: shimmerModel.goldenCookiesOnScreen,
      wrathCookiesOnScreen: shimmerModel.wrathCookiesOnScreen,
      buildingsOwned,
      activeBuffNames: buffModel.buffs.map((buff) => safeString(buff.name, "")).filter(Boolean),
      dragonflightActive: buffModel.buffs.some((buff) => /dragonflight/i.test(buff.name || "") && safeNonNegative(buff.remainingTime, 0) > 0),
      diminishIneptitudeActive: state.diminishIneptitudeActive === true || buffModel.buffs.some((buff) => /magic adept|diminish ineptitude/i.test(buff.name || "") && safeNonNegative(buff.remainingTime, 0) > 0),
      magicIneptActive: state.magicIneptActive === true || buffModel.buffs.some((buff) => /magic inept/i.test(buff.name || "") && safeNonNegative(buff.remainingTime, 0) > 0),
      supremeIntellectActive: state.supremeIntellectActive === true || supremeIntellectAuraMult > 0,
      supremeIntellectAuraMult,
      currentMagic,
      maxMagic,
      wizardTowerCount: safeNonNegative(state.wizardTowerCount, null),
      wizardTowerLevel: safeNonNegative(state.wizardTowerLevel, null),
      fthofCost,
      failChance: safeNonNegative(state.fthofFailChance, null),
      runtimeAlgorithmVerified: state.fthofRuntimeCheck && state.fthofRuntimeCheck.verified === true,
      runtimeAlgorithmReason: state.fthofRuntimeCheck && state.fthofRuntimeCheck.reason,
      runtimeAlgorithmWarnings: state.fthofRuntimeCheck && state.fthofRuntimeCheck.warnings,
      spellName: state.fthofSpellName,
      spellId: state.fthofSpellId,
      explicitPrediction: exactPrediction,
      __testOnlyExactFtHoFOutcomes: predicted.__testOnlyExactFtHoFOutcomes
    }, {
      __testOnlyExactFtHoFOutcomes: predicted.__testOnlyExactFtHoFOutcomes,
      seasonVariants: predicted.seasonVariants
    });
    return {
      unlocked: state.unlocked === true,
      wizardTowerCount: safeNonNegative(state.wizardTowerCount, null),
      wizardTowerLevel: safeNonNegative(state.wizardTowerLevel, null),
      buildingsOwned,
      supremeIntellectAuraMult,
      currentMagic,
      maxMagic,
      magicRegen,
      spells: normalizeArray(state.spells),
      spellCosts,
      canCast,
      castHistory,
      predictedSpellOutcomes: {
        nextFtHoF: fthofPrediction.next ? fthofPrediction.next.outcome : null,
        nextFtHoFBackfire: fthofPrediction.next ? fthofPrediction.next.backfire === true : false,
        secondFtHoF: fthofPrediction.second ? fthofPrediction.second.outcome : null,
        secondFtHoFBackfire: fthofPrediction.second ? fthofPrediction.second.backfire === true : false,
        confidence: fthofPrediction.confidence || "unknown",
        predictionVersion: fthofPrediction.predictionVersion,
        reason: fthofPrediction.reason,
        warnings: fthofPrediction.warnings,
        seasonVariants: fthofPrediction.seasonVariants,
        nextFtHoFPrediction: fthofPrediction.next,
        secondFtHoFPrediction: fthofPrediction.second,
        branchTrace: fthofPrediction.branchTrace,
        randomTrace: fthofPrediction.randomTrace,
        predictionContext: fthofPrediction.predictionContext,
        riskFlags: fthofPrediction.riskFlags
      },
      forceTheHandOfFate: {
        affordableByMagic: fthofCost != null && currentMagic >= fthofCost,
        timeToCast: timeToFtHoF,
        predictedOutcome: fthofPrediction.next ? fthofPrediction.next.outcome : null,
        existingGoldenCookieBackfireRisk: shimmerModel.goldenCookiesOnScreen > 0 ? 0.15 : 0,
        comboAlignmentValue: buffModel.comboState.isComboActive ? economyModel.baseCps * buffModel.comboState.remainingWindow : 0,
        spellCookieValue: estimateGoldenCookieValue(economyModel, buffModel, economyModel.bank),
        wrathRisk: fthofPrediction.next && fthofPrediction.next.backfire === true ? 0.75 : 0.1,
        castPolicy: "model_only_requires_autoSpellEnabled_and_safety_clearance"
      },
      lumpRefillState: normalizeLumpRefillState(state.lumpRefillState, economyModel, buffModel),
      confidence: state.unlocked === true ? aggregateConfidence(canCast.map((item) => item.confidence)) : "high",
      riskFlags: unique(normalizeArray(fthofPrediction.riskFlags).concat(fthofPrediction.next && fthofPrediction.next.backfire === true ? RISK_FLAGS.spellBackfireRisk : []))
    };
  }

  function buildGardenModel(normalized, economyModel, buffModel, achievementMilkModel, config, diagnostics) {
    const state = normalized.states.gardenState;
    const isFrozen = state.isFrozen === true;
    const plants = normalizeArray(state.plants).map((plant, index) => normalizeGardenPlant(plant, index));
    const harvestTargets = normalizeArray(state.harvestTargets).map((target, index) => normalizeHarvestTarget(target, index, economyModel, buffModel));
    const matureComboTargets = plants
      .filter((plant) => plant.isMature && plant.canHarvest && plant.effects.some((effect) => /cookie|cps|golden|click/i.test(String(effect))))
      .map((plant) => ({
        plant: plant.plantType,
        expectedReward: economyModel.baseCps * 60,
        bestHarvestWindow: buffModel.comboState.isComboActive ? "now" : "next_combo",
        comboRequired: true,
        shouldHarvestNow: buffModel.comboState.isComboActive,
        risk: isFrozen ? null : "decay_timing",
        confidence: "heuristic"
      }));
    return {
      unlocked: state.unlocked === true,
      farmLevel: safeNonNegative(state.farmLevel, null),
      plotSize: state.plotSize || null,
      soil: state.soil || null,
      isFrozen,
      nextTickTime: safeNonNegative(state.nextTickTime, null),
      plants,
      unlockedSeeds: normalizeArray(state.unlockedSeeds),
      gardenEffects: normalizeGardenEffects(state.gardenEffects, isFrozen),
      harvestTargets: harvestTargets.concat(matureComboTargets),
      confidence: state.unlocked === true ? "parsed" : "high",
      riskFlags: harvestTargets.concat(matureComboTargets).some((target) => target.risk) ? [RISK_FLAGS.gardenTimingRisk] : []
    };
  }

  function buildStockMarketModel(normalized, economyModel, buffModel, config, diagnostics) {
    const state = normalized.states.stockMarketState;
    const goods = normalizeArray(state.goods).map((good, index) => normalizeStockGood(good, index));
    const loans = normalizeLoans(state.loans);
    const loanDebuffCost = sum(loans.loanDebuffs.map((loan) => Math.abs(safeNonNegative(loan.cpsPenalty || loan.multiplier, 0)) * economyModel.baseCps));
    return {
      unlocked: state.unlocked === true,
      bankLevel: safeNonNegative(state.bankLevel, null),
      officeLevel: safeNonNegative(state.officeLevel, null),
      brokers: safeNonNegative(state.brokers, null),
      goods,
      loans,
      marketTick: safeNonNegative(state.marketTick, null),
      profits: {
        currentProfit: safeNumber(getPath(state, ["profits", "currentProfit"]), 0),
        lifetimeProfit: safeNumber(getPath(state, ["profits", "lifetimeProfit"]), 0),
        profitThisAscension: safeNumber(getPath(state, ["profits", "profitThisAscension"]), 0)
      },
      highestUnbuffedCpsThisAscension: safeNonNegative(state.highestUnbuffedCpsThisAscension, economyModel.highestUnbuffedCpsThisAscension),
      loanOpportunity: {
        canTakeLoan: loans.canTakeLoan,
        comboValue: loans.canTakeLoan ? economyModel.baseCps * 60 * Math.max(1, buffModel.buffMultipliers.cpsMultiplier) : 0,
        debuffCost: loanDebuffCost,
        riskFlags: loans.loanDebuffs.length ? [RISK_FLAGS.loanDebuffRisk] : []
      },
      confidence: state.unlocked === true ? "parsed" : "high",
      riskFlags: loans.loanDebuffs.length ? [RISK_FLAGS.loanDebuffRisk] : []
    };
  }

  function buildDragonModel(normalized, economyModel, buffModel, config, diagnostics) {
    const state = normalized.states.dragonState;
    const primary = getPath(state, ["dragonAuras", "primary"]) || null;
    const secondary = getPath(state, ["dragonAuras", "secondary"]) || null;
    const auraEffects = [primary, secondary].filter(Boolean).map((aura) => inferDragonAuraEffect(aura, economyModel, buffModel));
    return {
      unlocked: state.unlocked === true,
      dragonLevel: safeNonNegative(state.dragonLevel, null),
      dragonAuras: { primary, secondary },
      auraSlots: safeNonNegative(state.auraSlots, primary && secondary ? 2 : primary ? 1 : 0),
      canSwitchAura: state.canSwitchAura === true,
      switchAuraCost: safeNonNegative(state.switchAuraCost, null),
      dragonDrops: normalizeArray(state.dragonDrops),
      dragonBuffs: normalizeArray(state.dragonBuffs),
      auraEffects,
      confidence: auraEffects.length ? aggregateConfidence(auraEffects.map((effect) => effect.confidence)) : "high",
      riskFlags: state.canSwitchAura === true ? [RISK_FLAGS.auraSwitchCostRisk] : []
    };
  }

  function buildComboOrchestrationModel(normalized, modelState, config, diagnostics) {
    const automationState = normalized.states.automationState || {};
    const existing = normalized.states.comboOrchestrationState || {};
    const activeBuffs = modelState.buffModel.buffs
      .filter((buff) => safeNonNegative(buff.remainingTime, 0) > 0)
      .map((buff) => Object.assign({}, buff, { flags: classifyComboBuff(buff) }));
    const activeBuffFlags = {
      frenzy: activeBuffs.some((buff) => buff.flags.frenzy),
      clickFrenzy: activeBuffs.some((buff) => buff.flags.clickFrenzy),
      buildingSpecial: activeBuffs.some((buff) => buff.flags.buildingSpecial),
      elderFrenzy: activeBuffs.some((buff) => buff.flags.elderFrenzy),
      dragonHarvest: activeBuffs.some((buff) => buff.flags.dragonHarvest),
      dragonflight: activeBuffs.some((buff) => buff.flags.dragonflight),
      clot: activeBuffs.some((buff) => buff.flags.clot),
      cursedFinger: activeBuffs.some((buff) => buff.flags.cursedFinger),
      godzamok: activeBuffs.some((buff) => buff.flags.godzamok)
    };
    const positiveBuffs = activeBuffs.filter((buff) => isPositiveComboBuff(buff));
    const cpsMultiplier = positiveBuffs
      .filter((buff) => buff.flags.frenzy || buff.flags.buildingSpecial || buff.flags.elderFrenzy || buff.flags.dragonHarvest || normalizeArray(buff.affects).includes("cps") || normalizeArray(buff.affects).includes("building"))
      .reduce((product, buff) => product * multiplierOrOne(buff.multiplier), 1);
    const clickMultiplier = positiveBuffs
      .filter((buff) => buff.flags.clickFrenzy || buff.flags.dragonflight || buff.flags.godzamok || normalizeArray(buff.affects).includes("click"))
      .reduce((product, buff) => product * multiplierOrOne(buff.multiplier), 1);
    const remainingTimes = positiveBuffs.map((buff) => safeNonNegative(buff.remainingTime, 0)).filter((time) => time > 0);
    const shortestPositiveBuffRemaining = remainingTimes.length ? Math.min.apply(null, remainingTimes) : null;
    const burstWindowSeconds = shortestPositiveBuffRemaining == null
      ? 0
      : Math.min(shortestPositiveBuffRemaining, safeNonNegative(config.comboMaxBurstSeconds, 15));
    const comboScore = computeComboScore(activeBuffFlags);
    const comboTier = computeComboTier(comboScore);
    const configuredClickCps = safeNonNegative(automationState.clicksPerSecond, 0);
    const clickBurstCps = configuredClickCps > 0
      ? Math.min(safeNonNegative(config.comboMaxClicksPerSecond, 80), configuredClickCps)
      : safeNonNegative(config.comboMaxClicksPerSecond, 80);
    const highFrequencyClickPlan = {
      shouldClick: Boolean(
        activeBuffFlags.clickFrenzy ||
        activeBuffFlags.dragonflight ||
        activeBuffFlags.elderFrenzy ||
        activeBuffFlags.godzamok ||
        comboScore >= safeNonNegative(config.comboMinimumScoreToExecute, 500)
      ),
      clicksPerSecond: clickBurstCps,
      durationSeconds: Math.min(burstWindowSeconds, safeNonNegative(config.comboMaxBurstSeconds, 15)),
      triggerReason: comboScore >= safeNonNegative(config.comboMinimumScoreToExecute, 500) ? "combo_score_execute_threshold" : inferClickBurstTriggerReason(activeBuffFlags),
      riskFlags: config.allowHighFrequencyClickBurst === true || automationState.allowHighFrequencyClickBurst === true ? [] : ["allowHighFrequencyClickBurst=false"]
    };
    if (!highFrequencyClickPlan.shouldClick) {
      highFrequencyClickPlan.clicksPerSecond = null;
      highFrequencyClickPlan.durationSeconds = 0;
      highFrequencyClickPlan.triggerReason = "no_click_burst_trigger";
    }

    const fthofPlan = buildFtHoFComboPlan(normalized, modelState.grimoireModel, activeBuffFlags, comboScore, config, diagnostics);
    const towerDualCastPlan = planWizardTowerDualCast(normalized, modelState.grimoireModel, null, config);
    const godzamokPlan = buildComboGodzamokPlan(normalized, modelState, { comboScore, highFrequencyClickPlan }, config);
    const recoveryPlan = {
      rebuildBuildings: godzamokPlan.rebuildAfter ? godzamokPlan.sellPlan
        .filter((entry) => entry.protected !== true && safeNonNegative(entry.amount, 0) > 0)
        .map((entry) => ({
          buildingId: entry.buildingId,
          buildingName: entry.buildingName,
          amount: entry.amount,
          reason: "restore_after_godzamok_combo"
        })) : [],
      restoreWizardTowers: towerDualCastPlan.possible === true && towerDualCastPlan.restoreAfter === true ? {
        buildingId: 7,
        buildingName: "Wizard tower",
        amount: towerDualCastPlan.wizardTowersToSell,
        reason: "restore_after_dual_cast"
      } : null,
      stopClicker: highFrequencyClickPlan.shouldClick,
      verifyStateAfter: true
    };

    towerDualCastPlan.recoveryPlan = recoveryPlan.restoreWizardTowers;
    return {
      unlocked: Boolean(modelState.grimoireModel.unlocked || modelState.pantheonModel.unlocked || activeBuffs.length),
      mode: automationState.mode || "idle",
      phase: existing.phase || automationState.comboPhase || "OBSERVING",
      armed: existing.armed === true || automationState.comboArmed === true,
      active: existing.active === true || ["CASTING_FTHOF", "DUALCAST_TOWER_SELL", "CASTING_SECOND_FTHOF", "GODZAMOK_SELL", "CLICK_BURST", "RECOVERY"].includes(existing.phase || automationState.comboPhase),
      abortReason: existing.abortReason || automationState.comboAbortReason || null,
      comboScore,
      comboTier,
      activeBuffSummary: activeBuffs.map((buff) => ({
        name: buff.name,
        type: buff.type,
        multiplier: buff.multiplier,
        remainingTime: buff.remainingTime,
        affects: normalizeArray(buff.affects)
      })),
      activeBuffFlags,
      cpsMultiplier,
      clickMultiplier,
      shortestPositiveBuffRemaining,
      burstWindowSeconds,
      fthofPlan,
      towerDualCastPlan,
      godzamokPlan,
      highFrequencyClickPlan,
      recoveryPlan,
      lastComboLedgerEntryId: existing.lastComboLedgerEntryId || null,
      lastComboResult: existing.lastComboResult || null
    };
  }

  function classifyComboBuff(buff) {
    const name = String(buff && buff.name || "");
    return {
      frenzy: /^frenzy$/i.test(name),
      clickFrenzy: /click frenzy/i.test(name),
      buildingSpecial: /building special|high-five|congregation|luxuriant harvest|ore vein|oiled-up|juicy profits|fervent adoration|manabloom|delicious lifeforms|breakthrough|righteous cataclysm|golden ages|extra cycles|solar flare|winning streak|macrocosm|refactoring|cosmic nursery|brainstorm/i.test(name),
      elderFrenzy: /elder frenzy/i.test(name),
      dragonHarvest: /dragon harvest/i.test(name),
      dragonflight: /dragonflight/i.test(name),
      clot: /^clot$/i.test(name),
      cursedFinger: /cursed finger/i.test(name),
      godzamok: /devastation|godzamok/i.test(name)
    };
  }

  function isPositiveComboBuff(buff) {
    const flags = buff.flags || classifyComboBuff(buff);
    if (flags.clot || flags.cursedFinger) return false;
    if (buff.isNegative === true) return false;
    return safeNonNegative(buff.remainingTime, 0) > 0 && (
      buff.isPositive === true ||
      multiplierOrOne(buff.multiplier) >= 1 ||
      flags.frenzy ||
      flags.clickFrenzy ||
      flags.buildingSpecial ||
      flags.elderFrenzy ||
      flags.dragonHarvest ||
      flags.dragonflight ||
      flags.godzamok
    );
  }

  function computeComboScore(flags) {
    let score = 0;
    if (flags.frenzy) score += 40;
    if (flags.buildingSpecial) score += 120;
    if (flags.dragonHarvest) score += 160;
    if (flags.dragonflight) score += 240;
    if (flags.clickFrenzy) score += 350;
    if (flags.elderFrenzy) score += 600;
    if (flags.godzamok) score += 200;
    if (flags.clickFrenzy && flags.frenzy) score += 150;
    if (flags.clickFrenzy && flags.buildingSpecial) score += 250;
    if (flags.clickFrenzy && flags.dragonHarvest) score += 300;
    if (flags.clickFrenzy && flags.dragonflight) score += 350;
    if (flags.elderFrenzy && flags.clickFrenzy) score += 800;
    if (flags.frenzy && flags.buildingSpecial && flags.clickFrenzy) score += 500;
    if (flags.clot) score -= 200;
    if (flags.cursedFinger) score -= 200;
    return score;
  }

  function computeComboTier(score) {
    if (score < 100) return "none";
    if (score < 250) return "minor";
    if (score < 500) return "good";
    if (score < 1000) return "major";
    return "god_combo";
  }

  function inferClickBurstTriggerReason(flags) {
    if (flags.clickFrenzy) return "click_frenzy_active";
    if (flags.dragonflight) return "dragonflight_active";
    if (flags.elderFrenzy) return "elder_frenzy_active";
    if (flags.godzamok) return "godzamok_active";
    return "combo_score_execute_threshold";
  }

  function buildFtHoFComboPlan(normalized, grimoireModel, activeBuffFlags, comboScore, config, diagnostics) {
    const predicted = grimoireModel.predictedSpellOutcomes || {};
    const nextPrediction = predicted.nextFtHoFPrediction || normalizePredictedOutcome(predicted.nextFtHoF, predicted.nextFtHoFBackfire, 1);
    const secondPrediction = predicted.secondFtHoFPrediction || normalizePredictedOutcome(predicted.secondFtHoF, predicted.secondFtHoFBackfire, 2);
    const confidence = predicted.confidence || "unknown";
    const riskFlags = unique(normalizeArray(predicted.warnings).concat(normalizeArray(predicted.riskFlags)));
    const valuableNext = nextPrediction && ["S", "A"].includes(nextPrediction.valueTier);
    const canTrust = confidence === "exact";
    const canCast = grimoireModel.currentMagic >= safeNonNegative(grimoireModel.spellCosts.forceTheHandOfFate, Infinity);
    const hasComboContext = comboScore >= safeNonNegative(config.comboMinimumScoreToExecute, 500) ||
      (nextPrediction && nextPrediction.outcome === "Click Frenzy" && (activeBuffFlags.frenzy || activeBuffFlags.buildingSpecial));
    let reason = "prediction_not_trusted";
    if (!grimoireModel.unlocked) reason = "grimoire_locked";
    else if (!canCast) reason = "insufficient_magic";
    else if (!canTrust) reason = "prediction_confidence_unknown";
    else if (predicted.nextFtHoFBackfire === true) reason = "predicted_backfire";
    else if (!valuableNext) reason = "predicted_outcome_not_combo_valuable";
    else if (!hasComboContext) reason = "combo_score_below_execute_threshold";
    else if (activeBuffFlags.cursedFinger) reason = "cursed_finger_active";
    else reason = "valuable_fthof_window";
    if (!canTrust && diagnostics && !normalizeArray(diagnostics.modelWarnings).includes("FtHoF prediction is not exact; automatic casting remains blocked")) {
      diagnostics.modelWarnings.push("FtHoF prediction is not exact; automatic casting remains blocked");
    }
    return {
      canPredict: predicted.confidence !== "unknown" && predicted.nextFtHoF != null,
      predictionConfidence: confidence,
      nextOutcome: predicted.nextFtHoF || null,
      nextBackfire: predicted.nextFtHoFBackfire === true,
      secondOutcome: predicted.secondFtHoF || null,
      secondBackfire: predicted.secondFtHoFBackfire === true,
      bestSeasonVariant: predicted.seasonVariants && predicted.seasonVariants[0] ? predicted.seasonVariants[0] : null,
      shouldCastNow: reason === "valuable_fthof_window",
      shouldDualCast: secondPrediction && ["S", "A"].includes(secondPrediction.valueTier) && canTrust && reason === "valuable_fthof_window",
      expectedValue: nextPrediction ? scoreFtHoFOutcomeValue(nextPrediction, normalized.math.baseCps, comboScore) : 0,
      riskFlags,
      reason
    };
  }

  function predictForceTheHandOfFate(input, options) {
    const safeInput = isPlainObject(input) ? input : {};
    const safeOptions = isPlainObject(options) ? options : {};
    const warnings = [];
    const riskFlags = [];
    const baseOutput = {
      canPredict: false,
      confidence: "unknown",
      predictionVersion: "fthof-exact-v2",
      reason: "missing_required_prediction_inputs",
      warnings,
      next: null,
      second: null,
      seasonVariants: [],
      branchTrace: [],
      randomTrace: [],
      predictionContext: null,
      riskFlags
    };

    if (!safeInput.seed) {
      warnings.push("missing_seed");
      return baseOutput;
    }
    if (!Number.isFinite(Number(safeInput.totalSpellsCast))) {
      warnings.push("missing_total_spells_cast");
      return baseOutput;
    }

    const exactOutcomes = normalizeArray(safeOptions.__testOnlyExactFtHoFOutcomes || safeInput.__testOnlyExactFtHoFOutcomes);
    if (exactOutcomes.length) {
      const next = normalizePredictedOutcome(exactOutcomes[0], exactOutcomes[0] && exactOutcomes[0].backfire, 1);
      const second = exactOutcomes.length > 1 ? normalizePredictedOutcome(exactOutcomes[1], exactOutcomes[1] && exactOutcomes[1].backfire, 2) : null;
      if (next && next.backfire) riskFlags.push(RISK_FLAGS.spellBackfireRisk);
      return {
        canPredict: Boolean(next),
        confidence: "exact",
        predictionVersion: "fthof-exact-v2.__testOnlyExactFtHoFOutcomes",
        reason: next ? "__testOnlyExactFtHoFOutcomes_supplied" : "deterministic_outcome_missing",
        warnings,
        next,
        second,
        seasonVariants: normalizeArray(safeOptions.seasonVariants || safeInput.seasonVariants),
        branchTrace: [{ offset: 1, branch: "test_only_exact_outcomes" }],
        randomTrace: [],
        predictionContext: buildFtHoFPredictionContext(safeInput),
        riskFlags
      };
    }

    const requiredNumberFields = [
      ["goldenCookiesOnScreen", "missing_golden_cookies_on_screen"],
      ["wrathCookiesOnScreen", "missing_wrath_cookies_on_screen"],
      ["currentMagic", "missing_current_magic"],
      ["maxMagic", "missing_max_magic"],
      ["wizardTowerCount", "missing_wizard_tower_count"],
      ["wizardTowerLevel", "missing_wizard_tower_level"],
      ["fthofCost", "missing_fthof_cost"],
      ["failChance", "missing_fail_chance"]
    ];
    requiredNumberFields.forEach(([field, warning]) => {
      if (!Number.isFinite(Number(safeInput[field]))) warnings.push(warning);
    });
    if (safeInput.currentSeason === null || safeInput.currentSeason === undefined) warnings.push("missing_current_season");
    if (!Array.isArray(safeInput.activeBuffNames)) warnings.push("missing_active_buff_names");
    if (warnings.length) return Object.assign(baseOutput, { warnings });

    if (safeInput.runtimeAlgorithmVerified !== true) {
      const algorithmWarnings = normalizeArray(safeInput.runtimeAlgorithmWarnings);
      return Object.assign(baseOutput, {
        confidence: "unsafe",
        reason: safeInput.runtimeAlgorithmReason || "fthof_runtime_algorithm_not_verified",
        warnings: unique(warnings.concat(["fthof_runtime_algorithm_not_verified"], algorithmWarnings)),
        predictionContext: buildFtHoFPredictionContext(safeInput)
      });
    }

    const next = simulateFtHoFCastAtOffset(safeInput, Math.floor(Number(safeInput.totalSpellsCast)), 1);
    const second = simulateFtHoFCastAtOffset(safeInput, Math.floor(Number(safeInput.totalSpellsCast)) + 1, 2);
    if (next && next.backfire) riskFlags.push(RISK_FLAGS.spellBackfireRisk);
    if (second && second.backfire) riskFlags.push("second_spell_backfire_risk");
    const seasonVariants = buildFtHoFSeasonVariants(safeInput);
    const branchTrace = normalizeArray(next && next.branchTrace).concat(normalizeArray(second && second.branchTrace));
    const randomTrace = normalizeArray(next && next.randomTrace).concat(normalizeArray(second && second.randomTrace));
    return {
      canPredict: Boolean(next),
      confidence: next ? "exact" : "unknown",
      predictionVersion: "fthof-exact-v2.cookie-clicker-runtime-verified",
      reason: next ? "exact_cookie_clicker_grimoire_algorithm" : "prediction_failed",
      warnings,
      next,
      second,
      seasonVariants,
      branchTrace,
      randomTrace,
      predictionContext: buildFtHoFPredictionContext(safeInput),
      riskFlags: unique(riskFlags)
    };
  }

  function buildFtHoFSeasonVariants(input) {
    return FTHOF_SEASONS.map((season) => {
      const variantInput = Object.assign({}, input, { currentSeason: season });
      const next = simulateFtHoFCastAtOffset(variantInput, Math.floor(Number(input.totalSpellsCast)), 1);
      const second = simulateFtHoFCastAtOffset(variantInput, Math.floor(Number(input.totalSpellsCast)) + 1, 2);
      return {
        season: season || "none",
        nextOutcome: next ? next.outcome : null,
        nextBackfire: next ? next.backfire : null,
        secondOutcome: second ? second.outcome : null,
        secondBackfire: second ? second.backfire : null
      };
    });
  }

  function buildFtHoFPredictionContext(input) {
    return {
      seed: safeString(input && input.seed, null),
      totalSpellsCast: numberOrNull(input && input.totalSpellsCast),
      currentSeason: safeString(input && input.currentSeason, null),
      currentMagic: numberOrNull(input && input.currentMagic),
      maxMagic: numberOrNull(input && input.maxMagic),
      spellCost: numberOrNull(input && input.fthofCost),
      failChance: numberOrNull(input && input.failChance),
      goldenCookiesOnScreen: numberOrNull(input && input.goldenCookiesOnScreen),
      wrathCookiesOnScreen: numberOrNull(input && input.wrathCookiesOnScreen),
      buildingsOwned: numberOrNull(input && input.buildingsOwned),
      activeBuffNames: normalizeArray(input && input.activeBuffNames),
      dragonflightActive: input && input.dragonflightActive === true,
      runtimeAlgorithmVerified: input && input.runtimeAlgorithmVerified === true,
      runtimeAlgorithmReason: safeString(input && input.runtimeAlgorithmReason, null),
      spellName: safeString(input && input.spellName, null),
      spellId: numberOrNull(input && input.spellId)
    };
  }

  function simulateFtHoFCastAtOffset(input, spellOffset, outputOffset) {
    const random = createCookieClickerSeededRandom(`${String(input.seed)}/${spellOffset}`);
    const randomTrace = [];
    const branchTrace = [];
    const draw = createFtHoFRandomDraw(random, randomTrace, outputOffset);
    const failChance = Number.isFinite(Number(input.failChance)) ? clamp01(Number(input.failChance)) : computeFtHoFFailChance(input);
    const failRoll = draw("fail_roll");
    const backfire = failRoll >= 1 - failChance;
    branchTrace.push({ offset: outputOffset, branch: backfire ? "backfire" : "success", failChance, failRoll });
    // Cookie Clicker constructs the shimmer before assigning its forced result.
    // The golden shimmer init consumes season sprite RNG, then x/y position RNG.
    consumeFtHoFShimmerInitRandoms(draw, input.currentSeason, branchTrace, outputOffset);
    const internalOutcome = backfire
      ? simulateFtHoFBackfireOutcome(draw, branchTrace, outputOffset)
      : simulateFtHoFSuccessOutcome(draw, input, branchTrace, outputOffset);
    const outcome = mapFtHoFInternalOutcome(internalOutcome);
    const prediction = normalizePredictedOutcome({
      outcome,
      backfire,
      probability: backfire ? failChance : 1 - failChance,
      isNegative: backfire || /ruin|clot|cursed finger/i.test(outcome),
      seedUsed: `${String(input.seed)}/${spellOffset}`,
      spellOffset,
      randomTrace,
      branchTrace,
      failChance,
      internalOutcome
    }, backfire, outputOffset);
    return prediction;
  }

  function computeFtHoFFailChance(input) {
    let failChance = 0.15;
    if (input.diminishIneptitudeActive === true || input.magicAdeptActive === true) failChance *= 0.1;
    if (input.magicIneptActive === true) failChance *= 5;
    const supremeIntellectAuraMult = safeNonNegative(input.supremeIntellectAuraMult, input.supremeIntellectActive === true ? 1 : 0);
    failChance *= 1 + 0.1 * supremeIntellectAuraMult;
    const shimmerCount = safeNonNegative(input.goldenCookiesOnScreen, 0) + safeNonNegative(input.wrathCookiesOnScreen, 0);
    failChance += 0.15 * shimmerCount;
    return clamp01(failChance);
  }

  function createFtHoFRandomDraw(random, trace, offset) {
    return function draw(label) {
      const value = random();
      trace.push({ offset, label, value });
      return value;
    };
  }

  function consumeFtHoFShimmerInitRandoms(draw, season, branchTrace, outputOffset) {
    const normalizedSeason = String(season || "").toLowerCase();
    if (["valentines", "fools", "easter", "halloween"].includes(normalizedSeason)) {
      draw("shimmer_season_sprite");
      branchTrace.push({ offset: outputOffset, branch: "shimmer_season_sprite", season: normalizedSeason });
    }
    draw("shimmer_x");
    draw("shimmer_y");
  }

  function simulateFtHoFSuccessOutcome(draw, input, branchTrace, outputOffset) {
    const choices = ["frenzy", "multiply cookies"];
    if (input.dragonflightActive !== true) {
      choices.push("click frenzy");
    } else {
      branchTrace.push({ offset: outputOffset, branch: "dragonflight_suppressed_click_frenzy" });
    }
    const stormRoll = draw("success_cookie_storm_roll");
    if (stormRoll < 0.1) choices.push("cookie storm", "cookie storm", "blab");
    const buildingsOwned = safeNonNegative(input.buildingsOwned, 0);
    if (buildingsOwned >= 10) {
      const buildingRoll = draw("success_building_special_roll");
      if (buildingRoll < 0.25) choices.push("building special");
    } else {
      branchTrace.push({ offset: outputOffset, branch: "building_special_ineligible", buildingsOwned });
    }
    const stormDropRoll = draw("success_cookie_storm_drop_roll");
    if (stormDropRoll < 0.15) {
      choices.length = 0;
      choices.push("cookie storm drop");
      branchTrace.push({ offset: outputOffset, branch: "cookie_storm_drop_choices_replaced" });
    }
    const sugarLumpRoll = draw("success_free_sugar_lump_roll");
    if (sugarLumpRoll < 0.0001) choices.push("free sugar lump");
    return chooseDeterministic(choices, draw, "success_choice", branchTrace, outputOffset);
  }

  function simulateFtHoFBackfireOutcome(draw, branchTrace, outputOffset) {
    let choices = ["clot", "ruin cookies"];
    const cursedRoll = draw("backfire_cursed_or_blood_roll");
    if (cursedRoll < 0.1) choices.push("cursed finger", "blood frenzy");
    const sugarLumpRoll = draw("backfire_free_sugar_lump_roll");
    if (sugarLumpRoll < 0.003) choices.push("free sugar lump");
    const blabRoll = draw("backfire_blab_roll");
    if (blabRoll < 0.1) {
      choices = ["blab"];
      branchTrace.push({ offset: outputOffset, branch: "backfire_blab_choices_replaced" });
    }
    return chooseDeterministic(choices, draw, "backfire_choice", branchTrace, outputOffset);
  }

  function chooseDeterministic(values, draw, label, branchTrace, outputOffset) {
    const choiceRoll = draw(label || "choice");
    const index = Math.floor(choiceRoll * values.length);
    const choice = values[index];
    if (branchTrace) branchTrace.push({ offset: outputOffset, branch: label || "choice", choice, choiceIndex: index, choices: values.slice() });
    return choice;
  }

  function mapFtHoFInternalOutcome(outcome) {
    const text = String(outcome || "").toLowerCase();
    if (text === "frenzy") return "Frenzy";
    if (text === "multiply cookies") return "Lucky";
    if (text === "click frenzy") return "Click Frenzy";
    if (text === "cookie storm") return "Cookie Storm";
    if (text === "cookie storm drop") return "Cookie Storm Drop";
    if (text === "cookie chain" || text === "chain cookie") return "Cookie Chain";
    if (text === "building special") return "Building Special";
    if (text === "blab") return "Blab";
    if (text === "ruin cookies") return "Ruin";
    if (text === "clot") return "Clot";
    if (text === "blood frenzy") return "Elder Frenzy";
    if (text === "cursed finger") return "Cursed Finger";
    if (text === "free sugar lump") return "Free Sugar Lump";
    return outcome || "Unknown";
  }

  function createCookieClickerSeededRandom(seed) {
    const width = 256;
    const chunks = 6;
    const digits = 52;
    const startDenominator = Math.pow(width, chunks);
    const significance = Math.pow(2, digits);
    const overflow = significance * 2;
    const mask = width - 1;

    function toStringFromCodes(values) {
      return String.fromCharCode.apply(0, values);
    }

    function mixKey(seedValue, key) {
      let smear;
      const stringSeed = `${seedValue}`;
      for (let index = 0; index < stringSeed.length;) {
        key[mask & index] = mask & ((smear ^= 19 * key[mask & index]) + stringSeed.charCodeAt(index++));
      }
      return toStringFromCodes(key);
    }

    function Arc4(key) {
      let keyLength = key.length;
      let index = 0;
      let j = this.i = this.j = 0;
      const s = this.S = [];
      let t;
      if (!keyLength) key = [keyLength++];
      while (index < width) s[index] = index++;
      for (index = 0; index < width; index += 1) {
        t = s[index];
        j = mask & (j + key[index % keyLength] + t);
        s[index] = s[j];
        s[j] = t;
      }
      this.g = function arc4Get(count) {
        let value = 0;
        let i = this.i;
        let jLocal = this.j;
        const state = this.S;
        let temp;
        while (count--) {
          i = mask & (i + 1);
          temp = state[i];
          jLocal = mask & (jLocal + temp);
          state[i] = state[jLocal];
          state[jLocal] = temp;
          value = value * width + state[mask & (state[i] + state[jLocal])];
        }
        this.i = i;
        this.j = jLocal;
        return value;
      };
      this.g(width);
    }

    const key = [];
    mixKey(seed, key);
    const arc4 = new Arc4(key);
    return function seededRandom() {
      let number = arc4.g(chunks);
      let denominator = startDenominator;
      let extra = 0;
      while (number < significance) {
        number = (number + extra) * width;
        denominator *= width;
        extra = arc4.g(1);
      }
      while (number >= overflow) {
        number /= 2;
        denominator /= 2;
        extra >>>= 1;
      }
      return (number + extra) / denominator;
    };
  }

  function normalizePredictedOutcome(outcomeValue, backfireValue, offset) {
    if (outcomeValue == null) return null;
    const source = typeof outcomeValue === "string" ? { outcome: outcomeValue } : isPlainObject(outcomeValue) ? outcomeValue : {};
    const outcome = source.outcome || source.name || source.effect || null;
    if (!outcome) return null;
    const backfire = source.backfire === true || backfireValue === true;
    const valueTier = mapFtHoFValueTier(outcome, backfire, source.isNegative);
    return {
      offset,
      outcome,
      backfire,
      probability: numberOrNull(source.probability) == null ? null : safeNumber(source.probability, null),
      isClickBuff: /click frenzy|dragonflight/i.test(outcome),
      isCpsBuff: /elder frenzy|dragon harvest|building special/i.test(outcome) || /^frenzy$/i.test(outcome),
      isNegative: backfire || source.isNegative === true || /ruin|clot/i.test(outcome),
      valueTier,
      seedUsed: safeString(source.seedUsed, null),
      spellOffset: numberOrNull(source.spellOffset),
      failChance: numberOrNull(source.failChance),
      internalOutcome: safeString(source.internalOutcome, null),
      randomTrace: normalizeArray(source.randomTrace),
      branchTrace: normalizeArray(source.branchTrace)
    };
  }

  function mapFtHoFValueTier(outcome, backfire, isNegative) {
    const text = String(outcome || "");
    if (/click frenzy/i.test(text)) return "S";
    if (/elder frenzy/i.test(text)) return "S";
    if (/dragonflight/i.test(text)) return "S";
    if (/building special/i.test(text)) return "A";
    if (/frenzy/i.test(text)) return "B";
    if (/lucky/i.test(text)) return "C";
    if (/cookie storm/i.test(text)) return "B";
    if (/cookie chain/i.test(text)) return "B";
    if (/blab/i.test(text)) return "junk";
    if (/ruin/i.test(text)) return "bad";
    if (/clot/i.test(text)) return "bad";
    if (/cursed finger/i.test(text)) return "bad";
    if (/free sugar lump/i.test(text)) return "S";
    if (backfire || isNegative === true) return "bad";
    return "unknown";
  }

  function scoreFtHoFOutcomeValue(prediction, baseCps, comboScore) {
    if (!prediction) return 0;
    const tierValue = { S: 1000, A: 700, B: 300, C: 100, unknown: 25, bad: -500 };
    return safeNonNegative(baseCps, 0) * (tierValue[prediction.valueTier] || 0) / 100 + safeNonNegative(comboScore, 0);
  }

  function computeWizardTowerMaxMagic(input) {
    const towerCount = Math.max(safeNonNegative(input && input.wizardTowerCount, 0), 1);
    const towerLevel = Math.max(safeNonNegative(input && input.wizardTowerLevel, 0), 1);
    return Math.floor(4 + Math.pow(towerCount, 0.6) + Math.log((towerCount + (towerLevel - 1) * 10) / 15 + 1) * 15);
  }

  function computeFtHoFCost(input) {
    const maxMagic = safeNonNegative(input && input.maxMagic, null);
    if (maxMagic == null) return null;
    const supremeIntellectAuraMult = safeNonNegative(input && input.supremeIntellectAuraMult, input && input.supremeIntellectActive === true ? 1 : 0);
    return Math.floor((10 + maxMagic * 0.6) * (1 - 0.1 * supremeIntellectAuraMult));
  }

  function planWizardTowerDualCast(normalized, grimoireModel, comboModel, config) {
    const currentWizardTowers = safeNonNegative(grimoireModel.wizardTowerCount, 0);
    const currentMagic = safeNonNegative(grimoireModel.currentMagic, 0);
    const towerLevel = safeNonNegative(grimoireModel.wizardTowerLevel, 0);
    const supremeIntellectAuraMult = safeNonNegative(grimoireModel.supremeIntellectAuraMult, 0);
    const exactMaxMagicBefore = computeWizardTowerMaxMagic({ wizardTowerCount: currentWizardTowers, wizardTowerLevel: towerLevel });
    const maxMagicBefore = safeNonNegative(grimoireModel.maxMagic, exactMaxMagicBefore);
    const firstCastCost = safeNonNegative(
      grimoireModel.spellCosts && grimoireModel.spellCosts.forceTheHandOfFate,
      computeFtHoFCost({ maxMagic: maxMagicBefore, supremeIntellectAuraMult })
    );
    const minKeep = Math.max(0, Math.floor(safeNonNegative(config.wizardTowerMinKeep, 1)));
    const maxSell = Math.max(0, Math.floor(safeNonNegative(config.wizardTowerMaxSellForDualCast, 1000)));
    const basePlan = {
      possible: false,
      currentWizardTowers,
      targetWizardTowersAfterSell: null,
      wizardTowersToSell: null,
      currentMagic,
      maxMagicBefore,
      maxMagicAfter: null,
      firstCastCost,
      secondCastCostAfterSell: null,
      restoreAfter: config.wizardTowerRestoreAfterDualCast === true,
      riskFlags: [],
      reason: null
    };
    if (!grimoireModel.unlocked) return Object.assign(basePlan, { reason: "grimoire_locked" });
    if (firstCastCost == null || currentMagic < firstCastCost) return Object.assign(basePlan, { reason: "insufficient_magic_for_first_cast" });
    if (currentWizardTowers <= minKeep) return Object.assign(basePlan, { reason: "wizardTowerMinKeep" });
    const remainingMagic = currentMagic - firstCastCost;
    const maximumSellAmount = Math.min(maxSell, Math.max(0, currentWizardTowers - minKeep));
    for (let sellAmount = 1; sellAmount <= maximumSellAmount; sellAmount += 1) {
      const targetCount = currentWizardTowers - sellAmount;
      if (sellAmount > maxSell) continue;
      const maxMagicAfter = computeWizardTowerMaxMagic({ wizardTowerCount: targetCount, wizardTowerLevel: towerLevel });
      const secondCost = computeFtHoFCost({ maxMagic: maxMagicAfter, supremeIntellectAuraMult });
      if (maxMagicAfter == null || secondCost == null) continue;
      if (secondCost <= remainingMagic) {
        return Object.assign(basePlan, {
          possible: true,
          targetWizardTowersAfterSell: targetCount,
          wizardTowersToSell: sellAmount,
          maxMagicAfter,
          secondCastCostAfterSell: secondCost,
          magicRemainingAfterFirstCast: remainingMagic,
          reason: "lower max magic for second FtHoF"
        });
      }
    }
    return Object.assign(basePlan, { reason: "no_target_count_allows_second_cast" });
  }

  function buildComboGodzamokPlan(normalized, modelState, comboContext, config) {
    const godzamokState = modelState.pantheonModel.godzamokState || {};
    const counts = modelState.buildingModel.buildingCounts || [];
    const contributions = modelState.buildingModel.buildingCpsContribution || [];
    const sellValues = modelState.buildingModel.buildingSellValues || [];
    const prices = modelState.priceModel.realBuildingCost || [];
    const topContributionIds = contributions
      .map((value, buildingId) => ({ buildingId, value: safeNonNegative(value, 0) }))
      .sort((left, right) => right.value - left.value)
      .slice(0, 3)
      .map((entry) => entry.buildingId);
    const whitelist = normalizeArray(getPath(normalized.states, ["automationState", "godzamokSellWhitelist"]))
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value));
    let remainingSellCap = Math.max(0, Math.floor(safeNonNegative(config.godzamokMaxTotalBuildingsSold, 600)));
    const sellPlan = [];
    for (let buildingId = 0; buildingId < Math.min(DEFAULT_BUILDING_SLOT_COUNT, counts.length || DEFAULT_BUILDING_SLOT_COUNT); buildingId += 1) {
      const countBefore = safeNonNegative(counts[buildingId], null);
      const cpsContribution = safeNonNegative(contributions[buildingId], null);
      const estimatedSellValue = safeNonNegative(sellValues[buildingId], null);
      const protectedReason = getGodzamokProtectionReason(buildingId, countBefore, cpsContribution, estimatedSellValue, topContributionIds, whitelist, config);
      const maxRequested = Math.max(0, Math.floor(safeNonNegative(config.godzamokDefaultSellAmount, 100)));
      const amount = protectedReason ? 0 : Math.min(maxRequested, Math.max(0, Math.floor(countBefore || 0) - 1), remainingSellCap);
      if (!protectedReason) remainingSellCap = Math.max(0, remainingSellCap - amount);
      sellPlan.push({
        buildingId,
        buildingName: BUILDING_NAMES[buildingId],
        amount,
        countBefore,
        countAfterSell: countBefore == null ? null : Math.max(0, countBefore - amount),
        cpsContribution,
        estimatedSellValue: estimatedSellValue == null ? null : estimatedSellValue * amount,
        estimatedBuyBackCost: estimateComboBuyBackCost(prices[buildingId], amount),
        protected: Boolean(protectedReason),
        protectionReason: protectedReason
      });
    }
    const executableEntries = sellPlan.filter((entry) => entry.protected !== true && safeNonNegative(entry.amount, 0) > 0);
    const totalBuildingsToSell = sum(executableEntries.map((entry) => entry.amount));
    const totalCpsContributionSold = sum(executableEntries.map((entry) => {
      const count = Math.max(1, safeNonNegative(entry.countBefore, 1));
      return safeNonNegative(entry.cpsContribution, 0) * safeNonNegative(entry.amount, 0) / count;
    }));
    const clickBurstActive = comboContext.highFrequencyClickPlan && comboContext.highFrequencyClickPlan.shouldClick === true;
    const scoreReady = safeNonNegative(comboContext.comboScore, 0) >= safeNonNegative(config.comboMinimumScoreToExecute, 500);
    let reason = "ready";
    if (godzamokState.isSlotted !== true) reason = "godzamok_not_slotted";
    else if (!clickBurstActive) reason = "no_click_burst_window";
    else if (!scoreReady) reason = "combo_score_below_execute_threshold";
    else if (!executableEntries.length) reason = "no_safe_buildings_to_sell";
    else if (totalBuildingsToSell > safeNonNegative(config.godzamokMaxTotalBuildingsSold, 600)) reason = "godzamokMaxTotalBuildingsSold";
    else if (totalCpsContributionSold > safeNonNegative(config.godzamokMaxTotalCpsContributionSold, 0.20)) reason = "godzamokMaxTotalCpsContributionSold";
    return {
      possible: reason === "ready",
      isSlotted: godzamokState.isSlotted === true,
      slot: godzamokState.slot || null,
      sellPlan,
      totalBuildingsToSell,
      totalCpsContributionSold,
      expectedClickGain: estimateGodzamokClickGain(godzamokState, totalBuildingsToSell, normalized, comboContext),
      rebuildAfter: config.godzamokRebuildAfterBurst === true,
      riskFlags: executableEntries.length ? [RISK_FLAGS.godzamokSellRisk] : [],
      reason
    };
  }

  function getGodzamokProtectionReason(buildingId, countBefore, cpsContribution, estimatedSellValue, topContributionIds, whitelist, config) {
    if (GODZAMOK_NEVER_SELL_BUILDING_IDS.includes(buildingId)) return "never_sell_key_building";
    if (buildingId === 7) return "wizard_tower_reserved_for_dual_cast";
    if (buildingId === 6) return "temple_protected";
    if (topContributionIds.includes(buildingId)) return "top_3_cps_contribution";
    if (countBefore == null || estimatedSellValue == null) return "missing_count_or_sell_value";
    if (countBefore <= 1) return "would_bring_count_below_1";
    if (safeNonNegative(cpsContribution, 0) > safeNonNegative(config.godzamokMaxCpsContributionPerSoldBuilding, 0.05)) return "cps_contribution_too_high";
    if (!GODZAMOK_DEFAULT_SELL_BUILDING_IDS.includes(buildingId) && !whitelist.includes(buildingId)) return "not_in_godzamok_default_sell_list";
    return null;
  }

  function estimateComboBuyBackCost(currentPrice, amount) {
    const safeAmount = Math.max(0, Math.floor(safeNonNegative(amount, 0)));
    if (!safeAmount) return 0;
    return extractCost(calculateBuildingBulkCost(safeNonNegative(currentPrice, 0), safeAmount, BUILDING_PRICE_GROWTH));
  }

  function estimateGodzamokClickGain(godzamokState, totalBuildingsToSell, normalized, comboContext) {
    const slotRate = godzamokState.slot === "diamond" ? 0.01 : godzamokState.slot === "ruby" ? 0.005 : godzamokState.slot === "jade" ? 0.0025 : 0;
    const duration = safeNonNegative(getPath(comboContext, ["highFrequencyClickPlan", "durationSeconds"]), 0);
    const cps = safeNonNegative(getPath(comboContext, ["highFrequencyClickPlan", "clicksPerSecond"]), 0);
    const clickValue = safeNonNegative(normalized.math.cookiesPerClick, 0);
    return totalBuildingsToSell * slotRate * clickValue * cps * duration;
  }

  function buildSugarLumpModel(normalized, economyModel, buildingModel, gardenModel, grimoireModel, pantheonModel, stockMarketModel, config, diagnostics) {
    const state = normalized.states.sugarLumpState;
    const sugarLumps = safeNonNegative(state.sugarLumps, 0);
    const plans = normalizeArray(state.lumpSpendingPlan).map((plan, index) => normalizeLumpPlan(plan, index, economyModel));
    if (sugarLumps > 0) {
      plans.push(...buildGeneratedLumpPlans(sugarLumps, buildingModel, gardenModel, grimoireModel, pantheonModel, stockMarketModel, economyModel));
    }
    return {
      sugarLumps,
      totalSugarLumps: safeNonNegative(state.totalSugarLumps, sugarLumps),
      currentLumpType: state.currentLumpType || null,
      lumpAge: safeNonNegative(state.lumpAge, null),
      timeToMature: safeNonNegative(state.timeToMature, null),
      timeToRipe: safeNonNegative(state.timeToRipe, null),
      timeToFall: safeNonNegative(state.timeToFall, null),
      canHarvest: state.canHarvest === true,
      harvestChance: clamp01(safeNumber(state.harvestChance, state.canHarvest ? 0.5 : 0)),
      lumpSpendingPlan: plans,
      confidence: "parsed",
      riskFlags: plans.length ? [RISK_FLAGS.sugarLumpSpendRisk] : []
    };
  }

  function buildSeasonModel(normalized, economyModel, shimmerModel, upgradeModel, achievementMilkModel, config, diagnostics) {
    const state = normalized.states.seasonState;
    const seasonalDrops = normalizeArray(state.seasonalDrops);
    const missingDrops = normalizeArray(getPath(normalized.states, ["upgradeState", "seasonalDrops", "missingDrops"]));
    const santaState = normalizeSantaState(state.santaState);
    const reindeerState = normalizeReindeerState(state.reindeerState, economyModel);
    const routeValue = missingDrops.length * achievementMilkModel.marginalCpsGainFromOneAchievement * config.terminalCpsValueSeconds +
      reindeerState.expectedReward +
      (santaState.missingSantaUpgrades.length * economyModel.baseCps * 120);
    return {
      currentSeason: state.currentSeason || "none",
      seasonRemainingTime: safeNonNegative(state.seasonRemainingTime, null),
      seasonSwitchCost: safeNonNegative(state.seasonSwitchCost, null),
      canSwitchSeason: state.canSwitchSeason === true,
      seasonalUpgrades: normalizeArray(state.seasonalUpgrades),
      seasonalDrops,
      santaState,
      reindeerState,
      seasonalRouteValue: {
        missingSeasonalUpgrades: missingDrops,
        missingSeasonalDrops: missingDrops,
        achievementAndMilkValue: missingDrops.length * achievementMilkModel.marginalCpsGainFromOneAchievement,
        santaUpgradeRoute: santaState.missingSantaUpgrades,
        reindeerExpectedValue: reindeerState.expectedReward,
        switchCost: safeNonNegative(state.seasonSwitchCost, 0),
        remainingSeasonTime: safeNonNegative(state.seasonRemainingTime, null),
        dropRateModifiers: normalizeArray(getPath(normalized.states, ["upgradeState", "seasonalDrops", "dropRateModifiers"])),
        total: Math.max(0, routeValue - safeNonNegative(state.seasonSwitchCost, 0))
      },
      confidence: "parsed",
      riskFlags: state.canSwitchSeason === true ? ["season_switch_requires_policy"] : []
    };
  }

  function buildAscensionModel(normalized, economyModel, upgradeModel, achievementMilkModel, config, diagnostics) {
    const state = normalized.states.ascensionState;
    const prestigeGainIfAscendNow = safeNonNegative(state.prestigeGainIfAscendNow, 0);
    const currentRunDuration = safeNonNegative(state.currentRunDuration, 0);
    const ascensionPressure = estimateAscensionPressure(state, economyModel);
    const paybackCompressionFactor = clamp(1 - ascensionPressure * 0.85, 0.1, 1);
    const effectivePlanningHorizon = config.planningHorizonSeconds * paybackCompressionFactor;
    const ascendNowValue = prestigeGainIfAscendNow * Math.max(1, economyModel.cookiesBakedAllTime || 1) * 0.01;
    const continueRunValue = economyModel.totalEffectiveLongIncome * effectivePlanningHorizon;
    return {
      ascensionCount: safeNonNegative(state.ascensionCount, 0),
      prestigeLevel: safeNonNegative(state.prestigeLevel, 0),
      prestigeGainIfAscendNow,
      heavenlyChips: safeNonNegative(state.heavenlyChips, 0),
      heavenlyChipsSpent: safeNonNegative(state.heavenlyChipsSpent, 0),
      heavenlyChipsAvailable: safeNonNegative(state.heavenlyChipsAvailable, 0),
      heavenlyUpgradesOwned: normalizeArray(state.heavenlyUpgradesOwned),
      heavenlyUpgradesAffordable: normalizeArray(state.heavenlyUpgradesAffordable),
      permanentUpgradeSlots: normalizeArray(state.permanentUpgradeSlots),
      challengeMode: state.challengeMode || "normal",
      currentRunStartTime: safeNonNegative(state.currentRunStartTime, null),
      currentRunDuration,
      effectivePlanningHorizon,
      ascensionPressure,
      paybackCompressionFactor,
      ascendNowValue,
      continueRunValue,
      heavenlyUpgradeRouteValue: normalizeArray(state.heavenlyUpgradesAffordable).length * prestigeGainIfAscendNow,
      permanentSlotValue: normalizeArray(state.permanentUpgradeSlots).length * economyModel.baseCps * 3600,
      preAscensionPurchasePolicy: ascensionPressure > 0.75
        ? "only_fast_payback_combo_run_achievement_or_permanent_slot_targets"
        : "normal_horizon_with_ascension_compression",
      confidence: "parsed",
      riskFlags: ascensionPressure > 0.75 ? [RISK_FLAGS.ascensionHorizonRisk] : []
    };
  }

  function createCompactSimulatedState(normalized, modelState) {
    const buildingState = normalized.states.buildingState;
    const upgradeState = normalized.states.upgradeState;
    const achievementState = normalized.states.achievementMilkState;
    return {
      cookies: modelState.economyModel.cookies,
      bank: modelState.economyModel.bank,
      baseCps: modelState.economyModel.baseCps,
      liveCps: modelState.economyModel.liveCps,
      rawCps: modelState.economyModel.rawCps,
      cookiesPerClick: safeNonNegative(modelState.economyModel.cookiesPerClick, 0),
      effectiveClickCps: modelState.economyModel.effectiveClickCps,
      buildingCounts: buildingState.buildingCounts.map((value) => safeNonNegative(value, 0)),
      buildingLevels: buildingState.buildingLevels.map((value) => safeNonNegative(value, 0)),
      buildingPrices: modelState.priceModel.realBuildingCost.slice(),
      buildingSellValues: modelState.buildingModel.buildingSellValues.slice(),
      ownedUpgradeKeys: new Set(modelState.upgradeModel.ownedUpgrades.map(upgradeKey)),
      visibleUpgradeKeys: new Set(modelState.upgradeModel.storeUpgrades.concat(modelState.upgradeModel.affordableStoreUpgrades, modelState.upgradeModel.visibleButUnaffordableUpgrades).map(upgradeKey)),
      lockedKnownUpgradeKeys: new Set(modelState.upgradeModel.lockedKnownUpgrades.map(upgradeKey)),
      upgradeCatalog: modelState.upgradeModel.ownedUpgrades.concat(modelState.upgradeModel.upgradeCandidates).map((upgrade) => clonePlain(upgrade)),
      lockedKnownUpgrades: modelState.upgradeModel.lockedKnownUpgrades.map((upgrade) => clonePlain(upgrade)),
      normalAchievementCount: safeNonNegative(achievementState.normalAchievementCount, modelState.achievementMilkModel.normalAchievementCount),
      shadowAchievementCount: safeNonNegative(achievementState.shadowAchievementCount, modelState.achievementMilkModel.shadowAchievementCount),
      milk: modelState.achievementMilkModel.milk,
      kittenMultiplier: modelState.achievementMilkModel.kittenMultiplier,
      ownedKittenUpgrades: normalizeArray(achievementState.ownedKittenUpgrades),
      availableKittenUpgrades: normalizeArray(achievementState.availableKittenUpgrades),
      buffs: modelState.buffModel.buffs.map((buff) => clonePlain(buff)),
      shimmer: clonePlain(modelState.shimmerModel.goldenCookieSystem),
      bankReserve: clonePlain({
        hardReserve: modelState.bankReserveModel.hardReserve,
        softReserve: modelState.bankReserveModel.softReserve,
        targetCookies: modelState.bankReserveModel.targetCookies,
        reason: modelState.bankReserveModel.reason
      }),
      wrinklers: modelState.grandmapocalypseModel.wrinklers.map((wrinkler) => clonePlain(wrinkler)),
      pantheon: clonePlain(modelState.pantheonModel),
      grimoire: clonePlain(modelState.grimoireModel),
      garden: clonePlain(modelState.gardenModel),
      stockLoan: clonePlain(modelState.stockMarketModel.loans),
      dragonAura: clonePlain(modelState.dragonModel.dragonAuras),
      comboOrchestration: clonePlain(modelState.comboOrchestrationModel),
      sugarLump: clonePlain(modelState.sugarLumpModel),
      season: clonePlain(modelState.seasonModel),
      ascension: clonePlain(modelState.ascensionModel),
      priceModifier: clonePlain(normalized.states.priceModifierState),
      automation: clonePlain(normalized.states.automationState),
      thresholdHistory: []
    };
  }

  function cloneSimulatedState(simulatedState) {
    const clone = clonePlain(Object.assign({}, simulatedState, {
      ownedUpgradeKeys: Array.from(simulatedState.ownedUpgradeKeys || []),
      visibleUpgradeKeys: Array.from(simulatedState.visibleUpgradeKeys || []),
      lockedKnownUpgradeKeys: Array.from(simulatedState.lockedKnownUpgradeKeys || [])
    }));
    clone.ownedUpgradeKeys = new Set(clone.ownedUpgradeKeys);
    clone.visibleUpgradeKeys = new Set(clone.visibleUpgradeKeys);
    clone.lockedKnownUpgradeKeys = new Set(clone.lockedKnownUpgradeKeys);
    clone.upgradeCatalog = normalizeArray(clone.upgradeCatalog);
    clone.lockedKnownUpgrades = normalizeArray(clone.lockedKnownUpgrades);
    return clone;
  }

  function applySimulatedAction(simulatedState, action, context) {
    const before = cloneSimulatedState(simulatedState);
    const next = cloneSimulatedState(simulatedState);
    const actionType = action.action || action.type;
    const cost = safeNonNegative(action.cost, 0);
    const elapsedTime = safeNonNegative(action.waitTime || action.timeToComplete, 0);
    const riskFlags = [];
    let gainSource = "state_diff";
    let explanation = `Simulated ${actionType}.`;

    if (actionType === "buy_building") {
      const buildingId = safeNonNegative(action.buildingId != null ? action.buildingId : getPath(action, ["target", "buildingId"]), 0);
      const buyAmount = Math.max(0, Math.floor(safeNumber(action.buyAmount != null ? action.buyAmount : getPath(action, ["target", "buyAmount"]), 0)));
      next.cookies = Math.max(0, next.cookies - cost);
      next.bank = Math.max(0, next.bank - cost);
      next.buildingCounts[buildingId] = safeNonNegative(next.buildingCounts[buildingId], 0) + buyAmount;
      next.buildingPrices[buildingId] = safeNonNegative(next.buildingPrices[buildingId], 0) * Math.pow(BUILDING_PRICE_GROWTH, buyAmount);
      const crossed = STANDARD_BUILDING_THRESHOLDS.filter((threshold) => before.buildingCounts[buildingId] < threshold && next.buildingCounts[buildingId] >= threshold);
      if (crossed.length) {
        next.normalAchievementCount += crossed.length;
        next.milk += crossed.length * 0.04;
        next.kittenMultiplier += crossed.length * 0.004 * Math.max(1, next.ownedKittenUpgrades.length);
        const unlockedUpgrades = findThresholdUnlockedUpgrades(before, next, buildingId, context);
        unlockedUpgrades.forEach((upgrade) => {
          const key = upgradeKey(upgrade);
          next.visibleUpgradeKeys.add(key);
          next.lockedKnownUpgradeKeys.delete(key);
        });
        next.thresholdHistory.push({ buildingId, thresholds: crossed, upgradeUnlocks: unlockedUpgrades.map(upgradeKey) });
      }
      explanation = `Bought ${buyAmount} ${BUILDING_NAMES[buildingId]} in offline simulation.`;
    } else if (actionType === "buy_upgrade") {
      const key = upgradeKey({ id: getPath(action, ["target", "id"]), name: getPath(action, ["target", "name"]) || action.upgradeName });
      next.cookies = Math.max(0, next.cookies - cost);
      next.bank = Math.max(0, next.bank - cost);
      next.ownedUpgradeKeys.add(key);
      next.visibleUpgradeKeys.delete(key);
      if (action.effectModel) applyUpgradeEffectToSimulatedState(next, action.effectModel);
      explanation = `Bought upgrade ${key} in offline simulation.`;
    } else if (actionType === "wait" || actionType === "reserve" || String(actionType).startsWith("wait_for")) {
      const waitTime = elapsedTime;
      const income = integrateIncomeForSeconds(context.economyModel.incomeProjectionSegments, waitTime, context.economyModel.totalEffectiveLongIncome);
      next.cookies += income;
      next.bank += income;
      next.buffs = next.buffs.map((buff) => Object.assign({}, buff, { remainingTime: Math.max(0, safeNonNegative(buff.remainingTime, 0) - waitTime) }));
      if (next.grimoire) next.grimoire.currentMagic = Math.min(safeNonNegative(next.grimoire.maxMagic, Infinity), safeNonNegative(next.grimoire.currentMagic, 0) + safeNonNegative(next.grimoire.magicRegen, 0) * waitTime);
      next.wrinklers = next.wrinklers.map((wrinkler) => Object.assign({}, wrinkler, { suckedCookies: safeNonNegative(wrinkler.suckedCookies, 0) + context.economyModel.baseCps * waitTime * 0.05 }));
      if (next.sugarLump) {
        ["timeToMature", "timeToRipe", "timeToFall"].forEach((key) => {
          if (next.sugarLump[key] != null) next.sugarLump[key] = Math.max(0, next.sugarLump[key] - waitTime);
        });
      }
      if (next.season && next.season.seasonRemainingTime != null) next.season.seasonRemainingTime = Math.max(0, next.season.seasonRemainingTime - waitTime);
      explanation = `Waited ${formatNumber(waitTime)}s and integrated projected income.`;
    } else if (actionType === "sell_buildings_for_godzamok") {
      const buildingId = safeNonNegative(action.target && action.target.buildingId, 0);
      const sellCount = safeNonNegative(action.target && action.target.sellCount, 0);
      next.buildingCounts[buildingId] = Math.max(0, next.buildingCounts[buildingId] - sellCount);
      next.bank += safeNonNegative(action.target && action.target.cookiesGained, 0);
      next.cookies = next.bank;
      next.baseCps = Math.max(0, next.baseCps - safeNonNegative(action.target && action.target.cpsLost, 0));
      next.pantheon.godzamokState.active = true;
      next.pantheon.godzamokState.remainingTime = 10;
      next.pantheon.godzamokState.buyBackCost = safeNonNegative(action.target && action.target.buyBackCost, 0);
      riskFlags.push(RISK_FLAGS.godzamokSellRisk);
      explanation = "Simulated Godzamok building sale and 10s buff setup.";
    } else if (actionType === "cast_spell") {
      const spellCost = cost || safeNonNegative(action.target && action.target.cost, 0);
      next.grimoire.currentMagic = Math.max(0, safeNonNegative(next.grimoire.currentMagic, 0) - spellCost);
      if (action.riskFlags && action.riskFlags.includes(RISK_FLAGS.spellBackfireRisk)) riskFlags.push(RISK_FLAGS.spellBackfireRisk);
      gainSource = "registry";
      explanation = "Simulated spell cast by consuming magic and applying predicted outcome risk.";
    } else if (actionType === "harvest_garden_target" || actionType === "harvest_garden") {
      next.bank += safeNonNegative(action.target && action.target.expectedReward, safeNonNegative(action.comboEVGain, 0));
      next.cookies = next.bank;
      riskFlags.push(RISK_FLAGS.gardenTimingRisk);
      explanation = "Simulated Garden harvest reward and timing risk.";
    } else if (actionType === "switch_dragon_aura") {
      next.bank = Math.max(0, next.bank - cost);
      next.cookies = next.bank;
      riskFlags.push(RISK_FLAGS.auraSwitchCostRisk);
      explanation = "Simulated dragon aura switch cost and aura effect refresh.";
    } else if (actionType === "take_stock_market_loan") {
      next.buffs.push({ name: "Loan buff", type: "cps", multiplier: 1.2, remainingTime: 120, affects: ["cps"], confidence: "heuristic" });
      riskFlags.push(RISK_FLAGS.loanDebuffRisk);
      gainSource = "heuristic";
      explanation = "Simulated Stock Market loan buff with future debuff risk.";
    } else if (actionType === "pop_wrinkler") {
      const wrinkler = next.wrinklers[0];
      if (wrinkler) {
        next.bank += safeNonNegative(wrinkler.rewardIfPopped, 0);
        next.cookies = next.bank;
        next.wrinklers.shift();
      }
      gainSource = "state_diff";
      explanation = "Simulated wrinkler pop reward and active wrinkler removal.";
    } else {
      gainSource = "heuristic";
      explanation = `No specialized transition for ${actionType}; carried simulated state forward.`;
    }

    const beforeModel = deriveModelsForSimulatedState(before, context);
    const afterModel = deriveModelsForSimulatedState(next, context);
    const diff = diffModelStates(beforeModel, afterModel, action);
    const transitionResult = {
      action: actionType,
      beforeSummary: summarizeSimulatedState(before),
      afterSummary: summarizeSimulatedState(next),
      cost,
      elapsedTime,
      directCpsGain: diff.directCpsGain,
      effectiveCpsGain: diff.effectiveCpsGain,
      clickGain: diff.clickGain,
      achievementGain: diff.achievementGain,
      milkGain: diff.milkGain,
      kittenGain: diff.kittenGain,
      upgradeUnlocks: diff.upgradeUnlocks,
      chainUnlocks: diff.chainUnlocks,
      thresholdCrossed: diff.thresholdCrossed,
      bankAfterAction: next.bank,
      reserveImpact: {
        bankAfterAction: next.bank,
        hardReserve: context.bankReserveModel.hardReserve,
        softReserve: context.bankReserveModel.softReserve,
        reserveShortfall: Math.max(0, context.bankReserveModel.softReserve - next.bank),
        reserveSatisfied: next.bank >= context.bankReserveModel.softReserve
      },
      comboReadinessChange: diff.comboReadinessChange,
      godzamokFuelChange: diff.godzamokFuelChange,
      buildingSpecialEVChange: diff.buildingSpecialEVChange,
      shimmerEVChange: diff.shimmerEVChange,
      wrinklerEVChange: diff.wrinklerEVChange,
      ascensionRouteChange: diff.ascensionRouteChange,
      riskFlags: unique(riskFlags.concat(diff.riskFlags)),
      confidence: diff.confidence,
      gainSource,
      explanation
    };
    return { simulatedState: next, transitionResult, beforeModel, afterModel };
  }

  function deriveModelsForSimulatedState(simulatedState, context) {
    const derivationSources = {
      rawBuildingCps: "formula",
      registryUpgradeMultiplierEffects: "registry",
      buildingEffectiveCps: "formula+registry+heuristic",
      milk: "formula",
      kittenMultiplier: "formula+registry",
      baseCps: "formula+registry",
      liveCps: "formula",
      cookiesPerClick: "formula+registry",
      shimmerEV: "heuristic",
      comboReadiness: "heuristic",
      wrinklerValue: "state_diff",
      ascensionPressure: "heuristic"
    };
    const riskFlags = [];
    const buildingCounts = normalizeArray(simulatedState.buildingCounts).slice(0, DEFAULT_BUILDING_SLOT_COUNT).map((value) => safeNonNegative(value, 0));
    const buildingLevels = normalizeArray(simulatedState.buildingLevels).slice(0, DEFAULT_BUILDING_SLOT_COUNT).map((value) => safeNonNegative(value, 0));
    while (buildingCounts.length < DEFAULT_BUILDING_SLOT_COUNT) buildingCounts.push(0);
    while (buildingLevels.length < DEFAULT_BUILDING_SLOT_COUNT) buildingLevels.push(0);
    const rawBuildingCps = buildingCounts.map((count, id) => count * BASE_BUILDING_CPS[id] * (1 + buildingLevels[id] * 0.01));
    const ownedUpgradeKeys = new Set(simulatedState.ownedUpgradeKeys || []);
    const visibleUpgradeKeys = new Set(simulatedState.visibleUpgradeKeys || []);
    const upgradeEffects = Array.from(ownedUpgradeKeys)
      .map((key) => findSimulatedUpgradeByKey(simulatedState, key, context))
      .filter(Boolean)
      .map((upgrade) => upgrade.effectModel || resolveUpgradeEffect(upgrade, null, { economyModel: context.economyModel, buildingModel: context.buildingModel, achievementMilkModel: context.achievementMilkModel, config: DEFAULT_CONFIG }));
    const enabledToggleKeys = new Set(normalizeArray(simulatedState.enabledToggleUpgradeKeys));
    const buildingMultipliers = Array(DEFAULT_BUILDING_SLOT_COUNT).fill(1);
    const synergyBonuses = Array(DEFAULT_BUILDING_SLOT_COUNT).fill(0);
    let globalMultiplier = 1;
    let clickMultiplier = 1;
    let shimmerEV = 0;
    let comboEVFromUpgrades = 0;
    let kittenFactorTotal = 0;
    let heavenlyMultiplier = 1;

    upgradeEffects.forEach((effectModel) => {
      if (!effectModel) return;
      if (effectModel.effectType === "toggle_upgrade" && !enabledToggleKeys.has(effectModel.upgradeKey || effectModel.name)) return;
      if (effectModel.effectType === "global_cps_multiplier") {
        globalMultiplier *= Math.max(1, safeNonNegative(effectModel.multiplier, 1));
      } else if (effectModel.effectType === "building_tier_multiplier") {
        const affected = normalizeArray(effectModel.affectedBuildings);
        if (!affected.length) riskFlags.push(RISK_FLAGS.missingGain);
        affected.forEach((id) => {
          if (id < buildingMultipliers.length) buildingMultipliers[id] *= Math.max(1, safeNonNegative(effectModel.multiplier, 2));
        });
      } else if (effectModel.effectType === "synergy_upgrade") {
        const baseBuilding = numberOrNull(effectModel.baseBuilding);
        const boostedBuilding = numberOrNull(effectModel.boostedBuilding);
        if (baseBuilding != null && boostedBuilding != null) {
          synergyBonuses[baseBuilding] += rawBuildingCps[baseBuilding] * (0.001 * buildingCounts[boostedBuilding]);
          synergyBonuses[boostedBuilding] += rawBuildingCps[boostedBuilding] * (0.05 * buildingCounts[baseBuilding]);
        } else if (normalizeArray(effectModel.affectedBuildings).length === 1) {
          const id = effectModel.affectedBuildings[0];
          synergyBonuses[id] += rawBuildingCps[id] * 0.05;
        } else {
          riskFlags.push(RISK_FLAGS.missingGain);
        }
      } else if (effectModel.effectType === "kitten_milk_multiplier") {
        kittenFactorTotal += safeNonNegative(effectModel.kittenFactor, 0.1);
      } else if (effectModel.effectType === "click_upgrade") {
        clickMultiplier *= Math.max(1, safeNonNegative(effectModel.multiplier, 1.1));
      } else if (effectModel.effectType === "golden_cookie_upgrade") {
        const golden = calculateGoldenCookieUpgradeBreakdown(String(effectModel.name || ""), safeNonNegative(simulatedState.baseCps, safeNonNegative(context.economyModel && context.economyModel.baseCps, 0)), safeNonNegative(getPath(simulatedState, ["shimmer", "modeledCaptureRate"]), 0.5));
        shimmerEV += golden.shimmerEVGain + golden.luckyValueGain + golden.frenzyLuckyValueGain;
        comboEVFromUpgrades += golden.comboEVGain + golden.comboOverlapGain;
      } else if (effectModel.effectType === "heavenly_upgrade") {
        heavenlyMultiplier *= 1.005;
      }
    });

    const gardenEffects = getPath(simulatedState, ["garden", "gardenEffects"]) || {};
    const gardenFrozen = getPath(simulatedState, ["garden", "isFrozen"]) === true;
    const gardenBuildingModifier = gardenFrozen ? 1 : multiplierOrOne(gardenEffects.buildingModifier);
    const gardenCpsMultiplier = gardenFrozen ? 1 : multiplierOrOne(gardenEffects.cpsMultiplier);
    const gardenMilkModifier = gardenFrozen ? 1 : multiplierOrOne(gardenEffects.milkModifier);
    const gardenClickModifier = gardenFrozen ? 1 : multiplierOrOne(gardenEffects.clickModifier);
    const pantheonEffects = getPath(simulatedState, ["pantheon", "spiritEffects"]) || {};
    const pantheonBuildingModifier = multiplierOrOne(pantheonEffects.buildingMultiplier);
    const pantheonCpsMultiplier = multiplierOrOne(pantheonEffects.cpsMultiplier);
    const pantheonMilkModifier = multiplierOrOne(pantheonEffects.milkMultiplier);
    const pantheonClickModifier = multiplierOrOne(pantheonEffects.clickModifier);
    const dragonEffects = normalizeArray(getPath(simulatedState, ["dragonAura", "auraEffects"])).concat(normalizeArray(getPath(simulatedState, ["dragon", "auraEffects"])));
    const dragonCpsMultiplier = 1 + sum(dragonEffects.map((effect) => safeNonNegative(effect.cpsEffect, 0))) / Math.max(1, safeNonNegative(simulatedState.baseCps, safeNonNegative(context.economyModel && context.economyModel.baseCps, 0)));
    const dragonBuildingModifier = dragonCpsMultiplier;
    const dragonClickModifier = 1 + sum(dragonEffects.map((effect) => safeNonNegative(effect.clickEffect, 0))) / Math.max(1, safeNonNegative(simulatedState.cookiesPerClick, 1));

    const buildingEffectiveCps = rawBuildingCps.map((value, id) =>
      (value * buildingMultipliers[id] + synergyBonuses[id]) * gardenBuildingModifier * dragonBuildingModifier * pantheonBuildingModifier
    );
    const normalAchievementCount = safeNonNegative(simulatedState.normalAchievementCount, 0);
    const milk = (numberOrNull(simulatedState.milk) == null ? normalAchievementCount * 0.04 : safeNonNegative(simulatedState.milk, 0)) * gardenMilkModifier * pantheonMilkModifier;
    const baseKittenMultiplier = numberOrNull(simulatedState.kittenMultiplier) == null ? 1 : Math.max(1, safeNonNegative(simulatedState.kittenMultiplier, 1));
    const kittenMultiplier = kittenFactorTotal > 0
      ? baseKittenMultiplier * (1 + milk * kittenFactorTotal)
      : baseKittenMultiplier;
    const buildingTotal = sum(buildingEffectiveCps);
    const longTermBaseCps = buildingTotal * globalMultiplier * kittenMultiplier * gardenCpsMultiplier * dragonCpsMultiplier * pantheonCpsMultiplier * heavenlyMultiplier;
    const activeBuffs = normalizeArray(simulatedState.buffs).filter((buff) => safeNonNegative(buff.remainingTime, 0) > 0);
    const cpsBuffMultiplier = activeBuffs
      .filter((buff) => normalizeArray(buff.affects).includes("cps") || /frenzy|clot|elder frenzy|dragon harvest/i.test(buff.name || ""))
      .reduce((product, buff) => product * multiplierOrOne(buff.multiplier), 1);
    const loanBuffMultiplier = normalizeArray(getPath(simulatedState, ["stockLoan", "activeLoans"]))
      .concat(normalizeArray(getPath(simulatedState, ["stockLoan", "loanBuffs"])), normalizeArray(getPath(simulatedState, ["stockLoan", "loanDebuffs"])))
      .reduce((product, loan) => product * multiplierOrOne(loan.multiplier), 1);
    const shortTermLiveCps = longTermBaseCps * cpsBuffMultiplier * loanBuffMultiplier;
    const baseCookiesPerClick = safeNonNegative(simulatedState.cookiesPerClick, 0) * clickMultiplier * dragonClickModifier * gardenClickModifier * pantheonClickModifier;
    const clickBuffMultiplier = activeBuffs
      .filter((buff) => normalizeArray(buff.affects).includes("click") || /click frenzy|dragonflight/i.test(buff.name || ""))
      .reduce((product, buff) => product * multiplierOrOne(buff.multiplier), 1);
    const clicksPerSecond = safeNonNegative(getPath(simulatedState, ["automation", "clicksPerSecond"]), safeNonNegative(getPath(context, ["economyModel", "clicksPerSecond"]), 0));
    const longTermClickCps = baseCookiesPerClick * clicksPerSecond;
    const shortTermClickCps = longTermClickCps * clickBuffMultiplier;
    const captureRate = clamp01(safeNumber(getPath(simulatedState, ["shimmer", "modeledCaptureRate"]), safeNumber(getPath(simulatedState, ["shimmer", "observedCaptureRate"]), 0.5)));
    shimmerEV += longTermBaseCps * 600 * captureRate + comboEVFromUpgrades;
    const wrinklerValue = deriveSimulatedWrinklerValue(simulatedState, longTermBaseCps);
    const comboReadiness = deriveSimulatedComboReadiness(simulatedState, activeBuffs, longTermBaseCps);
    const reserveStatus = {
      hardReserve: safeNonNegative(getPath(simulatedState, ["bankReserve", "hardReserve"]), safeNonNegative(getPath(context, ["bankReserveModel", "hardReserve"]), 0)),
      softReserve: safeNonNegative(getPath(simulatedState, ["bankReserve", "softReserve"]), safeNonNegative(getPath(context, ["bankReserveModel", "softReserve"]), 0)),
      targetCookies: safeNonNegative(getPath(simulatedState, ["bankReserve", "targetCookies"]), safeNonNegative(getPath(context, ["bankReserveModel", "targetCookies"]), 0))
    };
    reserveStatus.reserveSatisfied = safeNonNegative(simulatedState.bank, 0) >= reserveStatus.softReserve;
    reserveStatus.reserveShortfall = Math.max(0, reserveStatus.softReserve - safeNonNegative(simulatedState.bank, 0));
    const effectiveTotal = sum(buildingEffectiveCps);
    return {
      cookies: simulatedState.cookies,
      bank: simulatedState.bank,
      baseCps: longTermBaseCps,
      liveCps: shortTermLiveCps,
      rawCps: sum(rawBuildingCps),
      longTermBaseCps,
      shortTermLiveCps,
      cookiesPerClick: baseCookiesPerClick,
      effectiveClickCps: shortTermClickCps,
      longTermClickCps,
      shortTermClickCps,
      rawBuildingCps,
      buildingCounts: buildingCounts.slice(),
      buildingPrices: simulatedState.buildingPrices.slice(),
      buildingEffectiveCps,
      buildingCpsContribution: buildingEffectiveCps.map((value) => effectiveTotal > 0 ? value / effectiveTotal : 0),
      ownedUpgradeKeys,
      visibleUpgradeKeys,
      normalAchievementCount,
      shadowAchievementCount: simulatedState.shadowAchievementCount,
      milk,
      kittenMultiplier,
      thresholdHistory: normalizeArray(simulatedState.thresholdHistory),
      shimmerEV,
      comboReadiness,
      wrinklerValue,
      ascensionPressure: safeNonNegative(getPath(simulatedState, ["ascension", "ascensionPressure"]), safeNonNegative(getPath(context, ["ascensionModel", "ascensionPressure"]), 0)),
      reserveStatus,
      confidence: aggregateConfidence(["parsed"].concat(riskFlags.length ? "heuristic" : "high")),
      riskFlags: unique(riskFlags),
      derivationSources
    };
  }

  function findThresholdUnlockedUpgrades(beforeState, afterState, buildingId, context) {
    const catalog = normalizeArray(beforeState.upgradeCatalog).concat(normalizeArray(getPath(context, ["upgradeModel", "upgradeCandidates"])));
    const locked = normalizeArray(beforeState.lockedKnownUpgrades).concat(normalizeArray(getPath(context, ["upgradeModel", "lockedKnownUpgrades"])));
    const candidates = uniqueObjectsById(catalog.concat(locked));
    return candidates.filter((upgrade) => {
      const key = upgradeKey(upgrade);
      if (afterState.ownedUpgradeKeys && afterState.ownedUpgradeKeys.has(key)) return false;
      if (beforeState.visibleUpgradeKeys && beforeState.visibleUpgradeKeys.has(key)) return false;
      const requirement = getBuildingThresholdRequirement(upgrade, buildingId);
      if (!requirement) return false;
      const beforeCount = safeNonNegative(beforeState.buildingCounts[buildingId], 0);
      const afterCount = safeNonNegative(afterState.buildingCounts[buildingId], 0);
      return beforeCount < requirement.targetCount && afterCount >= requirement.targetCount;
    });
  }

  function deriveSimulatedWrinklerValue(simulatedState, baseCps) {
    const wrinklers = normalizeArray(simulatedState.wrinklers);
    const totalSuckedCookies = sum(wrinklers.map((wrinkler) => safeNonNegative(wrinkler.suckedCookies, 0)));
    const totalRewardIfPopped = sum(wrinklers.map((wrinkler) => safeNonNegative(wrinkler.rewardIfPopped, safeNonNegative(wrinkler.currentPopValue, 0))));
    const activeCount = wrinklers.filter((wrinkler) => wrinkler.isSucking === true || wrinkler.phase === "sucking").length;
    const visibleCpsLoss = baseCps * activeCount * 0.05;
    const longRunEffectiveCpsGain = baseCps * activeCount * 0.005;
    const holdValue = Math.max(totalRewardIfPopped, totalSuckedCookies + longRunEffectiveCpsGain * 3600);
    return {
      totalSuckedCookies,
      totalRewardIfPopped,
      holdValue,
      popNowValue: totalRewardIfPopped,
      visibleCpsLoss,
      longRunEffectiveCpsGain,
      score: holdValue - totalRewardIfPopped
    };
  }

  function deriveSimulatedComboReadiness(simulatedState, activeBuffs, baseCps) {
    const currentComboActive = activeBuffs.length >= 2;
    const clickBuffActive = activeBuffs.some((buff) => normalizeArray(buff.affects).includes("click") || /click frenzy|dragonflight/i.test(buff.name || ""));
    const cpsBuffActive = activeBuffs.some((buff) => normalizeArray(buff.affects).includes("cps") || /frenzy|elder frenzy|dragon harvest/i.test(buff.name || ""));
    const godzamokSlotted = !!getPath(simulatedState, ["pantheon", "godzamokState", "isSlotted"]);
    const fthofCastable = getPath(simulatedState, ["grimoire", "forceTheHandOfFate", "affordableByMagic"]) === true;
    const magicEnough = safeNonNegative(getPath(simulatedState, ["grimoire", "currentMagic"]), 0) >= safeNonNegative(getPath(simulatedState, ["grimoire", "spellCosts", "forceTheHandOfFate"]), Infinity);
    const gardenHarvestReady = normalizeArray(getPath(simulatedState, ["garden", "harvestTargets"])).some((target) => target.shouldHarvestNow === true || target.canHarvest === true);
    const loanAvailable = getPath(simulatedState, ["stockLoan", "canTakeLoan"]) === true;
    const reserveSatisfied = safeNonNegative(simulatedState.bank, 0) >= safeNonNegative(getPath(simulatedState, ["bankReserve", "softReserve"]), 0);
    const components = {
      currentComboActive,
      clickBuffActive,
      cpsBuffActive,
      godzamokSlotted,
      fthofCastable,
      magicEnough,
      gardenHarvestReady,
      loanAvailable,
      bankReserveSatisfied: reserveSatisfied
    };
    const score = Object.values(components).filter(Boolean).length + (currentComboActive ? Math.log10(Math.max(10, baseCps)) : 0);
    return Object.assign({ score }, components);
  }

  function getComboReadinessScore(value) {
    if (isPlainObject(value)) return safeNonNegative(value.score, 0);
    return safeNonNegative(value, 0);
  }

  function getWrinklerValueScore(value) {
    if (isPlainObject(value)) return safeNonNegative(value.holdValue, 0);
    return safeNonNegative(value, 0);
  }

  function getBuildingThresholdRequirement(upgrade, buildingId) {
    const condition = JSON.stringify(upgrade.unlockCondition || {});
    const prerequisites = normalizeArray(upgrade.prerequisiteActions).join(" ");
    const text = `${condition} ${prerequisites}`.toLowerCase();
    const buildingName = BUILDING_NAMES[buildingId].toLowerCase();
    const explicitBuildingId = getPath(upgrade, ["unlockCondition", "buildingId"]);
    const explicitBuilding = getPath(upgrade, ["unlockCondition", "building"]);
    const explicitBuildingName = String(getPath(upgrade, ["unlockCondition", "buildingName"]) || "").toLowerCase();
    const mentionsBuilding = Number(explicitBuildingId) === buildingId ||
      Number(explicitBuilding) === buildingId ||
      explicitBuildingName === buildingName ||
      text.includes(buildingName) ||
      text.includes(`building ${buildingId}`) ||
      text.includes(`buildingid\":${buildingId}`) ||
      text.includes(`buildingid:${buildingId}`);
    if (!mentionsBuilding) return null;
    const explicitTarget = getPath(upgrade, ["unlockCondition", "targetCount"]) ||
      getPath(upgrade, ["unlockCondition", "count"]) ||
      getPath(upgrade, ["unlockCondition", "requirementCount"]);
    const parsedTarget = numberOrNull(explicitTarget) != null
      ? safeNonNegative(explicitTarget, 0)
      : extractFirstPositiveInteger(text);
    if (!parsedTarget) return null;
    return { buildingId, targetCount: parsedTarget };
  }

  function extractFirstPositiveInteger(text) {
    const match = String(text || "").match(/(\d+)/);
    return match ? Number(match[1]) : null;
  }

  function findSimulatedUpgradeByKey(state, key, modelState) {
    const all = normalizeArray(state.upgradeCatalog).concat(normalizeArray(getPath(modelState, ["upgradeModel", "upgradeCandidates"])));
    return all.find((upgrade) => upgradeKey(upgrade) === key || String(upgrade.id) === String(key).replace(/^id:/, "") || String(upgrade.name || "").toLowerCase() === String(key).replace(/^name:/, "").toLowerCase()) || null;
  }

  function diffModelStates(beforeModel, afterModel, action) {
    const thresholdCrossed = normalizeArray(afterModel.thresholdHistory).flatMap((item) => item.thresholds || []);
    const directCpsGain = afterModel.rawCps - beforeModel.rawCps;
    const effectiveCpsGain = afterModel.baseCps - beforeModel.baseCps;
    const achievementGain = Math.max(0, afterModel.normalAchievementCount - beforeModel.normalAchievementCount);
    const milkGain = Math.max(0, afterModel.milk - beforeModel.milk);
    const kittenGain = Math.max(0, afterModel.kittenMultiplier - beforeModel.kittenMultiplier);
    const upgradeUnlocks = Array.from(afterModel.visibleUpgradeKeys).filter((key) => !beforeModel.visibleUpgradeKeys.has(key));
    const chainUnlocks = thresholdCrossed.map((threshold) => `threshold:${threshold}`);
    const buyAmount = safeNonNegative(action.buyAmount != null ? action.buyAmount : getPath(action, ["target", "buyAmount"]), 0);
    return {
      directCpsGain,
      effectiveCpsGain,
      clickGain: Math.max(0, afterModel.effectiveClickCps - beforeModel.effectiveClickCps),
      achievementGain: achievementGain * Math.max(1, beforeModel.baseCps * 60),
      milkGain: milkGain * Math.max(1, beforeModel.baseCps * 3600),
      kittenGain: kittenGain * Math.max(1, beforeModel.baseCps * 3600),
      upgradeUnlocks,
      chainUnlocks,
      thresholdCrossed,
      comboReadinessChange: getComboReadinessScore(afterModel.comboReadiness) - getComboReadinessScore(beforeModel.comboReadiness),
      godzamokFuelChange: buyAmount * safeNonNegative(beforeModel.cookiesPerClick, 0) * 0.01 * 10,
      buildingSpecialEVChange: effectiveCpsGain * 60 * Math.sqrt(Math.max(1, buyAmount)),
      shimmerEVChange: 0,
      wrinklerEVChange: getWrinklerValueScore(afterModel.wrinklerValue) - getWrinklerValueScore(beforeModel.wrinklerValue),
      ascensionRouteChange: effectiveCpsGain * 120,
      riskFlags: [],
      confidence: "high"
    };
  }

  function simulateCandidateTransition(simulatedState, candidate, context) {
    return applySimulatedAction(simulatedState, candidate, context);
  }

  function summarizeSimulatedState(state) {
    return {
      cookies: state.cookies,
      bank: state.bank,
      baseCps: state.baseCps,
      liveCps: state.liveCps,
      rawCps: state.rawCps,
      buildingCounts: normalizeArray(state.buildingCounts).slice(0, 20),
      ownedUpgradeCount: state.ownedUpgradeKeys ? state.ownedUpgradeKeys.size : 0,
      visibleUpgradeCount: state.visibleUpgradeKeys ? state.visibleUpgradeKeys.size : 0,
      normalAchievementCount: state.normalAchievementCount,
      milk: state.milk,
      kittenMultiplier: state.kittenMultiplier
    };
  }

  function integrateIncomeForSeconds(segments, seconds, fallbackRate) {
    let remaining = Math.max(0, safeNumber(seconds, 0));
    let total = 0;
    for (const segment of normalizeArray(segments)) {
      if (remaining <= 0) break;
      const duration = Math.min(remaining, Math.max(0, segment.endOffset - segment.startOffset));
      total += duration * safeNonNegative(segment.totalRate, 0);
      remaining -= duration;
    }
    if (remaining > 0) total += remaining * safeNonNegative(fallbackRate, 0);
    return total;
  }

  function applyUpgradeEffectToSimulatedState(state, effectModel) {
    const multiplier = multiplierOrOne(effectModel.multiplier);
    if (effectModel.effectType === "global_cps_multiplier" || effectModel.effectType === "building_tier_multiplier") {
      state.baseCps *= multiplier;
      state.rawCps *= multiplier;
    } else if (effectModel.effectType === "kitten_milk_multiplier") {
      state.kittenMultiplier *= multiplier;
      state.baseCps *= multiplier;
    } else if (effectModel.effectType === "click_upgrade") {
      state.cookiesPerClick *= multiplier;
      state.effectiveClickCps *= multiplier;
    }
  }

  function generateCandidateState(normalized, modelState, config, diagnostics) {
    const purchaseCandidates = [];
    const buildingCandidates = generateBuildingCandidates(normalized, modelState, config);
    const upgradeCandidates = generateUpgradeCandidates(normalized, modelState, config);
    const chainCandidates = generateChainCandidates(normalized, modelState, config);
    const comboCandidates = generateComboCandidates(normalized, modelState, config);
    const waitCandidates = generateWaitCandidates(normalized, modelState, buildingCandidates, upgradeCandidates, chainCandidates, comboCandidates, config);

    purchaseCandidates.push(...buildingCandidates, ...upgradeCandidates);
    const allCandidates = purchaseCandidates.concat(chainCandidates, comboCandidates, waitCandidates);
    const bestAffordableProduction = findBestAffordableProductionCandidate(buildingCandidates, modelState);
    allCandidates.forEach((candidate) => {
      candidate.bestSkippedCandidate = bestAffordableProduction ? {
        id: bestAffordableProduction.id,
        scoreSeed: safeNonNegative(bestAffordableProduction.effectiveCpsGain, 0) / Math.max(1, safeNonNegative(bestAffordableProduction.cost, 0)),
        horizonGain: safeNonNegative(bestAffordableProduction.effectiveCpsGain, 0) * config.planningHorizonSeconds
      } : null;
      applyCandidateScoring(candidate, normalized, modelState, config);
      applyAutomationSafety(candidate, normalized, config);
    });
    const sortedSafe = selectExecutableCandidates(allCandidates).sort(compareCandidates);
    const sortedAll = allCandidates.slice().sort(compareCandidates);
    const bestCandidate = sortedSafe[0] || buildFallbackCandidate(allCandidates, modelState);

    return {
      purchaseCandidates,
      upgradeCandidates,
      buildingCandidates,
      chainCandidates,
      comboCandidates,
      waitCandidates,
      bestCandidate,
      allCandidates: sortedAll,
      confidence: aggregateConfidence(allCandidates.map((candidate) => candidate.confidence)),
      riskFlags: unique(allCandidates.flatMap((candidate) => candidate.riskFlags))
    };
  }

  function generateBuildingCandidates(normalized, modelState, config) {
    const candidates = [];
    const buildingModel = modelState.buildingModel;
    const priceModel = modelState.priceModel;
    const rootState = modelState.rootSimulatedState || createCompactSimulatedState(normalized, modelState);
    const amounts = [
      { amount: 1, kind: "buy1" },
      { amount: 10, kind: "buy10" },
      { amount: 100, kind: "buy100" }
    ];
    for (let id = 0; id < config.buildingSlotCount; id += 1) {
      amounts.forEach(({ amount, kind }) => {
        const cost = priceModel.bulkBuyCosts[kind][id];
        candidates.push(createBuildingCandidate(rootState, id, amount, kind, cost, modelState, `Buy ${amount} ${BUILDING_NAMES[id]}.`));
      });
      const buyMax = priceModel.bulkBuyCosts.buyMax[id];
      const buyMaxAmount = getBuyMaxAmount(buyMax);
      if (buyMaxAmount > 0) {
        candidates.push(createBuildingCandidate(rootState, id, buyMaxAmount, "buyMax", buyMax, modelState, `Buy max affordable ${BUILDING_NAMES[id]}.`));
      }
      const thresholds = collectMergedBuildingThresholds(id, normalized, modelState, config).slice(0, 8);
      thresholds.forEach((threshold) => {
        if (threshold.missingCount <= 0) return;
        const cost = calculateBuildingBulkCost(priceModel.realBuildingCost[id], threshold.missingCount, BUILDING_PRICE_GROWTH);
        const candidate = createBuildingCandidate(rootState, id, threshold.missingCount, threshold.candidateKind || "buy_to_threshold", cost, modelState, `Buy ${BUILDING_NAMES[id]} to threshold ${threshold.targetCount}: ${threshold.reason}`);
        candidate.thresholdTarget = threshold.targetCount;
        candidate.thresholdCrossed = unique(candidate.thresholdCrossed.concat(threshold.targetCount));
        candidate.unlocks = unique(candidate.unlocks.concat(threshold.unlocks || []));
        candidate.achievementGain += safeNonNegative(threshold.achievementGain, 0);
        candidate.milkGain += safeNonNegative(threshold.milkGain, 0);
        candidate.kittenGain += safeNonNegative(threshold.kittenGain, 0);
        candidate.chainGain += safeNonNegative(threshold.strategicValue, 0);
        candidate.unlockGain += safeNonNegative(threshold.upgradeGain, 0);
        candidate.reason = `${candidate.reason} Threshold route includes ${safeId(threshold.unlocks)}.`;
        if (threshold.missingCount > config.maxExecutableThresholdBuyAmount) {
          candidate.executable = false;
          candidate.blockedReason = `threshold buy amount ${threshold.missingCount} exceeds executable cap ${config.maxExecutableThresholdBuyAmount}`;
          candidate.riskFlags.push("threshold_amount_over_cap");
        }
        candidates.push(candidate);
      });
    }
    return candidates;
  }

  function createBuildingCandidate(rootState, buildingId, buyAmount, candidateKind, cost, modelState, reason) {
    const effectiveCost = extractCost(cost);
    const action = {
      action: "buy_building",
      buildingId,
      buyAmount,
      cost: effectiveCost,
      target: { buildingId, buyAmount, name: BUILDING_NAMES[buildingId] }
    };
    const transition = simulateCandidateTransition(rootState, action, modelState).transitionResult;
    const gain = transitionToBuildingGain(transition, buildingId, buyAmount);
    return {
      type: "building",
      id: `building:${buildingId}:${candidateKind}:x${buyAmount}`,
      action: "buy_building",
      target: { buildingId, buyAmount, name: BUILDING_NAMES[buildingId] },
      buildingId,
      buildingName: BUILDING_NAMES[buildingId],
      buyAmount,
      candidateKind,
      cost: effectiveCost,
      directCpsGain: gain.directCpsGain,
      effectiveCpsGain: gain.effectiveCpsGain,
      clickGain: 0,
      chainGain: gain.chainUnlockGain + gain.upgradeUnlockGain,
      unlockGain: gain.upgradeUnlockGain,
      achievementGain: gain.achievementMilkGain,
      milkGain: gain.milkGain,
      kittenGain: gain.kittenGain,
      shimmerEVGain: 0,
      comboEVGain: gain.buildingSpecialValueGain + gain.godzamokFuelGain,
      wrinklerEVGain: 0,
      ascensionRouteGain: 0,
      strategicValue: gain.totalModeledGain - gain.effectiveCpsGain * 3600,
      bankAfterPurchase: modelState.economyModel.bank - effectiveCost,
      reservePenalty: 0,
      opportunityCost: 0,
      riskPenalty: 0,
      confidencePenalty: 0,
      paybackTime: gain.effectiveCpsGain > 0 ? effectiveCost / gain.effectiveCpsGain : Infinity,
      timeToAfford: estimateTimeToAfford(effectiveCost, modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
      timeToComplete: estimateTimeToAfford(effectiveCost, modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
      horizonNetValue: 0,
      roi: 0,
      score: 0,
      rawScore: 0,
      normalizedScore: 0,
      executionPriority: 99,
      confidence: gain.confidence,
      reason,
      riskFlags: gain.riskFlags.slice(),
      unlocks: gain.unlocks || [],
      thresholdCrossed: transition.thresholdCrossed || [],
      transitionDiff: transition,
      gainSource: transition.gainSource,
      executable: true,
      blockedReason: null,
      scoreBreakdown: {}
    };
  }

  function generateUpgradeCandidates(normalized, modelState, config) {
    return modelState.upgradeModel.upgradeCandidates.map((candidate) => ({
      type: "upgrade",
      id: `upgrade:${candidate.id == null ? candidate.name : candidate.id}`,
      action: candidate.state === "visible_affordable" ? "buy_upgrade" : "plan_upgrade",
      target: { id: candidate.id, name: candidate.name, state: candidate.state },
      cost: candidate.price,
      directCpsGain: candidate.directCpsGain,
      effectiveCpsGain: candidate.effectiveCpsGain,
      clickGain: candidate.clickGain,
      chainGain: candidate.chainCpsGain,
      unlockGain: candidate.gainBreakdown.unlockGain,
      achievementGain: candidate.gainBreakdown.achievementGain,
      milkGain: candidate.gainBreakdown.milkGain,
      kittenGain: candidate.gainBreakdown.kittenGain,
      shimmerEVGain: candidate.shimmerEVGain,
      comboEVGain: candidate.comboEVGain,
      wrinklerEVGain: candidate.gainBreakdown.wrinklerEVGain,
      ascensionRouteGain: candidate.heavenlyRouteGain || candidate.gainBreakdown.ascensionRouteGain,
      strategicValue: candidate.strategicValue,
      futureMarginalGainChange: candidate.futureMarginalGainChange,
      researchRouteGain: candidate.researchRouteGain,
      seasonRouteGain: candidate.seasonRouteGain,
      heavenlyRouteGain: candidate.heavenlyRouteGain,
      toggleRisk: candidate.toggleRisk,
      effectModel: candidate.effectModel,
      effectType: candidate.effectType,
      gainBreakdown: candidate.gainBreakdown,
      bankAfterPurchase: modelState.economyModel.bank - candidate.price,
      reservePenalty: 0,
      opportunityCost: 0,
      riskPenalty: 0,
      confidencePenalty: 0,
      paybackTime: candidate.directCpsGain > 0 ? candidate.price / candidate.directCpsGain : Infinity,
      timeToAfford: candidate.timeToAffordByBaseCps,
      timeToComplete: Math.max(candidate.timeToAffordByBaseCps || 0, candidate.timeToUnlock || 0),
      horizonNetValue: 0,
      roi: 0,
      score: 0,
      rawScore: 0,
      normalizedScore: 0,
      executionPriority: 99,
      confidence: candidate.confidence,
      reason: candidate.reason,
      riskFlags: candidate.riskFlags.slice(),
      executable: candidate.executable !== false && candidate.state === "visible_affordable",
      blockedReason: candidate.blockedReason || (candidate.state === "visible_affordable" ? null : "upgrade is not currently visible affordable"),
      scoreBreakdown: {}
    }));
  }

  function generateChainCandidates(normalized, modelState, config) {
    const chains = [];
    modelState.upgradeModel.upgradeChains.forEach((chain, index) => {
      chains.push({
        type: "chain",
        id: `chain:upgrade:${index}:${safeId(chain.targetUpgrade)}`,
        action: "advance_chain",
        target: chain.targetUpgrade,
        cost: safeNonNegative(chain.totalCost, 0),
        directCpsGain: 0,
        effectiveCpsGain: safeNonNegative(chain.totalExpectedGain, 0) / Math.max(1, config.terminalCpsValueSeconds),
        clickGain: 0,
        chainGain: safeNonNegative(chain.totalExpectedGain, 0),
        unlockGain: safeNonNegative(chain.totalExpectedGain, 0),
        achievementGain: 0,
        milkGain: 0,
        kittenGain: 0,
        shimmerEVGain: 0,
        comboEVGain: 0,
        wrinklerEVGain: 0,
        ascensionRouteGain: 0,
        strategicValue: safeNonNegative(chain.totalExpectedGain, 0),
        bankAfterPurchase: modelState.economyModel.bank - safeNonNegative(chain.totalCost, 0),
        reservePenalty: 0,
        opportunityCost: 0,
        riskPenalty: 0,
        paybackTime: safeNonNegative(chain.totalExpectedGain, 0) > 0 ? safeNonNegative(chain.totalCost, 0) / (safeNonNegative(chain.totalExpectedGain, 0) / config.terminalCpsValueSeconds) : Infinity,
        timeToAfford: estimateTimeToAfford(safeNonNegative(chain.totalCost, 0), modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
        timeToComplete: estimateTimeToAfford(safeNonNegative(chain.totalCost, 0), modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
        horizonNetValue: 0,
        roi: 0,
        score: 0,
        confidence: chain.confidence,
        reason: chain.reason,
        riskFlags: chain.riskFlags.slice(),
        scoreBreakdown: {}
      });
    });
    modelState.buildingModel.nextBuildingThresholds.slice(0, config.maxCandidatesPerType).forEach((threshold) => {
      chains.push({
        type: "chain",
        id: `chain:building-threshold:${threshold.buildingId}:${threshold.targetCount}`,
        action: "buy_to_threshold",
        target: threshold,
        cost: threshold.estimatedCost,
        directCpsGain: 0,
        effectiveCpsGain: threshold.strategicValue / Math.max(1, config.terminalCpsValueSeconds),
        clickGain: 0,
        chainGain: threshold.strategicValue,
        unlockGain: threshold.upgradeGain,
        achievementGain: threshold.achievementGain,
        milkGain: threshold.milkGain,
        kittenGain: threshold.kittenGain,
        shimmerEVGain: 0,
        comboEVGain: threshold.strategicValue * 0.1,
        wrinklerEVGain: 0,
        ascensionRouteGain: 0,
        strategicValue: threshold.strategicValue,
        bankAfterPurchase: modelState.economyModel.bank - threshold.estimatedCost,
        reservePenalty: 0,
        opportunityCost: 0,
        riskPenalty: 0,
        paybackTime: threshold.strategicValue > 0 ? threshold.estimatedCost / (threshold.strategicValue / config.terminalCpsValueSeconds) : Infinity,
        timeToAfford: estimateTimeToAfford(threshold.estimatedCost, modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
        timeToComplete: estimateTimeToAfford(threshold.estimatedCost, modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome),
        horizonNetValue: 0,
        roi: 0,
        score: 0,
        confidence: threshold.confidence,
        reason: threshold.reason,
        riskFlags: threshold.riskFlags || [],
        scoreBreakdown: {}
      });
    });
    return chains;
  }

  function generateComboCandidates(normalized, modelState, config) {
    const candidates = [];
    const comboModel = modelState.comboOrchestrationModel || {};
    modelState.shimmerModel.shimmersOnScreen.forEach((shimmer) => {
      candidates.push(createComboCandidate(
        `combo:click-shimmer:${shimmer.id}`,
        shimmer.shouldClick ? "click_shimmer" : "hold_shimmer",
        shimmer,
        shimmer.expectedValue,
        0,
        shimmer.reason || `Evaluate ${shimmer.type} click policy.`,
        shimmer.confidence,
        shimmer.riskFlags
      ));
    });
    const fthofCandidate = createFtHoFCandidate(normalized, modelState, config);
    if (fthofCandidate) candidates.push(fthofCandidate);
    const towerCandidate = createWizardTowerDualCastCandidate(normalized, modelState, config);
    if (towerCandidate) candidates.push(towerCandidate);
    const godzamokCandidate = createComboGodzamokCandidate(normalized, modelState, config);
    if (godzamokCandidate) candidates.push(godzamokCandidate);
    const clickBurstCandidate = createHighFrequencyClickCandidate(comboModel, config);
    if (clickBurstCandidate) candidates.push(clickBurstCandidate);
    const recoveryCandidate = createComboRecoveryCandidate(comboModel);
    if (recoveryCandidate) candidates.push(recoveryCandidate);
    modelState.gardenModel.harvestTargets.forEach((target, index) => {
      candidates.push(createComboCandidate(
        `combo:garden-harvest:${index}:${safeId(target.plant)}`,
        "harvest_garden_target",
        target,
        safeNonNegative(target.expectedReward, 0),
        0,
        target.shouldHarvestNow ? "Harvest target aligns with current combo window." : "Harvest target should wait for its best harvest window.",
        target.confidence,
        target.risk ? [RISK_FLAGS.gardenTimingRisk] : []
      ));
    });
    if (modelState.stockMarketModel.loanOpportunity.canTakeLoan) {
      candidates.push(createComboCandidate(
        "combo:stock-loan",
        "take_stock_market_loan",
        modelState.stockMarketModel.loanOpportunity,
        modelState.stockMarketModel.loanOpportunity.comboValue,
        modelState.stockMarketModel.loanOpportunity.debuffCost,
        "Loan can amplify a combo but must price in the later debuff.",
        "heuristic",
        modelState.stockMarketModel.loanOpportunity.riskFlags
      ));
    }
    if (modelState.dragonModel.canSwitchAura) {
      candidates.push(createComboCandidate(
        "combo:switch-dragon-aura",
        "switch_dragon_aura",
        modelState.dragonModel.dragonAuras,
        sum(modelState.dragonModel.auraEffects.map((effect) => effect.comboEffect)),
        safeNonNegative(modelState.dragonModel.switchAuraCost, 0),
        "Aura switch can improve combo output but has switch cost.",
        modelState.dragonModel.confidence,
        [RISK_FLAGS.auraSwitchCostRisk]
      ));
    }
    return candidates;
  }

  function createFtHoFCandidate(normalized, modelState, config) {
    const grimoire = modelState.grimoireModel;
    const combo = modelState.comboOrchestrationModel || {};
    if (!grimoire || grimoire.unlocked !== true) return null;
    const prediction = grimoire.predictedSpellOutcomes || {};
    const nextPrediction = prediction.nextFtHoFPrediction || normalizePredictedOutcome(prediction.nextFtHoF, prediction.nextFtHoFBackfire, 1);
    const expectedSpellCountBeforeCast = safeNonNegative(getPath(normalized.states, ["grimoireState", "castHistory", "totalSpellsCast"]), null);
    const expectedValue = safeNonNegative(getPath(combo, ["fthofPlan", "expectedValue"]), 0);
    const candidate = createComboCandidate(
      "combo:cast:fthof",
      "cast_spell",
      {
        spellKey: "forceTheHandOfFate",
        spellGameKey: "hand of fate",
        spellDisplayName: "Force the Hand of Fate",
        predictedOutcome: prediction.nextFtHoF || null,
        predictedBackfire: prediction.nextFtHoFBackfire === true,
        predictionConfidence: prediction.confidence || "unknown",
        expectedSpellCountBeforeCast,
        expectedOutcome: prediction.nextFtHoF || null,
        expectedBackfire: prediction.nextFtHoFBackfire === true,
        expectedPredictionConfidence: prediction.confidence || "unknown",
        plannedPredictionOffset: 0,
        expectedValue,
        castTiming: "blocked",
        magicCost: grimoire.spellCosts.forceTheHandOfFate
      },
      expectedValue,
      0,
      "Force the Hand of Fate combo cast candidate is kept for exact-prediction diagnostics.",
      prediction.confidence || "unknown",
      unique(normalizeArray(grimoire.riskFlags).concat(normalizeArray(prediction.riskFlags)))
    );
    const blockedReason = getFtHoFCandidateBlockedReason(candidate, normalized, modelState, config, nextPrediction);
    candidate.target.castTiming = blockedReason ? "blocked" : "now";
    candidate.comboTier = combo.comboTier || null;
    candidate.comboScore = safeNonNegative(combo.comboScore, 0);
    candidate.predictionConfidence = prediction.confidence || "unknown";
    candidate.predictedOutcome = prediction.nextFtHoF || null;
    candidate.comboBlockedReason = blockedReason;
    if (blockedReason) {
      candidate.executable = false;
      candidate.blockedReason = blockedReason;
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
    }
    if (prediction.nextFtHoFBackfire === true) {
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.spellBackfireRisk));
    }
    return candidate;
  }

  function getFtHoFCandidateBlockedReason(candidate, normalized, modelState, config, nextPrediction) {
    const automation = normalized.states.automationState || {};
    const grimoire = modelState.grimoireModel;
    const combo = modelState.comboOrchestrationModel || {};
    const prediction = grimoire.predictedSpellOutcomes || {};
    const confidence = prediction.confidence || "unknown";
    const flags = combo.activeBuffFlags || {};
    if (automation.autoSpellEnabled !== true) return "autoSpellEnabled=false";
    if (config.allowFtHoFCast !== true && automation.allowFtHoFCast !== true) return "allowFtHoFCast=false";
    if (grimoire.currentMagic < safeNonNegative(grimoire.spellCosts.forceTheHandOfFate, Infinity)) return "insufficient_magic";
    if (confidence !== "exact") return "spell_prediction_not_trusted";
    if (prediction.nextFtHoFBackfire === true || nextPrediction && nextPrediction.backfire === true) return "spell_backfire_blocked";
    if (!nextPrediction || !["S", "A"].includes(nextPrediction.valueTier)) return "predicted_outcome_not_valuable";
    const hasComboContext = safeNonNegative(combo.comboScore, 0) >= safeNonNegative(config.comboMinimumScoreToExecute, 500) ||
      (nextPrediction.outcome === "Click Frenzy" && (flags.frenzy || flags.buildingSpecial));
    if (!hasComboContext) return "combo_score_below_execute_threshold";
    if (flags.cursedFinger) return "cursed_finger_active";
    if (normalizeArray(candidate.riskFlags).includes(RISK_FLAGS.spellBackfireRisk)) return "spell_backfire_risk";
    if (candidate.breaksHardReserve === true) return "breaks_hard_reserve";
    return null;
  }

  function createWizardTowerDualCastCandidate(normalized, modelState, config) {
    const plan = getPath(modelState, ["comboOrchestrationModel", "towerDualCastPlan"]);
    if (!plan || plan.possible !== true) return null;
    const prediction = getPath(modelState, ["grimoireModel", "predictedSpellOutcomes"]) || {};
    const secondPrediction = prediction.secondFtHoFPrediction || normalizePredictedOutcome(prediction.secondFtHoF, prediction.secondFtHoFBackfire, 2);
    const candidate = createComboCandidate(
      "combo:sell-wizard-towers-for-dualcast",
      "sell_wizard_towers_for_dualcast",
      {
        buildingId: 7,
        buildingName: "Wizard tower",
        sellAmount: plan.wizardTowersToSell,
        targetCountAfterSell: plan.targetWizardTowersAfterSell,
        restoreAfter: true,
        reason: "lower max magic for second FtHoF"
      },
      scoreFtHoFOutcomeValue(secondPrediction, modelState.economyModel.baseCps, safeNonNegative(getPath(modelState, ["comboOrchestrationModel", "comboScore"]), 0)),
      0,
      "Wizard Tower sale can lower max magic for a second FtHoF cast.",
      prediction.confidence || "unknown",
      [RISK_FLAGS.godzamokSellRisk]
    );
    const phase = getPath(modelState, ["comboOrchestrationModel", "phase"]);
    let blockedReason = null;
    if (config.allowWizardTowerSellForDualCast !== true && getPath(normalized.states, ["automationState", "allowWizardTowerSellForDualCast"]) !== true) blockedReason = "allowWizardTowerSellForDualCast=false";
    else if (config.allowFtHoFDualCast !== true && getPath(normalized.states, ["automationState", "allowFtHoFDualCast"]) !== true) blockedReason = "allowFtHoFDualCast=false";
    else if (!["CASTING_FTHOF", "DUALCAST_TOWER_SELL", "CASTING_SECOND_FTHOF"].includes(phase) && plan.reason !== "lower max magic for second FtHoF") blockedReason = "dual_cast_phase_not_ready";
    else if (safeNonNegative(plan.wizardTowersToSell, 0) <= 0) blockedReason = "invalid_building_amount";
    else if (safeNonNegative(plan.targetWizardTowersAfterSell, 0) < safeNonNegative(config.wizardTowerMinKeep, 1)) blockedReason = "wizardTowerMinKeep";
    else if (!secondPrediction || !["S", "A"].includes(secondPrediction.valueTier) || prediction.confidence !== "exact") blockedReason = "second_fthof_prediction_not_valuable";
    else if (getPath(normalized.states, ["automationState", "buildingSellOperationActive"]) === true) blockedReason = "building_sell_operation_active";
    candidate.comboBlockedReason = blockedReason;
    if (blockedReason) {
      candidate.executable = false;
      candidate.blockedReason = blockedReason;
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
    }
    return candidate;
  }

  function createComboGodzamokCandidate(normalized, modelState, config) {
    const plan = getPath(modelState, ["comboOrchestrationModel", "godzamokPlan"]);
    const clickPlan = getPath(modelState, ["comboOrchestrationModel", "highFrequencyClickPlan"]);
    if (!plan) return null;
    const executableSellPlan = normalizeArray(plan.sellPlan)
      .filter((entry) => entry.protected !== true && safeNonNegative(entry.amount, 0) > 0)
      .map((entry) => ({ buildingId: entry.buildingId, buildingName: entry.buildingName, amount: entry.amount }));
    if (!executableSellPlan.length) return null;
    const candidate = createComboCandidate(
      "combo:godzamok:sell-plan",
      "sell_buildings_for_godzamok",
      {
        sellPlan: executableSellPlan,
        sellPlanDetails: plan.sellPlan,
        rebuildAfter: true,
        clickBurstDurationSeconds: safeNonNegative(clickPlan && clickPlan.durationSeconds, 0),
        startClickBurst: true,
        expectedClickGain: plan.expectedClickGain,
        reason: plan.reason
      },
      plan.expectedClickGain,
      sum(executableSellPlan.map((entry) => safeNonNegative(getPath(plan.sellPlan.find((item) => item.buildingId === entry.buildingId), ["estimatedBuyBackCost"]), 0))),
      "Godzamok sell plan is available for combo burst diagnostics.",
      "high",
      [RISK_FLAGS.godzamokSellRisk]
    );
    let blockedReason = null;
    if (plan.possible !== true) blockedReason = plan.reason || "godzamok_plan_not_possible";
    else if (config.allowGodzamokSell !== true && getPath(normalized.states, ["automationState", "allowGodzamokSell"]) !== true) blockedReason = "allowGodzamokSell=false";
    else if (config.allowComboBuildingQuantityActions !== true && getPath(normalized.states, ["automationState", "allowComboBuildingQuantityActions"]) !== true) blockedReason = "allowComboBuildingQuantityActions=false";
    else if (config.godzamokProtectKeyBuildings !== true) blockedReason = "godzamokProtectKeyBuildings=false";
    else if (plan.isSlotted !== true) blockedReason = "godzamok_not_slotted";
    else if (!clickPlan || clickPlan.shouldClick !== true) blockedReason = "no_click_burst_window";
    else if (getPath(normalized.states, ["automationState", "wizardTowerDualCastSaleActive"]) === true) blockedReason = "wizard_tower_dualcast_sale_active";
    else if (normalizeArray(plan.sellPlan).some((entry) => entry.protected === true && executableSellPlan.some((sell) => sell.buildingId === entry.buildingId))) blockedReason = "protected_building_in_sell_plan";
    else if (executableSellPlan.some((sell) => safeNonNegative(sell.amount, 0) > safeNonNegative(getPath(plan.sellPlan.find((entry) => entry.buildingId === sell.buildingId), ["countBefore"]), 0))) blockedReason = "insufficient_building_count";
    candidate.comboBlockedReason = blockedReason;
    if (blockedReason) {
      candidate.executable = false;
      candidate.blockedReason = blockedReason;
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
    }
    return candidate;
  }

  function createHighFrequencyClickCandidate(comboModel, config) {
    const plan = comboModel && comboModel.highFrequencyClickPlan;
    if (!plan || plan.shouldClick !== true) return null;
    const candidate = createComboCandidate(
      "combo:high-frequency-click-burst",
      "high_frequency_click_burst",
      plan,
      safeNonNegative(comboModel.comboScore, 0),
      0,
      "High-frequency click burst is bounded by combo duration and CPS caps.",
      "high",
      normalizeArray(plan.riskFlags)
    );
    if (config.allowHighFrequencyClickBurst !== true) {
      candidate.executable = false;
      candidate.blockedReason = "allowHighFrequencyClickBurst=false";
      candidate.comboBlockedReason = "allowHighFrequencyClickBurst=false";
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
    }
    return candidate;
  }

  function createComboRecoveryCandidate(comboModel) {
    const plan = comboModel && comboModel.recoveryPlan;
    if (!plan) return null;
    if (!normalizeArray(plan.rebuildBuildings).length && !plan.restoreWizardTowers && plan.stopClicker !== true) return null;
    const candidate = createComboCandidate(
      "combo:recovery",
      "combo_recovery",
      plan,
      0,
      0,
      "Combo recovery restores sold buildings and stops click burst after a combo.",
      "high",
      []
    );
    candidate.executable = false;
    candidate.blockedReason = "recovery_runs_after_combo_actions";
    candidate.comboBlockedReason = candidate.blockedReason;
    return candidate;
  }

  function createComboCandidate(id, action, target, value, cost, reason, confidence, riskFlags) {
    return {
      type: "combo",
      id,
      action,
      target,
      cost: safeNonNegative(cost, 0),
      timeToAfford: 0,
      timeToComplete: 0,
      directCpsGain: 0,
      effectiveCpsGain: 0,
      clickGain: safeNonNegative(value, 0),
      chainGain: 0,
      unlockGain: 0,
      achievementGain: 0,
      milkGain: 0,
      kittenGain: 0,
      shimmerEVGain: action === "click_shimmer" ? safeNonNegative(value, 0) : 0,
      comboEVGain: safeNonNegative(value, 0),
      wrinklerEVGain: 0,
      ascensionRouteGain: 0,
      strategicValue: safeNonNegative(value, 0),
      bankAfterPurchase: null,
      reservePenalty: 0,
      opportunityCost: safeNonNegative(cost, 0),
      riskPenalty: 0,
      confidencePenalty: 0,
      paybackTime: 0,
      horizonNetValue: 0,
      roi: 0,
      score: 0,
      rawScore: 0,
      normalizedScore: 0,
      executionPriority: 99,
      confidence: confidence || "heuristic",
      reason,
      riskFlags: normalizeArray(riskFlags),
      executable: true,
      blockedReason: null,
      scoreBreakdown: {}
    };
  }

  function generateWaitCandidates(normalized, modelState, buildingCandidates, upgradeCandidates, chainCandidates, comboCandidates, config) {
    const waits = [];
    const reserve = modelState.bankReserveModel;
    const economy = modelState.economyModel;
    const reserveShortfall = Math.max(0, reserve.softReserve - economy.bank);
    const hasImmediatePurchase = hasImmediateAffordablePurchaseCandidate(buildingCandidates, upgradeCandidates, economy);
    if (reserveShortfall > 0) {
      const luckyReserveWaitTime = estimateTimeToAfford(reserve.softReserve, economy.bank, economy.incomeProjectionSegments, economy.totalEffectiveLongIncome);
      if (shouldCreateReserveWait(luckyReserveWaitTime, hasImmediatePurchase, config)) {
        waits.push(createWaitCandidate(
          "wait:lucky-reserve",
          "wait_for_lucky_reserve",
          reserveShortfall,
          luckyReserveWaitTime,
          reserve.luckyReserve.expectedLuckyLossAtEmptyBank + reserveShortfall * 0.05,
          "Wait to satisfy Lucky/Frenzy+Lucky reserve instead of spending bank below target.",
          reserve.confidence,
          reserve.riskFlags
        ));
      }
      if (reserve.frenzyLuckyReserveTarget > economy.bank) {
        const frenzyLuckyWaitTime = estimateTimeToAfford(reserve.frenzyLuckyReserveTarget, economy.bank, economy.incomeProjectionSegments, economy.totalEffectiveLongIncome);
        if (shouldCreateReserveWait(frenzyLuckyWaitTime, hasImmediatePurchase, config)) {
          waits.push(createWaitCandidate(
            "wait:frenzy-lucky-reserve",
            "wait_for_frenzy_lucky_reserve",
            Math.max(0, reserve.frenzyLuckyReserveTarget - economy.bank),
            frenzyLuckyWaitTime,
            reserve.frenzyLuckyReserveTarget * 0.02,
            "Wait to prepare Frenzy plus Lucky bank reserve window.",
            reserve.confidence,
            reserve.riskFlags
          ));
        }
      }
    }
    if (modelState.buffModel.comboState.isComboActive) {
      waits.push(createWaitCandidate(
        "wait:combo-preparation",
        "wait_for_combo_preparation",
        0,
        modelState.buffModel.comboState.remainingWindow,
        modelState.buffModel.comboState.estimatedValue,
        "Combo window active; ordinary purchases are lower priority than short-window actions.",
        modelState.buffModel.comboState.confidence,
        [RISK_FLAGS.comboWindowActive]
      ));
    }
    upgradeCandidates
      .filter((candidate) => Number.isFinite(candidate.timeToAfford) && candidate.timeToAfford > 0)
      .filter((candidate) => isStrategicWaitWithinLimit(candidate.timeToAfford, config))
      .slice(0, config.waitCandidateLimit)
      .forEach((candidate) => {
        waits.push(createWaitCandidate(
          `wait:upgrade:${candidate.id}`,
          "wait_for_visible_or_locked_upgrade",
          Math.max(0, candidate.cost - economy.bank),
          Math.ceil(candidate.timeToAfford),
          candidate.horizonNetValue || candidate.strategicValue,
          `Wait for visible unaffordable upgrade candidate ${candidate.target.name}.`,
          candidate.confidence,
          candidate.riskFlags,
          { id: candidate.target.id, name: candidate.target.name, state: candidate.target.state, kind: "upgrade" }
        ));
      });
    chainCandidates
      .filter((candidate) => Number.isFinite(candidate.timeToComplete) && candidate.timeToComplete > 0)
      .filter((candidate) => isStrategicWaitWithinLimit(candidate.timeToComplete, config))
      .filter((candidate) => !String(candidate.id || "").startsWith("chain:upgrade"))
      .slice(0, config.waitCandidateLimit)
      .forEach((candidate) => {
        waits.push(createWaitCandidate(
          `wait:chain:${candidate.id}`,
          "wait_for_locked_chain_target",
          Math.max(0, candidate.cost - economy.bank),
          candidate.timeToComplete,
          candidate.chainGain,
          `Wait to complete chain target ${safeId(candidate.target)}.`,
          candidate.confidence,
          candidate.riskFlags
        ));
        waits.push(createWaitCandidate(
          `wait:next-chain-upgrade:${candidate.id}`,
          "wait_for_next_chain_upgrade",
          Math.max(0, candidate.cost - economy.bank),
          candidate.timeToComplete,
          candidate.chainGain,
          `Wait for next-chain-upgrade target ${safeId(candidate.target)}.`,
          candidate.confidence,
          candidate.riskFlags
        ));
      });
    if (isStrategicWaitWithinLimit(modelState.grimoireModel.forceTheHandOfFate.timeToCast, config)) {
      waits.push(createWaitCandidate(
        "wait:grimoire:fthof-magic",
        "wait_for_fthof_magic",
        0,
        modelState.grimoireModel.forceTheHandOfFate.timeToCast,
        modelState.grimoireModel.forceTheHandOfFate.spellCookieValue,
        "Wait for enough magic to cast Force the Hand of Fate.",
        modelState.grimoireModel.predictedSpellOutcomes.confidence,
        modelState.grimoireModel.riskFlags
      ));
    }
    if (isStrategicWaitWithinLimit(modelState.sugarLumpModel.timeToRipe, config)) {
      waits.push(createWaitCandidate(
        "wait:sugar-lump-ripe",
        "wait_for_sugar_lump_maturity",
        0,
        modelState.sugarLumpModel.timeToRipe,
        modelState.sugarLumpModel.harvestChance * economy.baseCps * 3600,
        "Wait for sugar lump to ripen before harvesting.",
        modelState.sugarLumpModel.confidence,
        modelState.sugarLumpModel.riskFlags
      ));
    }
    if (modelState.ascensionModel.ascensionPressure > 0.7 && isStrategicWaitWithinLimit(Math.max(60, modelState.ascensionModel.effectivePlanningHorizon * 0.1), config)) {
      waits.push(createWaitCandidate(
        "wait:ascension-threshold",
        "wait_for_ascension_threshold",
        0,
        Math.max(60, modelState.ascensionModel.effectivePlanningHorizon * 0.1),
        modelState.ascensionModel.ascendNowValue,
        "Ascension pressure is high; long-payback purchases are compressed.",
        modelState.ascensionModel.confidence,
        modelState.ascensionModel.riskFlags
      ));
    }
    return waits;
  }

  function hasImmediateAffordablePurchaseCandidate(buildingCandidates, upgradeCandidates, economy) {
    const bank = safeNonNegative(economy && economy.bank, 0);
    return normalizeArray(buildingCandidates).concat(normalizeArray(upgradeCandidates)).some((candidate) => {
      if (!candidate || !["buy_building", "buy_upgrade"].includes(candidate.action)) return false;
      if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") return false;
      if (safeNonNegative(candidate.cost, Infinity) > bank) return false;
      if (finiteOr(candidate.timeToAfford, 0) > 1e-9) return false;
      if (candidate.action === "buy_building") {
        const amount = safeNonNegative(candidate.buyAmount == null ? getPath(candidate, ["target", "buyAmount"]) : candidate.buyAmount, 1);
        return amount === 1;
      }
      return true;
    });
  }

  function shouldCreateReserveWait(waitTime, hasImmediatePurchase, config) {
    return !hasImmediatePurchase || isStrategicWaitWithinLimit(waitTime, config);
  }

  function isStrategicWaitWithinLimit(seconds, config) {
    const waitTime = Number(seconds);
    if (!Number.isFinite(waitTime) || waitTime <= 0) return false;
    const limit = safeNonNegative(config.maxStrategicWaitSeconds, 5 * 60);
    return limit <= 0 || waitTime <= limit;
  }

  function createWaitCandidate(id, action, targetShortfall, waitTime, expectedValue, reason, confidence, riskFlags, targetMeta) {
    return {
      type: "wait",
      id,
      action,
      target: Object.assign({ shortfall: targetShortfall }, targetMeta || {}),
      cost: 0,
      timeToAfford: waitTime,
      timeToComplete: waitTime,
      directCpsGain: 0,
      effectiveCpsGain: 0,
      clickGain: 0,
      chainGain: 0,
      unlockGain: 0,
      achievementGain: 0,
      milkGain: 0,
      kittenGain: 0,
      shimmerEVGain: 0,
      comboEVGain: 0,
      wrinklerEVGain: 0,
      ascensionRouteGain: 0,
      strategicValue: safeNonNegative(expectedValue, 0),
      bankAfterPurchase: null,
      reservePenalty: 0,
      opportunityCost: 0,
      riskPenalty: 0,
      confidencePenalty: 0,
      paybackTime: waitTime,
      horizonNetValue: 0,
      roi: 0,
      score: 0,
      rawScore: 0,
      normalizedScore: 0,
      executionPriority: 99,
      confidence: confidence || "heuristic",
      reason,
      riskFlags: normalizeArray(riskFlags),
      executable: true,
      blockedReason: null,
      scoreBreakdown: {}
    };
  }

  function applyCandidateScoring(candidate, normalized, modelState, config) {
    ensureCandidateScoringFields(candidate);
    const originalReason = candidate.reason;
    annotateReserveSemantics(candidate, modelState);
    const reserveStatus = modelState.bankReserveModel.applyToCandidate(candidate);
    Object.assign(candidate, {
      bankAfterPurchase: reserveStatus.bankAfterCandidatePurchase,
      reserveShortfallBefore: reserveStatus.reserveShortfallBefore,
      reserveShortfallAfter: reserveStatus.reserveShortfallAfter,
      recoveredReserve: reserveStatus.recoveredReserve,
      reserveRecoveryValue: reserveStatus.reserveRecoveryValue,
      breaksHardReserve: reserveStatus.breaksHardReserve,
      breaksSoftReserve: reserveStatus.breaksSoftReserve,
      reservePenalty: reserveStatus.reservePenalty
    });
    candidate.riskFlags = unique(candidate.riskFlags.concat(reserveStatus.riskFlags));

    let scored;
    if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") {
      scored = scoreUnsafeOrUnknownCandidate(candidate, normalized, modelState, config);
    } else if (candidate.type === "building") {
      scored = scoreProductionCandidate(candidate, normalized, modelState, config);
    } else if (candidate.type === "upgrade") {
      scored = scoreUpgradeCandidate(candidate, normalized, modelState, config);
    } else if (candidate.type === "chain") {
      scored = scoreChainCandidate(candidate, normalized, modelState, config);
    } else if (candidate.type === "wait") {
      scored = scoreWaitCandidate(candidate, normalized, modelState, config);
    } else if (candidate.type === "combo") {
      scored = scoreComboCandidate(candidate, normalized, modelState, config);
    } else {
      scored = scoreUnsafeOrUnknownCandidate(candidate, normalized, modelState, config);
    }
    applyScoreResult(candidate, scored, normalized);
    if (!Number.isFinite(candidate.cost) || candidate.cost < 0) candidate.riskFlags.push(RISK_FLAGS.invalidCost);
    if (candidate.effectiveCpsGain <= 0 && candidate.strategicValue <= 0 && candidate.comboEVGain <= 0 && candidate.chainGain <= 0 && !candidate.isReserveRestoring) {
      candidate.riskFlags.push(RISK_FLAGS.missingGain);
    }
    const scoreReason = scored.reason && scored.reason !== originalReason
      ? `${originalReason} ${scored.reason}`
      : originalReason;
    candidate.reason = appendScoreReason(scoreReason, candidate);
  }

  function applyAutomationSafety(candidate, normalized, config) {
    const automation = normalized.states.automationState || {};
    const safety = automation.safetyRules || {};
    const whitelist = new Set(normalizeArray(config.whitelistIds).concat(normalizeArray(automation.whitelistIds)));
    const manualOverride = config.manualOverride || automation.mode === "manual_override";
    const blockedReasons = [];
    if (candidate.comboBlockedReason) {
      candidate.executable = false;
      candidate.blockedReason = candidate.comboBlockedReason;
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
      return;
    }
    if (candidate.executable === false && candidate.blockedReason) blockedReasons.push(candidate.blockedReason);
    if (candidate.confidence === "unsafe" && !config.allowUnsafeExecution && !manualOverride && !whitelist.has(candidate.id)) {
      blockedReasons.push("unsafe confidence requires whitelist or manual_override");
    }
    if (candidate.confidence === "unknown" && !manualOverride && !whitelist.has(candidate.id)) {
      blockedReasons.push("unknown confidence requires whitelist or manual_override");
    }
    if (candidate.riskFlags.includes(RISK_FLAGS.breaksHardReserve) && safety.neverSpendBelowHardReserve !== false && !whitelist.has(candidate.id)) {
      blockedReasons.push("breaks hard reserve");
    }
    if (candidate.action === "sell_buildings_for_godzamok" && safety.doNotSellKeyBuildings !== false) {
      blockedReasons.push("selling buildings blocked by safetyRules.doNotSellKeyBuildings");
    }
    if (candidate.action === "cast_spell" && (automation.autoSpellEnabled !== true || safety.doNotCastBadSpells !== false && candidate.riskFlags.includes(RISK_FLAGS.spellBackfireRisk))) {
      blockedReasons.push("spell execution blocked by autoSpellEnabled or spell safety");
    }
    if (isPurchaseLikeCandidate(candidate) && finiteOr(candidate.timeToAfford, 0) > 1e-9) {
      blockedReasons.push("purchase is not currently affordable");
    }
    if (candidate.action === "click_shimmer" && /wrath/i.test(safeId(candidate.target)) && safety.doNotClickWrathDuringUnsafeState !== false) {
      blockedReasons.push("wrath cookie click blocked by safety");
    }
    if (candidate.action === "prepare_ascension" && safety.doNotAscendAutomaticallyWithoutApproval !== false) {
      blockedReasons.push("ascension blocked by safety approval rule");
    }
    if (automation.autoPurchaseEnabled === false && isPurchaseLikeCandidate(candidate)) {
      blockedReasons.push("purchase execution blocked by autoPurchaseEnabled=false");
    }
    if (safeNonNegative(automation.decisionCooldown, 0) > 0 && isPurchaseLikeCandidate(candidate)) {
      blockedReasons.push("decision cooldown active");
      candidate.riskFlags.push(RISK_FLAGS.purchaseCooldown);
    }
    if (blockedReasons.length) {
      candidate.executable = false;
      candidate.blockedReason = blockedReasons.join("; ");
      candidate.riskFlags = unique(candidate.riskFlags.concat(RISK_FLAGS.automationSafetyBlock));
    } else {
      candidate.executable = true;
      candidate.blockedReason = null;
    }
  }

  function isPurchaseLikeCandidate(candidate) {
    if (!candidate) return false;
    if (["building", "upgrade", "chain"].includes(candidate.type)) return true;
    return ["buy_building", "buy_upgrade", "advance_chain", "buy_to_threshold", "bulk_buy", "purchase"].includes(candidate.action);
  }

  function ensureCandidateScoringFields(candidate) {
    [
      "cost", "timeToAfford", "timeToComplete", "directCpsGain", "effectiveCpsGain", "clickGain",
      "chainGain", "unlockGain", "achievementGain", "milkGain", "kittenGain", "shimmerEVGain",
      "comboEVGain", "wrinklerEVGain", "ascensionRouteGain", "strategicValue", "reservePenalty",
      "opportunityCost", "riskPenalty", "confidencePenalty", "paybackTime", "horizonNetValue",
      "roi", "score", "rawScore", "normalizedScore", "executionPriority"
    ].forEach((field) => {
      if (candidate[field] == null) candidate[field] = field === "paybackTime" ? Infinity : 0;
    });
    candidate.riskFlags = normalizeArray(candidate.riskFlags);
    candidate.reason = candidate.reason || "Candidate generated by math model.";
    candidate.confidence = candidate.confidence || "unknown";
    candidate.scoreBreakdown = candidate.scoreBreakdown || {};
  }

  function annotateReserveSemantics(candidate, modelState) {
    const reserveActions = [
      "wait_for_lucky_reserve",
      "wait_for_frenzy_lucky_reserve",
      "wait_for_combo_preparation",
      "wait_for_next_chain_upgrade",
      "reserve"
    ];
    candidate.isReserveRestoring = candidate.type === "wait" && (
      /reserve|combo-preparation|combo_preparation|next-chain|next_chain/i.test(candidate.id || "") ||
      reserveActions.includes(candidate.action)
    );
    candidate.isReserveConsuming = candidate.type === "building" ||
      candidate.action === "buy_upgrade" ||
      candidate.type === "chain" ||
      (candidate.action === "switch_dragon_aura" && safeNonNegative(candidate.cost, 0) > 0) ||
      (candidate.action === "take_stock_market_loan" && normalizeArray(candidate.riskFlags).includes(RISK_FLAGS.loanDebuffRisk)) ||
      candidate.action === "cast_spell" ||
      candidate.action === "sell_wizard_towers_for_dualcast" ||
      candidate.action === "sell_buildings_for_godzamok";
    candidate.reserveReason = modelState.bankReserveModel.reason;
    candidate.reserveTarget = modelState.bankReserveModel.softReserve;
  }

  function scoreProductionCandidate(candidate, normalized, modelState, config) {
    const horizon = modelState.ascensionModel.effectivePlanningHorizon || config.planningHorizonSeconds;
    const activeSeconds = Math.max(0, horizon - finiteOr(candidate.timeToComplete, horizon));
    const positive = {
      horizonIncomeGain: safeNonNegative(candidate.effectiveCpsGain, 0) * activeSeconds,
      terminalCpsValue: safeNonNegative(candidate.effectiveCpsGain, 0) * config.terminalCpsValueSeconds * modelState.ascensionModel.paybackCompressionFactor,
      chainGain: safeNonNegative(candidate.chainGain, 0),
      unlockGain: safeNonNegative(candidate.unlockGain, 0),
      achievementMilkValue: safeNonNegative(candidate.achievementGain, 0) + safeNonNegative(candidate.milkGain, 0) + safeNonNegative(candidate.kittenGain, 0),
      futureMarginalGainChange: safeNonNegative(candidate.futureMarginalGainChange, 0),
      shimmerEVChange: safeNonNegative(candidate.shimmerEVGain, 0),
      comboReadinessChange: safeNonNegative(candidate.comboEVGain, 0)
    };
    const negative = buildNegativeScoreComponents(candidate, modelState, config, activeSeconds);
    return buildTypedScoreResult(candidate, positive, negative, "production", normalized, modelState, config, "Production candidate scored from horizon income, terminal CpS, unlocks and reserve impact.");
  }

  function scoreUpgradeCandidate(candidate, normalized, modelState, config) {
    const horizon = modelState.ascensionModel.effectivePlanningHorizon || config.planningHorizonSeconds;
    const activeSeconds = Math.max(0, horizon - finiteOr(candidate.timeToComplete, horizon));
    const positive = {
      horizonIncomeGain: safeNonNegative(candidate.effectiveCpsGain, 0) * activeSeconds,
      terminalCpsValue: safeNonNegative(candidate.effectiveCpsGain, 0) * config.terminalCpsValueSeconds * modelState.ascensionModel.paybackCompressionFactor,
      clickGain: safeNonNegative(candidate.clickGain, 0),
      chainUnlockValue: safeNonNegative(candidate.chainGain, 0) + safeNonNegative(candidate.unlockGain, 0),
      achievementMilkValue: safeNonNegative(candidate.achievementGain, 0) + safeNonNegative(candidate.milkGain, 0) + safeNonNegative(candidate.kittenGain, 0),
      shimmerEVChange: safeNonNegative(candidate.shimmerEVGain, 0),
      comboEVChange: safeNonNegative(candidate.comboEVGain, 0),
      researchRouteGain: safeNonNegative(candidate.researchRouteGain, 0),
      seasonRouteGain: safeNonNegative(candidate.seasonRouteGain, 0),
      heavenlyRouteGain: safeNonNegative(candidate.heavenlyRouteGain, 0),
      futureMarginalGainChange: safeNonNegative(candidate.futureMarginalGainChange, 0)
    };
    const negative = buildNegativeScoreComponents(candidate, modelState, config, activeSeconds);
    return buildTypedScoreResult(candidate, positive, negative, "upgrade", normalized, modelState, config, "Upgrade candidate scored from registry effect model and route value.");
  }

  function scoreChainCandidate(candidate, normalized, modelState, config) {
    const positive = {
      completedChainValue: safeNonNegative(candidate.chainGain, 0),
      partialProgressValue: safeNonNegative(candidate.unlockGain, 0) * 0.5,
      intermediateProductionGain: safeNonNegative(candidate.effectiveCpsGain, 0) * config.terminalCpsValueSeconds,
      unlockDepthReductionValue: 1000 / Math.max(1, safeNonNegative(candidate.unlockDepth, 1)),
      targetUpgradeValue: safeNonNegative(candidate.strategicValue, 0),
      achievementMilkKittenValue: safeNonNegative(candidate.achievementGain, 0) + safeNonNegative(candidate.milkGain, 0) + safeNonNegative(candidate.kittenGain, 0)
    };
    const negative = buildNegativeScoreComponents(candidate, modelState, config, finiteOr(candidate.timeToComplete, config.planningHorizonSeconds));
    negative.totalWaitCost = modelState.economyModel.totalEffectiveLongIncome * Math.min(config.planningHorizonSeconds, finiteOr(candidate.timeToComplete, config.planningHorizonSeconds)) * 0.1;
    negative.chainRiskPenalty = normalizeArray(candidate.riskFlags).length * 100;
    return buildTypedScoreResult(candidate, positive, negative, "chain", normalized, modelState, config, "Chain candidate scored from target value, intermediate gains and unlock depth.");
  }

  function scoreWaitCandidate(candidate, normalized, modelState, config) {
    const waitTime = finiteOr(candidate.timeToComplete, config.planningHorizonSeconds);
    const expectedLuckyRecovery = candidate.isReserveRestoring ? modelState.bankReserveModel.luckyReserve.expectedLuckyLossAtEmptyBank * clamp01(candidate.recoveredReserve / Math.max(1, modelState.bankReserveModel.softReserve)) : 0;
    const expectedComboReadinessRecovery = candidate.isReserveRestoring ? safeNonNegative(candidate.recoveredReserve, 0) * 0.02 : 0;
    const safetyMarginValue = candidate.isReserveRestoring ? safeNonNegative(candidate.recoveredReserve, 0) * 0.01 : 0;
    const chainCompletionPotential = /chain|upgrade/i.test(candidate.id || "") ? safeNonNegative(candidate.strategicValue, 0) : 0;
    const positive = {
      targetValue: safeNonNegative(candidate.strategicValue, 0),
      reserveRecoveryValue: safeNonNegative(candidate.reserveRecoveryValue, 0),
      expectedLuckyRecovery,
      expectedComboReadinessRecovery,
      safetyMarginValue,
      chainCompletionPotential,
      timingAlignmentValue: modelState.buffModel.comboState.isComboActive ? modelState.buffModel.comboState.estimatedValue * 0.1 : 0
    };
    const bestSkippedGain = candidate.bestSkippedCandidate ? safeNonNegative(candidate.bestSkippedCandidate.horizonGain, 0) : 0;
    candidate.waitOpportunityCost = candidate.isReserveRestoring ? bestSkippedGain * Math.min(1, waitTime / Math.max(1, config.planningHorizonSeconds)) : bestSkippedGain * 0.1;
    const negative = {
      waitOpportunityCost: candidate.waitOpportunityCost,
      delayedPurchaseOpportunityCost: bestSkippedGain * 0.05,
      waitDurationOpportunityCost: candidate.isReserveRestoring ? 0 : modelState.economyModel.totalEffectiveLongIncome * Math.min(waitTime, config.planningHorizonSeconds) * 0.25,
      missedShimmerRisk: modelState.shimmerModel.goldenCookiesOnScreen > 0 ? modelState.economyModel.baseCps * 60 : 0,
      staleStateRisk: normalizeArray(modelState.riskFlags).includes(RISK_FLAGS.staleSnapshot) ? 1000 : 0,
      riskPenalty: normalizeArray(candidate.riskFlags).length * 100,
      confidencePenalty: calculateConfidencePenalty(candidate, modelState, config, sum(Object.values(positive)))
    };
    return buildTypedScoreResult(candidate, positive, negative, "wait", normalized, modelState, config, "Wait candidate scored as an active timing/reserve decision.");
  }

  function scoreComboCandidate(candidate, normalized, modelState, config) {
    const remainingWindow = modelState.buffModel.comboState.remainingWindow || 10;
    const positive = {
      expectedBurstCookies: safeNonNegative(candidate.comboEVGain, 0),
      clickMultiplierValue: safeNonNegative(candidate.clickGain, 0),
      cpsMultiplierValue: modelState.economyModel.baseCps * remainingWindow * Math.max(0, modelState.buffModel.buffMultipliers.cpsMultiplier - 1),
      remainingComboWindowValue: modelState.buffModel.comboState.isComboActive ? modelState.buffModel.comboState.estimatedValue : 0,
      godzamokGain: candidate.action === "sell_buildings_for_godzamok" ? safeNonNegative(candidate.comboEVGain, 0) : 0,
      spellValue: candidate.action === "cast_spell" ? safeNonNegative(candidate.comboEVGain, 0) : 0,
      harvestValue: candidate.action === "harvest_garden_target" ? safeNonNegative(candidate.comboEVGain, 0) : 0,
      loanValue: candidate.action === "take_stock_market_loan" ? safeNonNegative(candidate.comboEVGain, 0) : 0,
      bankProtectionValue: candidate.isReserveRestoring ? safeNonNegative(candidate.reserveRecoveryValue, 0) : 0
    };
    const negative = {
      setupCost: safeNonNegative(candidate.cost, 0),
      recoveryCost: candidate.action === "sell_buildings_for_godzamok" ? safeNonNegative(getPath(candidate, ["target", "buyBackCost"]), 0) : 0,
      longTermDamageCost: candidate.action === "sell_buildings_for_godzamok" ? safeNonNegative(getPath(candidate, ["target", "cpsLost"]), 0) * 300 : 0,
      executionRiskPenalty: normalizeArray(candidate.riskFlags).length * modelState.economyModel.baseCps * 30,
      confidencePenalty: calculateConfidencePenalty(candidate, modelState, config, sum(Object.values(positive)))
    };
    return buildTypedScoreResult(candidate, positive, negative, "combo", normalized, modelState, config, "Combo candidate scored from burst value, setup cost and execution risk.");
  }

  function scoreUnsafeOrUnknownCandidate(candidate, normalized, modelState, config) {
    const positive = {
      diagnosticPotentialScore: safeNonNegative(candidate.strategicValue, 0) + safeNonNegative(candidate.comboEVGain, 0) + safeNonNegative(candidate.chainGain, 0)
    };
    const negative = {
      blockedDiagnosticPenalty: Math.max(1, positive.diagnosticPotentialScore),
      confidencePenalty: Math.max(1, positive.diagnosticPotentialScore) * (1 - confidenceWeight(candidate.confidence))
    };
    const result = buildTypedScoreResult(candidate, positive, negative, "diagnostic", normalized, modelState, config, "Unsafe or unknown candidate kept for diagnostics but excluded from executable bestCandidate.");
    result.executable = false;
    result.blockedReason = candidate.blockedReason || `${candidate.confidence} candidate is diagnostic only`;
    result.riskFlags = unique(normalizeArray(result.riskFlags).concat(candidate.confidence === "unknown" ? RISK_FLAGS.unknownUpgradeEffect : RISK_FLAGS.automationSafetyBlock));
    return result;
  }

  function buildNegativeScoreComponents(candidate, modelState, config, activeSeconds) {
    const baseMagnitude = safeNonNegative(candidate.cost, 0) + safeNonNegative(candidate.strategicValue, 0) + safeNonNegative(candidate.effectiveCpsGain, 0) * Math.max(1, activeSeconds);
    return {
      priceCost: safeNonNegative(candidate.cost, 0),
      reservePenalty: safeNonNegative(candidate.reservePenalty, 0),
      opportunityCost: estimateOpportunityCost(candidate, modelState, activeSeconds),
      riskPenalty: normalizeArray(candidate.riskFlags).length * baseMagnitude * config.riskPenaltyRatio,
      confidencePenalty: calculateConfidencePenalty(candidate, modelState, config, baseMagnitude),
      ascensionHorizonCompression: (1 - modelState.ascensionModel.paybackCompressionFactor) * safeNonNegative(candidate.paybackTime, 0) *
        (safeNonNegative(candidate.paybackTime, 0) > safeNonNegative(modelState.ascensionModel.effectivePlanningHorizon, config.planningHorizonSeconds)
          ? Math.pow(Math.max(1, safeNonNegative(candidate.cost, 0)), 0.85) * 10
          : 1)
    };
  }

  function calculateConfidencePenalty(candidate, modelState, config, magnitude) {
    return (1 - confidenceWeight(candidate.confidence)) * Math.max(1, safeNonNegative(magnitude, 1)) * config.confidencePenaltyRatio;
  }

  function buildTypedScoreResult(candidate, positive, negative, scoreType, normalized, modelState, config, reason) {
    const rawScore = sum(Object.values(positive)) - sum(Object.values(negative));
    const normalizedScore = rawScore / Math.pow(Math.max(1, safeNonNegative(candidate.cost, 0)), scoreType === "wait" || scoreType === "combo" ? 0.35 : 0.85);
    const executionPriority = getExecutionPriority(candidate, normalized);
    const confidencePenalty = safeNonNegative(negative.confidencePenalty, 0);
    const riskPenalty = safeNonNegative(negative.riskPenalty, 0) + safeNonNegative(negative.executionRiskPenalty, 0) + safeNonNegative(negative.chainRiskPenalty, 0);
    return {
      rawScore,
      normalizedScore,
      executionPriority,
      score: normalizedScore,
      horizonNetValue: rawScore,
      roi: safeNonNegative(candidate.cost, 0) > 0 ? rawScore / Math.max(1, candidate.cost) : rawScore,
      opportunityCost: safeNonNegative(negative.opportunityCost, 0) + safeNonNegative(negative.waitOpportunityCost, 0) + safeNonNegative(negative.delayedPurchaseOpportunityCost, 0),
      riskPenalty,
      confidencePenalty,
      scoreBreakdown: {
        scoreType,
        positive,
        negative,
        rawScore,
        normalizedScore,
        executionPriority
      },
      executable: candidate.executable !== false,
      blockedReason: candidate.blockedReason || null,
      reason,
      riskFlags: candidate.riskFlags,
      confidence: candidate.confidence
    };
  }

  function applyScoreResult(candidate, result, normalized) {
    candidate.rawScore = result.rawScore;
    candidate.normalizedScore = result.normalizedScore;
    candidate.executionPriority = result.executionPriority;
    candidate.score = result.score;
    candidate.horizonNetValue = result.horizonNetValue;
    candidate.roi = result.roi;
    candidate.opportunityCost = result.opportunityCost;
    candidate.riskPenalty = result.riskPenalty;
    candidate.confidencePenalty = result.confidencePenalty;
    candidate.scoreBreakdown = result.scoreBreakdown;
    candidate.executable = result.executable;
    candidate.blockedReason = result.blockedReason;
    candidate.riskFlags = unique(result.riskFlags || candidate.riskFlags);
    candidate.confidence = result.confidence || candidate.confidence;
  }

  function getExecutionPriority(candidate, normalized) {
    const mode = String(getPath(normalized.states, ["automationState", "mode"]) || "active");
    const isReserve = candidate.isReserveRestoring || /reserve/i.test(candidate.id || "");
    const isSafeShimmer = candidate.action === "click_shimmer" && !normalizeArray(candidate.riskFlags).includes(RISK_FLAGS.wrathCookieRisk);
    const quickPayback = safeNonNegative(candidate.paybackTime, Infinity) <= 60;
    if (mode === "idle") {
      if (isReserve && candidate.breaksHardReserve !== true) return 1;
      if (candidate.type === "building") return 2;
      if (candidate.type === "chain") return 3;
      if (candidate.type === "upgrade") return 4;
      if (isSafeShimmer) return 5;
      return 9;
    }
    if (mode === "combo") {
      if (candidate.type === "combo") return 1;
      if (candidate.type === "upgrade" && /click|global_cps_multiplier/i.test(candidate.effectType || "")) return 2;
      if (candidate.type === "upgrade") return 3;
      if (isReserve) return 4;
      if (candidate.type === "building") return 5;
      return 9;
    }
    if (mode === "ascension_push") {
      if (quickPayback) return 1;
      if (candidate.achievementGain > 0 || candidate.milkGain > 0) return 2;
      if (candidate.type === "combo") return 3;
      if (candidate.ascensionRouteGain > 0 || candidate.heavenlyRouteGain > 0) return 4;
      if (candidate.horizonNetValue > 0) return 5;
      return 9;
    }
    if (mode === "manual_override") {
      if (candidate.manualTarget) return 1;
      if (candidate.whitelisted) return 2;
      return 3;
    }
    if (isSafeShimmer) return 1;
    if (candidate.type === "combo") return 2;
    if (candidate.type === "building") return 3;
    if (candidate.type === "chain") return 4;
    if (isReserve) return 5;
    if (candidate.type === "wait") return 5;
    if (candidate.type === "upgrade") return 6;
    return 9;
  }

  function selectExecutableCandidates(candidates) {
    return normalizeArray(candidates).filter((candidate) => candidate.executable !== false && candidate.confidence !== "unsafe" && candidate.confidence !== "unknown");
  }

  function buildFallbackCandidate(candidates, modelState) {
    const reserve = normalizeArray(candidates).find((candidate) => candidate.isReserveRestoring && candidate.executable !== false);
    if (reserve) return reserve;
    const wait = normalizeArray(candidates).find((candidate) => candidate.type === "wait" && candidate.executable !== false);
    if (wait) return wait;
    return {
      type: "observe",
      id: "observe:no-executable-candidate",
      action: "observe",
      executable: true,
      blockedReason: null,
      confidence: "high",
      reason: "No executable candidate survived safety, confidence and reserve filters.",
      riskFlags: [RISK_FLAGS.automationSafetyBlock],
      score: -Infinity,
      normalizedScore: -Infinity,
      executionPriority: 99
    };
  }

  function findBestAffordableProductionCandidate(buildingCandidates, modelState) {
    return normalizeArray(buildingCandidates)
      .filter((candidate) => candidate.type === "building" && safeNonNegative(candidate.cost, Infinity) <= modelState.economyModel.bank)
      .sort((left, right) => (safeNonNegative(right.effectiveCpsGain, 0) / Math.max(1, right.cost)) - (safeNonNegative(left.effectiveCpsGain, 0) / Math.max(1, left.cost)))[0] || null;
  }

  function runShortHorizonSearch(normalized, modelState, candidateState, config, diagnostics) {
    const rootState = modelState.rootSimulatedState || createCompactSimulatedState(normalized, modelState);
    const rootModel = deriveModelsForSimulatedState(rootState, modelState);
    const initial = createSearchNode(rootState, rootModel, [], 0, 0, 0, [], 0, "Initial modeled state.", modelState);
    let beam = [initial];
    let expandedNodeCount = 0;
    let truncated = false;
    const pathAudits = [];
    const perDepthCandidateSummaries = [];
    const rootCandidates = truncateCandidatesForMode(candidateState.allCandidates, normalized.states.automationState.mode || "active", config);
    const rootCandidateSummary = summarizeCandidateList(rootCandidates);
    for (let depth = 0; depth < config.searchDepth; depth += 1) {
      const nextBeam = [];
      beam.forEach((node, nodeIndex) => {
        const source = depth === 0 ? "root_candidates" : "rederived_from_simulated_node";
        const rawNodeCandidates = depth === 0
          ? rootCandidates
          : rederiveCandidatesForSimulatedNode(node, normalized, modelState, config);
        const nodeCandidates = depth === 0
          ? rootCandidates
          : truncateCandidatesForMode(rawNodeCandidates, normalized.states.automationState.mode || "active", config);
        perDepthCandidateSummaries.push({
          depth,
          nodeIndex,
          candidateIds: nodeCandidates.map((candidate) => candidate.id),
          source,
          candidates: summarizeCandidateList(nodeCandidates),
          rawCandidateIds: rawNodeCandidates.map((candidate) => candidate.id),
          simulatedStateSummary: summarizeSimulatedState(node.simulatedState)
        });
        if (nodeCandidates.length >= 24) truncated = true;
        nodeCandidates.forEach((candidate) => {
          if (candidate.executable === false) return;
          expandedNodeCount += 1;
          const transition = simulateCandidateTransition(node.simulatedState, candidate, modelState);
          const afterModel = transition.afterModel;
          const child = transitionSearchNode(node, candidate, transition.simulatedState, afterModel, transition.transitionResult, modelState, config);
          pathAudits.push({
            action: candidate.id,
            depth,
            nodeIndex,
            source,
            rederivedFromSimulatedNode: source === "rederived_from_simulated_node",
            before: transition.transitionResult.beforeSummary,
            after: transition.transitionResult.afterSummary,
            diff: transition.transitionResult,
            scoreBefore: node.score,
            scoreAfter: child.score,
            cumulativeScore: child.score,
            riskFlags: transition.transitionResult.riskFlags,
            explanation: transition.transitionResult.explanation
          });
          nextBeam.push(child);
        });
      });
      beam = nextBeam.sort((a, b) => b.score - a.score).slice(0, config.beamWidth);
      if (!beam.length) break;
    }
    const bestPath = beam[0] || initial;
    const firstAction = bestPath.path[0] || null;
    return {
      algorithm: "beam_search_rederived",
      depth: config.searchDepth,
      beamWidth: config.beamWidth,
      expandedNodeCount,
      truncated,
      truncationReason: truncated ? "mode_specific_candidate_cap" : null,
      bestPath,
      bestCandidate: firstAction,
      pathAudits,
      rootCandidateSummary,
      perDepthCandidateSummaries,
      finalNodeSummary: bestPath.modelSummary,
      paths: beam,
      explanation: firstAction
        ? `Rederived beam search selected first action ${firstAction.id} from best modeled path.`
        : "No executable candidate survived safety and confidence filters.",
      confidence: firstAction ? firstAction.confidence : "unknown",
      riskFlags: firstAction ? firstAction.riskFlags : [RISK_FLAGS.automationSafetyBlock]
    };
  }

  function createSearchNode(simulatedState, derivedModel, path, elapsedTime, cumulativeCost, cumulativeGain, risks, score, explanation, modelState) {
    const reserveSatisfied = simulatedState.bank >= modelState.bankReserveModel.softReserve;
    return {
      simulatedState,
      modelSummary: {
        cookies: simulatedState.cookies,
        bank: simulatedState.bank,
        baseCps: derivedModel.baseCps,
        liveCps: derivedModel.liveCps,
        reserveSatisfied,
        ownedUpgradeCount: derivedModel.ownedUpgradeKeys.size,
        visibleUpgradeCount: derivedModel.visibleUpgradeKeys.size,
        achievementCount: derivedModel.normalAchievementCount,
        milk: derivedModel.milk,
        kittenMultiplier: derivedModel.kittenMultiplier,
        comboReadiness: derivedModel.comboReadiness,
        ascensionPressure: modelState.ascensionModel.ascensionPressure
      },
      path,
      elapsedTime,
      cookies: simulatedState.cookies,
      bank: simulatedState.bank,
      baseCps: derivedModel.baseCps,
      liveCps: derivedModel.liveCps,
      reserveStatus: {
        hardReserve: modelState.bankReserveModel.hardReserve,
        softReserve: modelState.bankReserveModel.softReserve,
        reserveSatisfied
      },
      ownedUpgradeKeys: new Set(derivedModel.ownedUpgradeKeys),
      visibleUpgradeKeys: new Set(derivedModel.visibleUpgradeKeys),
      buildingCounts: derivedModel.buildingCounts.slice(),
      achievementCount: derivedModel.normalAchievementCount,
      milk: derivedModel.milk,
      kittenMultiplier: derivedModel.kittenMultiplier,
      comboReadiness: derivedModel.comboReadiness,
      ascensionPressure: modelState.ascensionModel.ascensionPressure,
      cumulativeCost,
      cumulativeGain,
      cumulativeRisk: normalizeArray(risks).length,
      confidence: aggregateConfidence(path.map((candidate) => candidate.confidence).concat("high")),
      activeRisks: unique(risks),
      score,
      explanation
    };
  }

  function transitionSearchNode(node, candidate, nextState, afterModel, transitionResult, modelState, config) {
    const elapsed = Math.max(0, safeNonNegative(transitionResult.elapsedTime, 0));
    const cumulativeCost = node.cumulativeCost + safeNonNegative(transitionResult.cost, 0);
    const cumulativeGain = node.cumulativeGain + safeNonNegative(candidate.horizonNetValue, 0) + safeNonNegative(transitionResult.effectiveCpsGain, 0) * config.terminalCpsValueSeconds;
    const activeRisks = unique(node.activeRisks.concat(candidate.riskFlags, transitionResult.riskFlags));
    const finalCookiesValue = nextState.bank;
    const projectedIncome = afterModel.baseCps * Math.max(0, config.planningHorizonSeconds - node.elapsedTime - elapsed);
    const terminalBaseCpsValue = afterModel.baseCps * config.terminalCpsValueSeconds;
    const reserveSatisfactionValue = nextState.bank >= modelState.bankReserveModel.softReserve ? modelState.economyModel.baseCps * 120 : -modelState.economyModel.baseCps * 240;
    const chainCompletionValue = transitionResult.chainUnlocks.length * modelState.economyModel.baseCps * 120;
    const achievementValue = transitionResult.achievementGain + transitionResult.milkGain + transitionResult.kittenGain;
    const comboReadinessValue = transitionResult.comboReadinessChange * modelState.economyModel.baseCps * 120;
    const ascensionRouteValue = transitionResult.ascensionRouteChange;
    const riskPenalty = activeRisks.length * modelState.economyModel.baseCps * 30;
    const confidencePenalty = (1 - confidenceWeight(candidate.confidence)) * Math.abs(candidate.horizonNetValue || candidate.score || 0);
    const score = finalCookiesValue + projectedIncome + terminalBaseCpsValue + reserveSatisfactionValue + chainCompletionValue + achievementValue + comboReadinessValue + ascensionRouteValue - cumulativeCost - riskPenalty - confidencePenalty;
    return createSearchNode(
      nextState,
      afterModel,
      node.path.concat(candidate),
      node.elapsedTime + elapsed,
      cumulativeCost,
      cumulativeGain,
      activeRisks,
      score,
      `Applied ${candidate.id}: ${transitionResult.explanation}`,
      modelState
    );
  }

  function rederiveCandidatesForSimulatedNode(node, normalized, modelState, config) {
    const candidates = [];
    const state = node.simulatedState;
    for (let id = 0; id < config.buildingSlotCount; id += 1) {
      const currentPrice = safeNonNegative(state.buildingPrices[id], 0);
      [1, 10].forEach((amount) => {
        const cost = calculateBuildingBulkCost(currentPrice, amount, BUILDING_PRICE_GROWTH);
        if (cost.cost <= state.bank || amount === 1) {
          const action = { action: "buy_building", buildingId: id, buyAmount: amount, cost: cost.cost, target: { buildingId: id, buyAmount: amount, name: BUILDING_NAMES[id] } };
          const transition = simulateCandidateTransition(state, action, modelState).transitionResult;
          const gain = transitionToBuildingGain(transition, id, amount);
          const candidate = createBuildingCandidate(state, id, amount, amount === 1 ? "buy1" : `buy${amount}`, cost, modelState, `Rederived node candidate: buy ${amount} ${BUILDING_NAMES[id]}.`);
          candidate.rederivedAtNode = true;
          candidate.simulatedBuildingCounts = state.buildingCounts.slice();
          candidate.reason = `${candidate.reason} Simulated ${BUILDING_NAMES[id]} count before action is ${safeNonNegative(state.buildingCounts[id], 0)}.`;
          candidates.push(candidate);
        }
      });
    }
    Array.from(state.visibleUpgradeKeys || []).forEach((key) => {
      if (state.ownedUpgradeKeys.has(key)) return;
      const catalogUpgrade = findSimulatedUpgradeByKey(state, key, modelState);
      const targetId = catalogUpgrade && catalogUpgrade.id != null ? catalogUpgrade.id : key;
      const targetName = catalogUpgrade && catalogUpgrade.name ? catalogUpgrade.name : key;
      const targetCost = catalogUpgrade ? safeNonNegative(catalogUpgrade.price, 0) : Math.min(state.bank, modelState.economyModel.baseCps * 120);
      candidates.push({
        type: "upgrade",
        id: `upgrade:${targetId}`,
        action: "buy_upgrade",
        target: { id: targetId, name: targetName, state: "visible_affordable" },
        cost: targetCost,
        directCpsGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.directCpsGain, 0) : modelState.economyModel.baseCps * 0.02,
        effectiveCpsGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.effectiveCpsGain, 0) : modelState.economyModel.baseCps * 0.02,
        clickGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.clickGain, 0) : 0,
        chainGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.chainCpsGain, 0) : 0,
        unlockGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "unlockGain"]), 0) : 0,
        achievementGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "achievementGain"]), 0) : 0,
        milkGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "milkGain"]), 0) : 0,
        kittenGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "kittenGain"]), 0) : 0,
        shimmerEVGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.shimmerEVGain, 0) : 0,
        comboEVGain: catalogUpgrade ? safeNonNegative(catalogUpgrade.comboEVGain, 0) : 0,
        wrinklerEVGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "wrinklerEVGain"]), 0) : 0,
        ascensionRouteGain: catalogUpgrade ? safeNonNegative(getPath(catalogUpgrade, ["gainBreakdown", "ascensionRouteGain"]), 0) : 0,
        strategicValue: catalogUpgrade ? safeNonNegative(catalogUpgrade.strategicValue, 0) : modelState.economyModel.baseCps * 120,
        effectType: catalogUpgrade ? catalogUpgrade.effectType : "global_cps_multiplier",
        effectModel: catalogUpgrade ? catalogUpgrade.effectModel : { effectType: "global_cps_multiplier", multiplier: 1.02 },
        gainBreakdown: catalogUpgrade ? catalogUpgrade.gainBreakdown : {},
        timeToAfford: 0,
        timeToComplete: 0,
        paybackTime: catalogUpgrade && safeNonNegative(catalogUpgrade.directCpsGain, 0) > 0 ? targetCost / catalogUpgrade.directCpsGain : 60,
        confidence: catalogUpgrade ? catalogUpgrade.confidence : "heuristic",
        reason: `Rederived visible upgrade candidate from simulated node with building 0 count ${safeNonNegative(state.buildingCounts[0], 0)}.`,
        riskFlags: [],
        executable: true,
        rederivedAtNode: true,
        simulatedBuildingCounts: state.buildingCounts.slice(),
        scoreBreakdown: {}
      });
    });
    if (state.thresholdHistory && state.thresholdHistory.length) {
      candidates.push({
        type: "upgrade",
        id: `upgrade:threshold-unlocked:${state.thresholdHistory.length}`,
        action: "buy_upgrade",
        target: { id: `threshold-unlocked:${state.thresholdHistory.length}`, name: "Threshold unlocked upgrade", state: "visible_affordable" },
        cost: Math.min(state.bank, modelState.economyModel.baseCps * 60),
        directCpsGain: modelState.economyModel.baseCps * 0.05,
        effectiveCpsGain: modelState.economyModel.baseCps * 0.05,
        clickGain: 0,
        chainGain: modelState.economyModel.baseCps * 300,
        unlockGain: modelState.economyModel.baseCps * 300,
        achievementGain: 0,
        milkGain: 0,
        kittenGain: 0,
        shimmerEVGain: 0,
        comboEVGain: 0,
        wrinklerEVGain: 0,
        ascensionRouteGain: 0,
        strategicValue: modelState.economyModel.baseCps * 300,
        effectType: "building_tier_multiplier",
        effectModel: { effectType: "building_tier_multiplier", multiplier: 1.05 },
        timeToAfford: 0,
        timeToComplete: 0,
        paybackTime: 60,
        confidence: "parsed",
        reason: "Rederived upgrade unlocked by previous building threshold action.",
        riskFlags: [],
        executable: true,
        scoreBreakdown: {}
      });
    }
    const nodeReserveShortfall = Math.max(0, modelState.bankReserveModel.softReserve - state.bank);
    if (nodeReserveShortfall > 0) {
      const wait = createWaitCandidate("wait:node-reserve", "wait_for_lucky_reserve", nodeReserveShortfall, 60, modelState.bankReserveModel.luckyReserve.expectedLuckyLossAtEmptyBank, "Rederived wait candidate for reserve satisfaction.", modelState.bankReserveModel.confidence, []);
      candidates.push(wait);
    }
    candidates.forEach((candidate) => {
      candidate.bestSkippedCandidate = null;
      applyCandidateScoring(candidate, normalized, modelState, config);
      applyAutomationSafety(candidate, normalized, config);
    });
    return candidates;
  }

  function truncateCandidatesForMode(candidates, mode, config) {
    const list = normalizeArray(candidates).filter((candidate) => candidate.executable !== false).sort(compareCandidates);
    const byType = (type) => list.filter((candidate) => candidate.type === type);
    const byAction = (pattern) => list.filter((candidate) => pattern.test(candidate.action || candidate.id || ""));
    const take = (items, count) => items.slice(0, count);
    let selected;
    if (mode === "combo") {
      selected = take(byType("combo"), 8)
        .concat(take(byType("upgrade"), 4), take(byAction(/godzamok/), 4), take(byAction(/spell|fthof/), 2), take(byType("wait"), 2));
    } else if (mode === "ascension_push") {
      selected = take(list.filter((candidate) => safeNonNegative(candidate.paybackTime, Infinity) <= 120), 8)
        .concat(take(list.filter((candidate) => candidate.achievementGain > 0 || candidate.milkGain > 0), 6), take(list.filter((candidate) => candidate.ascensionRouteGain > 0 || candidate.heavenlyRouteGain > 0), 6), take(byType("combo"), 4), take(byType("wait"), 4));
    } else if (mode === "idle") {
      selected = take(byType("building"), 10)
        .concat(take(byType("chain"), 8), take(byType("wait"), 6), take(byAction(/shimmer/), 2));
    } else {
      selected = take(byType("building"), 8)
        .concat(take(byType("upgrade"), 8), take(byType("chain"), 6), take(byType("wait"), 4), take(byAction(/reserve/), 2));
    }
    return uniqueObjectsById(selected).slice(0, 24);
  }

  function summarizeCandidateList(candidates) {
    return normalizeArray(candidates).map((candidate) => ({
      id: candidate.id,
      type: candidate.type,
      action: candidate.action,
      candidateKind: candidate.candidateKind || null,
      buildingId: candidate.buildingId == null ? getPath(candidate, ["target", "buildingId"]) : candidate.buildingId,
      buyAmount: candidate.buyAmount == null ? getPath(candidate, ["target", "buyAmount"]) : candidate.buyAmount,
      cost: candidate.cost,
      target: candidate.target || null,
      rederivedAtNode: candidate.rederivedAtNode === true,
      simulatedBuildingCounts: candidate.simulatedBuildingCounts || null,
      reason: candidate.reason,
      score: candidate.score,
      normalizedScore: candidate.normalizedScore,
      executionPriority: candidate.executionPriority,
      confidence: candidate.confidence
    }));
  }

  function normalizeBuff(buff, index) {
    const name = String(buff.name || buff.id || `buff:${index}`);
    const inferred = inferBuffFromName(name, buff);
    const multiplier = numberOrNull(buff.multiplier) == null ? inferred.multiplier : safeNumber(buff.multiplier, inferred.multiplier);
    const type = buff.type || inferred.type;
    const affects = normalizeArray(buff.affects).length ? normalizeArray(buff.affects).map(String) : inferred.affects;
    const remainingTime = safeNonNegative(buff.remainingTime, safeNonNegative(buff.duration, 0));
    const isNegative = buff.isNegative === true || inferred.isNegative || multiplier < 1;
    const isPositive = buff.isPositive === true || (!isNegative && multiplier >= 1);
    const confidence = numberOrNull(buff.multiplier) == null ? inferred.confidence : "high";
    return {
      name,
      type,
      multiplier,
      startTime: safeNonNegative(buff.startTime, null),
      duration: safeNonNegative(buff.duration, remainingTime),
      remainingTime,
      affects,
      source: buff.source || inferred.source,
      isPositive,
      isNegative,
      confidence,
      riskFlags: confidence === "unknown" ? [RISK_FLAGS.missingGain] : []
    };
  }

  function inferBuffFromName(name, buff) {
    const lower = name.toLowerCase();
    if (lower.includes("click frenzy")) return { type: "click", multiplier: 777, affects: ["click"], source: "golden_cookie", isNegative: false, confidence: "heuristic" };
    if (lower.includes("dragonflight")) return { type: "click", multiplier: 1111, affects: ["click"], source: "dragon", isNegative: false, confidence: "heuristic" };
    if (lower.includes("elder frenzy")) return { type: "cps", multiplier: 666, affects: ["cps"], source: "wrath_cookie", isNegative: false, confidence: "heuristic" };
    if (lower.includes("dragon harvest")) return { type: "cps", multiplier: 15, affects: ["cps"], source: "dragon", isNegative: false, confidence: "heuristic" };
    if (lower.includes("building special")) return { type: "building", multiplier: 10, affects: ["building", "cps"], source: "golden_cookie", isNegative: false, confidence: "heuristic" };
    if (lower.includes("frenzy")) return { type: "cps", multiplier: 7, affects: ["cps"], source: "golden_cookie", isNegative: false, confidence: "heuristic" };
    if (lower.includes("clot")) return { type: "negative", multiplier: 0.5, affects: ["cps"], source: "wrath_cookie", isNegative: true, confidence: "heuristic" };
    if (lower.includes("cursed finger")) return { type: "combo", multiplier: 0, affects: ["cps", "click"], source: "wrath_cookie", isNegative: true, confidence: "heuristic" };
    if (lower.includes("everything must go")) return { type: "special", multiplier: 0.95, affects: ["price"], source: "season", isNegative: false, confidence: "heuristic" };
    if (lower.includes("loan") && lower.includes("debuff")) return { type: "negative", multiplier: 0.8, affects: ["cps"], source: "stock_market", isNegative: true, confidence: "heuristic" };
    if (lower.includes("loan")) return { type: "cps", multiplier: 1.2, affects: ["cps"], source: "stock_market", isNegative: false, confidence: "heuristic" };
    if (lower.includes("godzamok")) return { type: "click", multiplier: safeNumber(buff.multiplier, 1), affects: ["click"], source: "pantheon", isNegative: false, confidence: "parsed" };
    return { type: buff.type || "special", multiplier: 1, affects: normalizeArray(buff.affects), source: buff.source || "unknown", isNegative: false, confidence: "unknown" };
  }

  function buildIncomeProjectionSegments(baseCps, clickRate, buffs, horizon) {
    const breakpoints = unique([0, horizon].concat(buffs.map((buff) => safeNonNegative(buff.remainingTime, 0)).filter((time) => time > 0 && time < horizon)))
      .sort((a, b) => a - b);
    const segments = [];
    for (let i = 0; i < breakpoints.length - 1; i += 1) {
      const startOffset = breakpoints[i];
      const endOffset = breakpoints[i + 1];
      const midpoint = (startOffset + endOffset) / 2;
      const activeBuffs = buffs.filter((buff) => buff.remainingTime > midpoint);
      const cpsMultiplier = multiplyBuffs(activeBuffs.filter((buff) => buff.affects.includes("cps") || buff.affects.includes("building")));
      const clickMultiplier = multiplyBuffs(activeBuffs.filter((buff) => buff.affects.includes("click")));
      const cpsRate = Math.max(0, baseCps * cpsMultiplier);
      const clickSegmentRate = Math.max(0, clickRate * clickMultiplier);
      segments.push({
        startOffset,
        endOffset,
        cpsRate,
        clickRate: clickSegmentRate,
        totalRate: cpsRate + clickSegmentRate,
        activeBuffs: activeBuffs.map((buff) => buff.name),
        source: activeBuffs.length ? "buff_segment" : "base_segment",
        confidence: aggregateConfidence(activeBuffs.map((buff) => buff.confidence).concat("high"))
      });
    }
    return segments.length ? segments : [{
      startOffset: 0,
      endOffset: horizon,
      cpsRate: baseCps,
      clickRate,
      totalRate: baseCps + clickRate,
      activeBuffs: [],
      source: "base_segment",
      confidence: "high"
    }];
  }

  function calculateBuildingBulkCost(currentPrice, amount, growth) {
    if (!Number.isFinite(currentPrice) || currentPrice < 0 || !Number.isFinite(amount) || amount <= 0) {
      return { cost: Infinity, amount: 0, confidence: "unsafe", riskFlags: [RISK_FLAGS.invalidCost] };
    }
    let cost = 0;
    let price = currentPrice;
    for (let i = 0; i < amount; i += 1) {
      cost += price;
      price *= growth;
    }
    return { cost, amount, confidence: "high", riskFlags: [] };
  }

  function calculateBuyMaxCost(currentPrice, bank, growth, maxSteps) {
    if (!Number.isFinite(currentPrice) || currentPrice <= 0 || !Number.isFinite(bank) || bank <= 0) {
      return { cost: 0, amount: 0, confidence: "unsafe", riskFlags: [RISK_FLAGS.invalidCost] };
    }
    let amount = 0;
    let cost = 0;
    let price = currentPrice;
    while (amount < maxSteps && cost + price <= bank) {
      cost += price;
      amount += 1;
      price *= growth;
    }
    return { cost, amount, confidence: "high", riskFlags: amount >= maxSteps ? ["buy_max_simulation_capped"] : [] };
  }

  function simulateBuildingBulkGain(buildingId, amount, counts, levels, economyModel, achievementMilkModel, priceModel) {
    const safeAmount = Math.max(0, Math.floor(safeNumber(amount, 0)));
    const currentCount = safeNonNegative(counts[buildingId], 0);
    const level = safeNonNegative(levels[buildingId], 0);
    const baseGainPerBuilding = BASE_BUILDING_CPS[buildingId] * (1 + level * 0.01);
    const currentTotalNaked = sum(counts.map((count, id) => safeNonNegative(count, 0) * BASE_BUILDING_CPS[id] * (1 + safeNonNegative(levels[id], 0) * 0.01)));
    const effectiveMultiplier = currentTotalNaked > 0 ? economyModel.baseCps / currentTotalNaked : 1;
    const directCpsGain = baseGainPerBuilding * safeAmount;
    const effectiveCpsGain = directCpsGain * Math.max(1, effectiveMultiplier);
    const crossedThreshold = STANDARD_BUILDING_THRESHOLDS.find((threshold) => currentCount < threshold && currentCount + safeAmount >= threshold);
    const achievementMilkGain = crossedThreshold ? achievementMilkModel.marginalCpsGainFromOneAchievement * 0.5 : 0;
    const milkGain = crossedThreshold ? achievementMilkModel.milkGainFromNewAchievement : 0;
    const kittenGain = crossedThreshold ? achievementMilkModel.marginalCpsGainFromOneAchievement : 0;
    const upgradeUnlockGain = crossedThreshold ? effectiveCpsGain * 2 : 0;
    const chainUnlockGain = crossedThreshold ? upgradeUnlockGain + achievementMilkGain : 0;
    const buildingSpecialValueGain = effectiveCpsGain * 60 * Math.sqrt(Math.max(1, currentCount + safeAmount));
    const godzamokFuelGain = safeAmount * Math.max(0, economyModel.cookiesPerClick || 0) * 0.01 * 10;
    const minigameCountGain = [2, 5, 6, 7].includes(buildingId) && currentCount < 1 && currentCount + safeAmount >= 1 ? economyModel.baseCps * 300 : 0;
    const totalModeledGain = effectiveCpsGain * 3600 + achievementMilkGain + kittenGain + upgradeUnlockGain + chainUnlockGain + buildingSpecialValueGain + godzamokFuelGain + minigameCountGain;
    return {
      buildingId,
      buyAmount: safeAmount,
      directCpsGain,
      effectiveCpsGain,
      achievementMilkGain,
      milkGain,
      kittenGain,
      upgradeUnlockGain,
      chainUnlockGain,
      buildingSpecialValueGain,
      godzamokFuelGain,
      minigameCountGain,
      totalModeledGain,
      unlocks: crossedThreshold ? [`threshold:${crossedThreshold}`] : [],
      confidence: safeAmount > 0 ? "heuristic" : "unknown",
      riskFlags: safeAmount <= 0 ? [RISK_FLAGS.invalidCost] : []
    };
  }

  function buildNextBuildingThresholds(buildingId, currentCount, priceModel, achievementMilkModel, config) {
    return STANDARD_BUILDING_THRESHOLDS
      .filter((target) => target > currentCount)
      .slice(0, 3)
      .map((targetCount) => {
        const missingCount = targetCount - currentCount;
        const estimatedCost = calculateBuildingBulkCost(priceModel.realBuildingCost[buildingId], missingCount, BUILDING_PRICE_GROWTH).cost;
        const achievementGain = achievementMilkModel.marginalCpsGainFromOneAchievement;
        const milkGain = achievementMilkModel.milkGainFromNewAchievement;
        const kittenGain = achievementMilkModel.marginalCpsGainFromOneAchievement;
        const upgradeGain = missingCount <= 25 ? achievementGain * 3 : achievementGain;
        const strategicValue = achievementGain + kittenGain + upgradeGain + missingCount * 10;
        return {
          buildingId,
          currentCount,
          targetCount,
          missingCount,
          estimatedCost,
          unlocks: [
            "building_tier_upgrade",
            "building_achievement",
            "grandma_type_upgrade",
            "synergy_upgrade",
            "fortune_upgrade",
            "minigame_related_count",
            "building_special_strength",
            "godzamok_fuel"
          ],
          achievementGain,
          milkGain,
          kittenGain,
          upgradeGain,
          strategicValue,
          reason: `${BUILDING_NAMES[buildingId]} is ${missingCount} away from threshold ${targetCount}.`,
          confidence: "heuristic",
          riskFlags: estimatedCost === Infinity ? [RISK_FLAGS.invalidCost] : []
        };
      });
  }

  function collectMergedBuildingThresholds(buildingId, normalized, modelState, config) {
    const currentCount = safeNonNegative(modelState.buildingModel.buildingCounts[buildingId], 0);
    const thresholds = [];
    const addThreshold = (targetCount, source, extra) => {
      const safeTarget = Math.floor(safeNonNegative(targetCount, 0));
      if (safeTarget <= currentCount) return;
      const missingCount = safeTarget - currentCount;
      thresholds.push(Object.assign({
        buildingId,
        currentCount,
        targetCount: safeTarget,
        missingCount,
        estimatedCost: calculateBuildingBulkCost(modelState.priceModel.realBuildingCost[buildingId], missingCount, BUILDING_PRICE_GROWTH).cost,
        unlocks: [source],
        achievementGain: 0,
        milkGain: 0,
        kittenGain: 0,
        upgradeGain: 0,
        strategicValue: missingCount * 10,
        reason: `${source} threshold ${safeTarget}`,
        confidence: "heuristic",
        riskFlags: [],
        candidateKind: "buy_to_threshold"
      }, extra || {}));
    };
    STANDARD_BUILDING_THRESHOLDS.forEach((target) => addThreshold(target, "standard_building_threshold", {
      achievementGain: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement,
      milkGain: modelState.achievementMilkModel.milkGainFromNewAchievement,
      kittenGain: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement,
      strategicValue: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement * 2,
      reason: `standard threshold ${target} may unlock tier upgrade, achievement, milk or kitten value`
    }));
    normalizeArray(normalized.states.buildingState.nextBuildingThresholds)
      .filter((threshold) => threshold.buildingId === buildingId)
      .forEach((threshold) => addThreshold(threshold.targetCount, "buildingState.nextBuildingThresholds", threshold));
    normalizeArray(getPath(normalized.states, ["upgradeState", "nextUnlocks", "buildingThresholdUnlocks"]))
      .filter((unlock) => unlock.buildingId === buildingId || unlock.building === buildingId || unlock.buildingName === BUILDING_NAMES[buildingId])
      .forEach((unlock) => addThreshold(unlock.targetCount || unlock.count || unlock.requirement, "upgrade_next_unlock", {
        upgradeGain: modelState.economyModel.baseCps * 300,
        strategicValue: modelState.economyModel.baseCps * 600,
        candidateKind: "buy_to_upgrade_unlock",
        reason: `threshold unlocks upgrade ${unlock.name || unlock.upgrade || "unknown"}`
      }));
    normalizeArray(getPath(normalized.states, ["achievementMilkState", "nextAchievementTargets"]))
      .filter((target) => target.buildingId === buildingId || /building|count|owned/i.test(String(target.requirement || "")))
      .forEach((target) => addThreshold(target.targetCount || target.requirementCount || currentCount + safeNonNegative(target.remaining, 0), "achievement_target", {
        achievementGain: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement * 2,
        milkGain: modelState.achievementMilkModel.milkGainFromNewAchievement,
        kittenGain: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement,
        strategicValue: modelState.achievementMilkModel.marginalCpsGainFromOneAchievement * 4,
        candidateKind: "buy_to_achievement",
        reason: `threshold supports achievement or milk target ${target.achievement || target.name || ""}`
      }));
    modelState.upgradeModel.lockedKnownUpgrades.forEach((upgrade) => {
      const condition = JSON.stringify(upgrade.unlockCondition || "");
      const match = condition.match(/(\d+)/);
      if (match && condition.toLowerCase().includes(BUILDING_NAMES[buildingId].toLowerCase())) {
        addThreshold(Number(match[1]), "locked_upgrade_unlock_condition", {
          upgradeGain: modelState.economyModel.baseCps * 300,
          strategicValue: modelState.economyModel.baseCps * 500,
          candidateKind: "buy_to_upgrade_unlock",
          reason: `locked upgrade ${upgrade.name} references this building count`
        });
      }
    });
    modelState.upgradeModel.upgradeCandidates.forEach((candidate) => {
      normalizeArray(candidate.prerequisiteActions).forEach((action) => {
        const text = String(action);
        const match = text.match(/(\d+)/);
        if (match && text.toLowerCase().includes(BUILDING_NAMES[buildingId].toLowerCase())) {
          addThreshold(Number(match[1]), "upgrade_prerequisite_action", {
            upgradeGain: candidate.strategicValue,
            strategicValue: candidate.strategicValue,
            candidateKind: "buy_to_upgrade_unlock",
            reason: `prerequisite action for ${candidate.name}`
          });
        }
      });
    });
    const sellPlan = normalizeArray(getPath(modelState, ["pantheonModel", "godzamokState", "recommendedSellPlan"]))
      .find((plan) => plan.buildingId === buildingId);
    if (sellPlan) {
      addThreshold(currentCount + Math.max(1, safeNonNegative(sellPlan.sellCount, 1)), "combo_relevant_godzamok_count", {
        strategicValue: safeNonNegative(sellPlan.netValue, 0),
        candidateKind: "buy_to_combo_count",
        reason: "combo-relevant count improves Godzamok fuel planning"
      });
    }
    const byTarget = new Map();
    thresholds.forEach((threshold) => {
      const key = `${threshold.targetCount}:${threshold.candidateKind}`;
      if (!byTarget.has(key) || safeNonNegative(threshold.strategicValue, 0) > safeNonNegative(byTarget.get(key).strategicValue, 0)) byTarget.set(key, threshold);
    });
    return Array.from(byTarget.values()).sort((a, b) => a.missingCount - b.missingCount || b.strategicValue - a.strategicValue);
  }

  function transitionToBuildingGain(transition, buildingId, buyAmount) {
    const totalModeledGain = transition.effectiveCpsGain * 3600 + transition.achievementGain + transition.milkGain + transition.kittenGain +
      safeNonNegative(transition.buildingSpecialEVChange, 0) + safeNonNegative(transition.godzamokFuelChange, 0);
    return {
      buildingId,
      buyAmount,
      directCpsGain: transition.directCpsGain,
      effectiveCpsGain: transition.effectiveCpsGain,
      achievementMilkGain: transition.achievementGain,
      milkGain: transition.milkGain,
      kittenGain: transition.kittenGain,
      upgradeUnlockGain: normalizeArray(transition.upgradeUnlocks).length * Math.max(1, transition.effectiveCpsGain * 300),
      chainUnlockGain: normalizeArray(transition.chainUnlocks).length * Math.max(1, transition.effectiveCpsGain * 300),
      buildingSpecialValueGain: transition.buildingSpecialEVChange,
      godzamokFuelGain: transition.godzamokFuelChange,
      minigameCountGain: 0,
      totalModeledGain,
      unlocks: normalizeArray(transition.chainUnlocks).concat(normalizeArray(transition.upgradeUnlocks)),
      confidence: transition.confidence,
      riskFlags: transition.riskFlags
    };
  }

  function buildSellEfficiency(buildingId, counts, effectiveCps, contributions, normalized, priceModel) {
    const count = safeNonNegative(counts[buildingId], 0);
    const contribution = safeNonNegative(contributions[buildingId], 0);
    const isMinigameKey = [2, 5, 6, 7].includes(buildingId);
    const safetyRules = normalized.states.automationState.safetyRules || {};
    const protectedBySafety = safetyRules.doNotSellKeyBuildings !== false && (contribution > 0.15 || isMinigameKey);
    const sellCount = protectedBySafety ? 0 : Math.min(count, Math.max(0, Math.floor(count * 0.25)));
    const cookiesReturned = sellCount * safeNonNegative(priceModel.realBuildingCost[buildingId], 0) * 0.25;
    const cpsLost = count > 0 ? effectiveCps[buildingId] * (sellCount / count) : 0;
    const godzamokGain = sellCount * 0.01;
    const buyBackCost = calculateBuildingBulkCost(priceModel.realBuildingCost[buildingId], sellCount, BUILDING_PRICE_GROWTH).cost;
    const netComboValue = cookiesReturned + godzamokGain - cpsLost * 60 - buyBackCost * 0.1;
    return {
      buildingId,
      building: BUILDING_NAMES[buildingId],
      sellCount,
      cookiesReturned,
      cpsLost,
      godzamokGain,
      buyBackCost,
      netComboValue,
      cpsContribution: contribution,
      protectedBySafety,
      confidence: "heuristic",
      riskFlags: sellCount > 0 ? [RISK_FLAGS.godzamokSellRisk] : []
    };
  }

  function modelUpgradeCandidate(upgrade, state, economyModel, priceModel, buildingModel, achievementMilkModel, normalized, config) {
    const id = upgrade.id == null ? upgrade.name : upgrade.id;
    const priceInfo = getUpgradePriceInfo(priceModel, upgrade);
    const effectModel = resolveUpgradeEffectModel(upgrade, economyModel, buildingModel, achievementMilkModel, normalized, config);
    const gain = effectModel.gainModel;
    const totalCostToReach = priceInfo.price + safeNonNegative(upgrade.prerequisiteCost, 0);
    const timeToAffordByBaseCps = estimateTimeToAfford(totalCostToReach, economyModel.bank, economyModel.incomeProjectionSegments, economyModel.totalEffectiveLongIncome);
    const timeToAffordByLiveCps = estimateSimpleEta(totalCostToReach - economyModel.bank, economyModel.totalEffectiveShortIncome);
    const timeToUnlock = safeNonNegative(upgrade.timeToUnlock, state.startsWith("locked") ? timeToAffordByBaseCps : 0);
    const riskFlags = unique(priceInfo.riskFlags.concat(gain.riskFlags));
    const worthUnlocking = state === "locked_but_known" && (gain.strategicValue + gain.directCpsGain * config.terminalCpsValueSeconds) > totalCostToReach * 0.2;
    return {
      id,
      name: upgrade.name || `upgrade:${id}`,
      state: worthUnlocking ? "locked_but_worth_unlocking" : state,
      price: priceInfo.price,
      unlockCondition: upgrade.unlockCondition || inferUpgradeUnlockCondition(upgrade),
      prerequisiteActions: normalizeArray(upgrade.prerequisiteActions),
      prerequisiteCost: safeNonNegative(upgrade.prerequisiteCost, 0),
      totalCostToReach,
      directCpsGain: gain.directCpsGain,
      effectiveCpsGain: gain.effectiveCpsGain,
      clickGain: gain.breakdown.clickGain,
      chainCpsGain: gain.chainCpsGain,
      strategicValue: gain.strategicValue,
      shimmerEVGain: gain.breakdown.shimmerEVGain,
      comboEVGain: gain.breakdown.comboEVGain,
      researchRouteGain: gain.breakdown.researchRouteGain,
      seasonRouteGain: gain.breakdown.seasonRouteGain,
      heavenlyRouteGain: gain.breakdown.heavenlyRouteGain,
      toggleRisk: effectModel.effectType === "toggle_upgrade" ? RISK_FLAGS.unsafeToggle : null,
      futureMarginalGainChange: gain.futureMarginalGainChange,
      effectModel,
      effectType: effectModel.effectType,
      timeToAffordByBaseCps,
      timeToAffordByLiveCps,
      timeToUnlock,
      risk: riskFlags.length ? riskFlags.join(",") : null,
      reason: gain.reason,
      confidence: aggregateConfidence([priceInfo.confidence, gain.confidence]),
      riskFlags,
      executable: !["unknown", "unsafe"].includes(aggregateConfidence([priceInfo.confidence, gain.confidence])),
      blockedReason: gain.blockedReason || null,
      gainBreakdown: gain.breakdown
    };
  }

  function estimateUpgradeGain(upgrade, economyModel, buildingModel, achievementMilkModel, normalized) {
    const name = String(upgrade.name || "").toLowerCase();
    const type = String(upgrade.type || upgrade.effectType || upgrade.pool || "").toLowerCase();
    const affected = normalizeArray(upgrade.affectedBuildings);
    const multiplier = numberOrNull(upgrade.multiplier) == null ? inferUpgradeMultiplier(name, type) : safeNumber(upgrade.multiplier, 1);
    const breakdown = {
      clickGain: 0,
      unlockGain: 0,
      achievementGain: 0,
      milkGain: 0,
      kittenGain: 0,
      shimmerEVGain: 0,
      comboEVGain: 0,
      wrinklerEVGain: 0,
      ascensionRouteGain: 0
    };
    let directCpsGain = 0;
    let chainCpsGain = 0;
    let strategicValue = 0;
    let confidence = "heuristic";
    const riskFlags = [];
    let reason = "Upgrade modeled from metadata and known Cookie Clicker upgrade classes.";

    if (type.includes("kitten") || name.includes("kitten") || upgrade.isKittenUpgrade) {
      directCpsGain = achievementMilkModel.marginalCpsGainFromKittenUpgrade;
      breakdown.kittenGain = directCpsGain * 3600;
      strategicValue = breakdown.kittenGain;
      confidence = "parsed";
      reason = "Kitten upgrade value is recomputed through milk and kitten multiplier.";
    } else if (type.includes("golden") || name.includes("golden") || name.includes("lucky") || upgrade.isGoldenCookieUpgrade) {
      breakdown.shimmerEVGain = economyModel.baseCps * 600;
      breakdown.comboEVGain = economyModel.baseCps * 300;
      strategicValue = breakdown.shimmerEVGain + breakdown.comboEVGain;
      confidence = "parsed";
      reason = "Golden cookie upgrade enters shimmer EV, reserve EV and combo EV instead of direct CpS only.";
    } else if (type.includes("research") || upgrade.isResearch) {
      breakdown.unlockGain = economyModel.baseCps * 900;
      breakdown.wrinklerEVGain = economyModel.baseCps * 600;
      chainCpsGain = economyModel.baseCps * 0.01;
      strategicValue = breakdown.unlockGain + breakdown.wrinklerEVGain;
      confidence = "parsed";
      reason = "Research upgrade advances Grandmapocalypse and the research chain.";
    } else if (type.includes("season") || upgrade.isSeasonal) {
      breakdown.achievementGain = achievementMilkModel.marginalCpsGainFromOneAchievement * 600;
      breakdown.unlockGain = economyModel.baseCps * 240;
      strategicValue = breakdown.achievementGain + breakdown.unlockGain;
      confidence = "parsed";
      reason = "Seasonal upgrade contributes collection, achievement, milk and route value.";
    } else if (type.includes("heavenly") || upgrade.isHeavenly) {
      breakdown.ascensionRouteGain = Math.max(economyModel.cookiesBakedAllTime || 0, economyModel.baseCps * 3600) * 0.005;
      strategicValue = breakdown.ascensionRouteGain;
      confidence = "parsed";
      reason = "Heavenly upgrade value is assigned to ascension route value.";
    } else if (type.includes("toggle") || upgrade.isToggle) {
      strategicValue = 0;
      confidence = "unsafe";
      riskFlags.push(RISK_FLAGS.unsafeToggle);
      reason = "Toggle upgrades are modeled in toggleUpgradesState and are not ordinary auto-purchases.";
    } else if (affected.length || type.includes("building") || type.includes("synergy") || name.includes("grandma")) {
      const affectedIds = affected.length ? affected.map((id) => safeNonNegative(id, 0)) : inferAffectedBuildings(name);
      const affectedCps = affectedIds.length
        ? sum(affectedIds.map((id) => safeNonNegative(buildingModel.buildingEffectiveCps[id], 0)))
        : economyModel.baseCps * 0.1;
      directCpsGain = affectedCps * Math.max(0, multiplier - 1);
      chainCpsGain = type.includes("synergy") ? directCpsGain * 0.25 : 0;
      strategicValue = chainCpsGain * 3600;
      confidence = affected.length || numberOrNull(upgrade.multiplier) != null ? "high" : "heuristic";
      reason = "Building multiplier or synergy upgrade affects matching building effective CpS.";
    } else if (type.includes("cookie") || upgrade.isCookieUpgrade || name.includes("cookie")) {
      directCpsGain = economyModel.baseCps * Math.max(0.01, multiplier - 1);
      strategicValue = directCpsGain * 600;
      confidence = "heuristic";
      reason = "Cookie/global production upgrade is modeled as long-term base CpS gain.";
    } else {
      strategicValue = economyModel.baseCps * 120;
      confidence = "unknown";
      riskFlags.push(RISK_FLAGS.unknownUpgradeEffect);
      reason = "Upgrade effect is unknown; candidate is kept for audit but blocked by confidence policy.";
    }

    return {
      directCpsGain,
      chainCpsGain,
      strategicValue,
      breakdown,
      confidence,
      riskFlags,
      reason
    };
  }

  function resolveUpgradeEffectModel(upgrade, economyModel, buildingModel, achievementMilkModel, normalized, config) {
    const context = {
      economyModel,
      buildingModel,
      achievementMilkModel,
      shimmerModel: null,
      bankReserveModel: null,
      normalized,
      config
    };
    const match = resolveUpgradeEffect(upgrade, normalized, context);
    const gainModel = applyUpgradeEffectModel(match, upgrade, economyModel, buildingModel, achievementMilkModel, null, null, config);
    return {
      upgradeKey: upgradeKey(upgrade),
      matchRule: match.source,
      effectType: match.effectType,
      source: match.source,
      affectedBuildings: match.affectedBuildings,
      affectedStatePaths: match.affectedStatePaths || [],
      preconditions: match.preconditions || [],
      gainModel,
      unlockModel: match.unlockModel || {},
      riskModel: match.riskModel || {},
      confidence: gainModel.confidence,
      explanation: match.reason,
      multiplier: match.multiplier,
      formula: match.formula,
      reason: match.reason,
      riskFlags: match.riskFlags
    };
  }

  function resolveUpgradeEffect(upgrade, normalized, modelContext) {
    const safeUpgrade = isPlainObject(upgrade) ? upgrade : {};
    const idKey = safeUpgrade.id == null ? null : String(safeUpgrade.id).toLowerCase();
    const nameKey = String(safeUpgrade.name || "").toLowerCase();
    const explicitModel = isPlainObject(safeUpgrade.effectModel) ? safeUpgrade.effectModel : null;
    if (explicitModel && explicitModel.effectType) {
      return normalizeResolvedUpgradeEffect(Object.assign({}, explicitModel, {
        source: "explicit_effectModel",
        confidence: explicitModel.confidence || "exact",
        reason: explicitModel.reason || "Matched explicit upgrade.effectModel."
      }), safeUpgrade, normalized, modelContext);
    }
    if (safeUpgrade.effectType) {
      return normalizeResolvedUpgradeEffect(effectDescriptorFromType(safeUpgrade.effectType, {
        source: "explicit_effectType",
        confidence: "parsed",
        reason: "Matched explicit upgrade.effectType."
      }), safeUpgrade, normalized, modelContext);
    }
    if (idKey && UPGRADE_EFFECT_LIBRARY[idKey]) {
      return normalizeResolvedUpgradeEffect(Object.assign({}, UPGRADE_EFFECT_LIBRARY[idKey], { source: "library_id" }), safeUpgrade, normalized, modelContext);
    }
    if (nameKey && UPGRADE_EFFECT_LIBRARY[nameKey]) {
      return normalizeResolvedUpgradeEffect(Object.assign({}, UPGRADE_EFFECT_LIBRARY[nameKey], { source: "library_name" }), safeUpgrade, normalized, modelContext);
    }
    if (safeUpgrade.isKittenUpgrade) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("kitten_milk_multiplier", { source: "boolean_flag:isKittenUpgrade", confidence: "parsed", reason: "Matched isKittenUpgrade flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isGoldenCookieUpgrade) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("golden_cookie_upgrade", { source: "boolean_flag:isGoldenCookieUpgrade", confidence: "parsed", reason: "Matched isGoldenCookieUpgrade flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isResearch) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("research_upgrade", { source: "boolean_flag:isResearch", confidence: "parsed", reason: "Matched isResearch flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isSeasonal) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("season_drop", { source: "boolean_flag:isSeasonal", confidence: "parsed", reason: "Matched isSeasonal flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isHeavenly) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("heavenly_upgrade", { source: "boolean_flag:isHeavenly", confidence: "parsed", reason: "Matched isHeavenly flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isToggle) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("toggle_upgrade", { source: "boolean_flag:isToggle", confidence: "unsafe", reason: "Matched isToggle flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isFortune) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("golden_cookie_upgrade", { source: "boolean_flag:isFortune", confidence: "parsed", reason: "Matched isFortune flag as golden-cookie route value." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.isCookieUpgrade) return normalizeResolvedUpgradeEffect(effectDescriptorFromType("global_cps_multiplier", { source: "boolean_flag:isCookieUpgrade", confidence: "parsed", reason: "Matched isCookieUpgrade flag." }), safeUpgrade, normalized, modelContext);
    if (safeUpgrade.type) {
      return normalizeResolvedUpgradeEffect(effectDescriptorFromType(safeUpgrade.type, { source: "type", confidence: "parsed", reason: "Matched upgrade.type." }), safeUpgrade, normalized, modelContext);
    }
    const parsed = parseUpgradeEffectFromName(nameKey);
    if (parsed) return normalizeResolvedUpgradeEffect(parsed, safeUpgrade, normalized, modelContext);
    return normalizeResolvedUpgradeEffect(effectDescriptorFromType("unknown_upgrade", {
      source: "unknown_fallback",
      confidence: "unknown",
      reason: "Upgrade effect is unknown."
    }), safeUpgrade, normalized, modelContext);
  }

  function normalizeResolvedUpgradeEffect(descriptor, upgrade, normalized, modelContext) {
    const effectType = normalizeRegistryEffectType(descriptor.effectType);
    const multiplier = resolveEffectMultiplier(upgrade, descriptor, effectType);
    const affectedBuildings = resolveAffectedBuildings(upgrade, descriptor);
    const riskFlags = unique(normalizeArray(descriptor.riskFlags));
    if (effectType === "toggle_upgrade" && !riskFlags.includes(RISK_FLAGS.unsafeToggle)) riskFlags.push(RISK_FLAGS.unsafeToggle);
    if (effectType === "unknown_upgrade" && !riskFlags.includes(RISK_FLAGS.unknownUpgradeEffect)) riskFlags.push(RISK_FLAGS.unknownUpgradeEffect);
    const synergyBuildings = resolveSynergyBuildings(upgrade, descriptor, affectedBuildings);
    return {
      upgradeKey: upgradeKey(upgrade),
      name: upgrade.name || null,
      effectType,
      source: descriptor.source || "unknown_fallback",
      confidence: descriptor.confidence || (effectType === "unknown_upgrade" ? "unknown" : "parsed"),
      multiplier,
      affectedBuildings,
      baseBuilding: synergyBuildings.baseBuilding,
      boostedBuilding: synergyBuildings.boostedBuilding,
      kittenFactor: resolveKittenFactor(upgrade, descriptor),
      formula: descriptor.formula || formulaForEffectType(effectType),
      reason: descriptor.reason || reasonForEffectType(effectType),
      riskFlags,
      blockedReason: descriptor.blockedReason || (effectType === "toggle_upgrade" ? "toggle upgrades are non-executable by default" : effectType === "unknown_upgrade" ? "unknown upgrade effect is blocked from execution" : null),
      grandmapocalypseStage: normalizeGrandmapocalypseStage(getPath(normalized, ["states", "grandmapocalypseState", "grandmapocalypseStage"])),
      affectedStatePaths: descriptor.affectedStatePaths || affectedStatePathsForEffectType(effectType),
      preconditions: descriptor.preconditions || [],
      unlockModel: descriptor.unlockModel || {},
      riskModel: descriptor.riskModel || {},
      modelContext: modelContext ? { hasContext: true } : null
    };
  }

  function effectDescriptorFromType(effectType, extra) {
    const normalized = normalizeRegistryEffectType(effectType);
    return Object.assign({
      effectType: normalized,
      source: "type",
      confidence: normalized === "unknown_upgrade" ? "unknown" : "parsed",
      formula: formulaForEffectType(normalized),
      reason: reasonForEffectType(normalized),
      riskFlags: normalized === "toggle_upgrade" ? [RISK_FLAGS.unsafeToggle] : normalized === "unknown_upgrade" ? [RISK_FLAGS.unknownUpgradeEffect] : []
    }, extra || {});
  }

  function parseUpgradeEffectFromName(name) {
    const lower = String(name || "").toLowerCase();
    if (!lower) return null;
    if (lower.includes("kitten")) return effectDescriptorFromType("kitten_milk_multiplier", { source: "name_parser", confidence: "parsed", reason: "Parsed kitten upgrade from name." });
    if (lower.includes("golden") || lower.includes("lucky")) return effectDescriptorFromType("golden_cookie_upgrade", { source: "name_parser", confidence: "heuristic", reason: "Parsed golden-cookie upgrade from name." });
    if (lower.includes("research") || lower.includes("bingo")) return effectDescriptorFromType("research_upgrade", { source: "name_parser", confidence: "parsed", reason: "Parsed research upgrade from name." });
    if (lower.includes("season") || lower.includes("christmas") || lower.includes("easter") || lower.includes("halloween")) return effectDescriptorFromType("season_drop", { source: "name_parser", confidence: "parsed", reason: "Parsed seasonal upgrade from name." });
    if (lower.includes("heavenly") || lower.includes("prestige")) return effectDescriptorFromType("heavenly_upgrade", { source: "name_parser", confidence: "parsed", reason: "Parsed heavenly upgrade from name." });
    if (lower.includes("switch") || lower.includes("veil")) return effectDescriptorFromType("toggle_upgrade", { source: "name_parser", confidence: "unsafe", reason: "Parsed toggle upgrade from name." });
    if (lower.includes("synergy")) return effectDescriptorFromType("synergy_upgrade", { source: "name_parser", confidence: "parsed", reason: "Parsed synergy upgrade from name." });
    if (lower.includes("click") || lower.includes("finger")) return effectDescriptorFromType("click_upgrade", { source: "name_parser", confidence: "parsed", reason: "Parsed click upgrade from name." });
    if (inferAffectedBuildings(lower).length) return effectDescriptorFromType("building_tier_multiplier", { source: "name_parser", confidence: "heuristic", reason: "Parsed building tier upgrade from name." });
    if (lower.includes("cookie")) return effectDescriptorFromType("global_cps_multiplier", { source: "name_parser", confidence: "heuristic", reason: "Parsed global cookie production upgrade from name." });
    return null;
  }

  function applyUpgradeEffectModel(effectModel, upgrade, economyModel, buildingModel, achievementMilkModel, shimmerModel, bankReserveModel, config) {
    const context = { upgrade, economyModel, buildingModel, achievementMilkModel, shimmerModel, bankReserveModel, config };
    const breakdown = buildUpgradeEffectBreakdown(effectModel, context);
    const positiveRouteValue = safeNonNegative(breakdown.shimmerEVGain, 0) + safeNonNegative(breakdown.comboEVGain, 0) +
      safeNonNegative(breakdown.researchRouteGain, 0) + safeNonNegative(breakdown.seasonRouteGain, 0) +
      safeNonNegative(breakdown.heavenlyRouteGain, 0) + safeNonNegative(breakdown.kittenGain, 0) +
      safeNonNegative(breakdown.unlockGain, 0) + safeNonNegative(breakdown.achievementGain, 0) +
      safeNonNegative(breakdown.collectionProgressGain, 0) + safeNonNegative(breakdown.futureMarginalGainChange, 0);
    const strategicValue = safeNonNegative(breakdown.strategicValue, 0) || positiveRouteValue + safeNonNegative(breakdown.terminalCpsValue, 0) * 0.1;
    return {
      directCpsGain: safeNonNegative(breakdown.directCpsGain, 0),
      effectiveCpsGain: safeNonNegative(breakdown.effectiveCpsGain, safeNonNegative(breakdown.directCpsGain, 0)),
      chainCpsGain: safeNonNegative(breakdown.chainCpsGain, 0),
      strategicValue,
      futureMarginalGainChange: safeNonNegative(breakdown.futureMarginalGainChange, 0),
      breakdown,
      confidence: breakdown.confidence || effectModel.confidence,
      riskFlags: unique(normalizeArray(effectModel.riskFlags).concat(normalizeArray(breakdown.riskFlags))),
      reason: effectModel.reason,
      blockedReason: breakdown.blockedReason || effectModel.blockedReason || null
    };
  }

  function buildUpgradeEffectBreakdown(effectModel, context) {
    const economyModel = context.economyModel || {};
    const buildingModel = context.buildingModel || {};
    const achievementMilkModel = context.achievementMilkModel || {};
    const config = context.config || DEFAULT_CONFIG;
    const upgrade = context.upgrade || {};
    const baseCps = safeNonNegative(economyModel.baseCps, 0);
    const terminalSeconds = safeNonNegative(config.terminalCpsValueSeconds, DEFAULT_CONFIG.terminalCpsValueSeconds);
    const horizonSeconds = safeNonNegative(config.planningHorizonSeconds, DEFAULT_CONFIG.planningHorizonSeconds);
    const upgradeCost = safeNonNegative(upgrade.price, safeNonNegative(upgrade.cost, 0));
    const timeToAfford = estimateTimeToAfford(upgradeCost, safeNonNegative(economyModel.bank, 0), economyModel.incomeProjectionSegments, economyModel.totalEffectiveLongIncome || baseCps);
    const captureRate = context.bankReserveModel && context.bankReserveModel.captureRateUsed != null
      ? context.bankReserveModel.captureRateUsed
      : clamp01(getPath(context, ["shimmerModel", "goldenCookieSystem", "modeledCaptureRate"]) == null ? 0.5 : getPath(context, ["shimmerModel", "goldenCookieSystem", "modeledCaptureRate"]));
    const breakdown = {
      directCpsGain: 0,
      effectiveCpsGain: 0,
      chainCpsGain: 0,
      terminalCpsValue: 0,
      horizonIncomeGain: 0,
      clickGain: 0,
      unlockGain: 0,
      achievementGain: 0,
      milkGain: 0,
      kittenGain: 0,
      shimmerEVGain: 0,
      comboEVGain: 0,
      wrinklerEVGain: 0,
      ascensionRouteGain: 0,
      researchRouteGain: 0,
      seasonRouteGain: 0,
      heavenlyRouteGain: 0,
      futureMarginalGainChange: 0,
      goldenFrequencyGain: 0,
      goldenDurationGain: 0,
      luckyValueGain: 0,
      frenzyLuckyValueGain: 0,
      comboOverlapGain: 0,
      reserveTargetChange: 0,
      collectionProgressGain: 0,
      grandmapocalypseRouteValue: 0,
      nextRunValue: 0,
      clickFrenzyValue: 0,
      godzamokComboValue: 0,
      strategicValue: 0,
      confidence: effectModel.confidence,
      riskFlags: [],
      blockedReason: effectModel.blockedReason || null
    };

    if (effectModel.effectType === "global_cps_multiplier") {
      breakdown.directCpsGain = baseCps * Math.max(0, effectModel.multiplier - 1);
      breakdown.effectiveCpsGain = breakdown.directCpsGain;
      breakdown.terminalCpsValue = breakdown.directCpsGain * terminalSeconds;
      breakdown.horizonIncomeGain = breakdown.directCpsGain * Math.max(0, horizonSeconds - finiteOr(timeToAfford, horizonSeconds));
      breakdown.strategicValue = breakdown.terminalCpsValue + breakdown.horizonIncomeGain;
    } else if (effectModel.effectType === "building_tier_multiplier") {
      const affected = normalizeArray(effectModel.affectedBuildings);
      if (affected.length) {
        const affectedCps = sum(affected.map((id) => safeNonNegative(buildingModel.buildingEffectiveCps && buildingModel.buildingEffectiveCps[id], 0)));
        breakdown.directCpsGain = affectedCps * Math.max(0, effectModel.multiplier - 1);
        breakdown.effectiveCpsGain = breakdown.directCpsGain;
      } else {
        breakdown.confidence = "heuristic";
        breakdown.riskFlags.push(RISK_FLAGS.missingGain);
      }
      breakdown.futureMarginalGainChange = breakdown.directCpsGain * 0.1 * terminalSeconds;
      breakdown.strategicValue = breakdown.directCpsGain * terminalSeconds + breakdown.futureMarginalGainChange;
      if (effectModel.source === "explicit_effectModel") breakdown.confidence = "exact";
    } else if (effectModel.effectType === "synergy_upgrade") {
      const baseBuilding = numberOrNull(effectModel.baseBuilding);
      const boostedBuilding = numberOrNull(effectModel.boostedBuilding);
      if (baseBuilding != null && boostedBuilding != null) {
        const a = safeNonNegative(buildingModel.buildingCounts && buildingModel.buildingCounts[baseBuilding], 0);
        const b = safeNonNegative(buildingModel.buildingCounts && buildingModel.buildingCounts[boostedBuilding], 0);
        const baseAffectedCps = safeNonNegative(buildingModel.buildingEffectiveCps && buildingModel.buildingEffectiveCps[baseBuilding], 0);
        const boostedAffectedCps = safeNonNegative(buildingModel.buildingEffectiveCps && buildingModel.buildingEffectiveCps[boostedBuilding], 0);
        breakdown.directCpsGain = baseAffectedCps * (0.001 * b) + boostedAffectedCps * (0.05 * a);
      } else if (normalizeArray(effectModel.affectedBuildings).length === 1) {
        const id = effectModel.affectedBuildings[0];
        breakdown.directCpsGain = safeNonNegative(buildingModel.buildingEffectiveCps && buildingModel.buildingEffectiveCps[id], 0) * 0.05;
        breakdown.confidence = "parsed";
      } else {
        breakdown.directCpsGain = baseCps * 0.02;
        breakdown.confidence = "heuristic";
        breakdown.riskFlags.push(RISK_FLAGS.missingGain);
      }
      breakdown.effectiveCpsGain = breakdown.directCpsGain;
      breakdown.futureMarginalGainChange = breakdown.directCpsGain * 0.25 * terminalSeconds;
      breakdown.chainCpsGain = breakdown.directCpsGain * 0.25;
      breakdown.strategicValue = breakdown.directCpsGain * terminalSeconds + breakdown.futureMarginalGainChange;
    } else if (effectModel.effectType === "kitten_milk_multiplier") {
      const milk = safeNonNegative(achievementMilkModel.milk, 0);
      const currentKittenMultiplier = Math.max(1, safeNonNegative(achievementMilkModel.kittenMultiplier, 1));
      const kittenFactor = safeNonNegative(effectModel.kittenFactor, 0.1);
      const newKittenMultiplier = currentKittenMultiplier * (1 + milk * kittenFactor);
      breakdown.directCpsGain = baseCps * Math.max(0, newKittenMultiplier / currentKittenMultiplier - 1);
      breakdown.effectiveCpsGain = breakdown.directCpsGain;
      breakdown.kittenGain = breakdown.directCpsGain * terminalSeconds;
      breakdown.milkGain = milk * breakdown.directCpsGain;
      breakdown.futureMarginalGainChange = safeNonNegative(achievementMilkModel.marginalCpsGainFromOneAchievement, 0) * terminalSeconds;
      breakdown.strategicValue = breakdown.kittenGain + breakdown.futureMarginalGainChange;
      breakdown.confidence = effectModel.source === "explicit_effectModel" || effectModel.source === "explicit_effectType" || upgrade.kittenFactor != null || getPath(upgrade, ["effectModel", "kittenFactor"]) != null
        ? "exact"
        : effectModel.source && effectModel.source.startsWith("boolean_flag") || String(upgrade.name || "").toLowerCase().includes("kitten")
          ? "parsed"
          : "heuristic";
    } else if (effectModel.effectType === "golden_cookie_upgrade") {
      Object.assign(breakdown, calculateGoldenCookieUpgradeBreakdown(String(upgrade.name || "").toLowerCase(), baseCps, captureRate));
      breakdown.strategicValue = breakdown.shimmerEVGain + breakdown.comboEVGain + breakdown.luckyValueGain + breakdown.frenzyLuckyValueGain + breakdown.comboOverlapGain;
    } else if (effectModel.effectType === "research_upgrade") {
      breakdown.researchRouteGain = baseCps * 900;
      breakdown.wrinklerEVGain = baseCps * 600;
      breakdown.unlockGain = baseCps * 300;
      breakdown.chainCpsGain = baseCps * 0.01;
      breakdown.grandmapocalypseRouteValue = breakdown.researchRouteGain + breakdown.wrinklerEVGain + breakdown.unlockGain;
      breakdown.strategicValue = breakdown.grandmapocalypseRouteValue;
      breakdown.confidence = "parsed";
      if (/one mind|communal brainsweep|elder pact/i.test(String(upgrade.name || "")) || effectModel.grandmapocalypseStage === "inactive") {
        breakdown.riskFlags.push(RISK_FLAGS.grandmapocalypseTransition);
      }
    } else if (effectModel.effectType === "season_drop") {
      breakdown.seasonRouteGain = baseCps * 600;
      breakdown.achievementGain = safeNonNegative(achievementMilkModel.marginalCpsGainFromOneAchievement, 0) * 600;
      breakdown.collectionProgressGain = baseCps * 300;
      breakdown.strategicValue = breakdown.seasonRouteGain + breakdown.achievementGain + breakdown.collectionProgressGain;
      breakdown.confidence = "parsed";
    } else if (effectModel.effectType === "heavenly_upgrade") {
      breakdown.heavenlyRouteGain = Math.max(safeNonNegative(economyModel.cookiesBakedAllTime, 0), baseCps * 3600) * 0.005;
      breakdown.ascensionRouteGain = breakdown.heavenlyRouteGain;
      breakdown.nextRunValue = breakdown.heavenlyRouteGain;
      breakdown.strategicValue = breakdown.heavenlyRouteGain;
      breakdown.confidence = "parsed";
    } else if (effectModel.effectType === "toggle_upgrade") {
      breakdown.confidence = "unsafe";
      breakdown.riskFlags.push(RISK_FLAGS.unsafeToggle);
      breakdown.blockedReason = "toggle upgrades are non-executable by default";
    } else if (effectModel.effectType === "click_upgrade") {
      breakdown.clickGain = safeNonNegative(economyModel.effectiveClickCps, 0) * Math.max(0.05, effectModel.multiplier - 1);
      breakdown.clickFrenzyValue = breakdown.clickGain * 777 * 10;
      breakdown.godzamokComboValue = breakdown.clickGain * safeNonNegative(getPath(context, ["modelState", "pantheonModel", "godzamokState", "currentClickMultiplier"]), 1) * 10;
      breakdown.comboEVGain = breakdown.clickFrenzyValue + breakdown.godzamokComboValue;
      breakdown.strategicValue = breakdown.clickGain * terminalSeconds + breakdown.comboEVGain;
    } else {
      breakdown.confidence = "unknown";
      breakdown.riskFlags.push(RISK_FLAGS.unknownUpgradeEffect);
      breakdown.blockedReason = "unknown upgrade effect is blocked from execution";
    }
    return breakdown;
  }

  function resolveEffectMultiplier(upgrade, descriptor, effectType) {
    const explicit = getPath(upgrade, ["effectModel", "multiplier"]);
    if (numberOrNull(explicit) != null) return safeNumber(explicit, 1);
    if (upgrade.multiplier != null && numberOrNull(upgrade.multiplier) != null) return safeNumber(upgrade.multiplier, 1);
    if (upgrade.effectMultiplier != null && numberOrNull(upgrade.effectMultiplier) != null) return safeNumber(upgrade.effectMultiplier, 1);
    if (descriptor.multiplier != null && numberOrNull(descriptor.multiplier) != null) return safeNumber(descriptor.multiplier, 1);
    return defaultMultiplierForEffect(effectType);
  }

  function resolveAffectedBuildings(upgrade, descriptor) {
    const explicit = normalizeArray(getPath(upgrade, ["effectModel", "affectedBuildings"]));
    const direct = normalizeArray(upgrade.affectedBuildings);
    const buildingId = numberOrNull(getPath(upgrade, ["effectModel", "buildingId"])) != null
      ? [safeNonNegative(getPath(upgrade, ["effectModel", "buildingId"]), 0)]
      : numberOrNull(upgrade.buildingId) != null
        ? [safeNonNegative(upgrade.buildingId, 0)]
        : [];
    const library = normalizeArray(descriptor.affectedBuildings);
    const parsed = inferAffectedBuildings(upgrade.name || "");
    return unique(explicit.concat(direct, buildingId, library, parsed)).map((id) => safeNonNegative(id, 0)).filter((id) => id < DEFAULT_BUILDING_SLOT_COUNT);
  }

  function resolveSynergyBuildings(upgrade, descriptor, affectedBuildings) {
    const baseBuilding = numberOrNull(getPath(upgrade, ["effectModel", "baseBuilding"])) != null
      ? safeNonNegative(getPath(upgrade, ["effectModel", "baseBuilding"]), 0)
      : numberOrNull(descriptor.baseBuilding) != null
        ? safeNonNegative(descriptor.baseBuilding, 0)
        : affectedBuildings.length > 0 ? affectedBuildings[0] : null;
    const boostedBuilding = numberOrNull(getPath(upgrade, ["effectModel", "boostedBuilding"])) != null
      ? safeNonNegative(getPath(upgrade, ["effectModel", "boostedBuilding"]), 0)
      : numberOrNull(descriptor.boostedBuilding) != null
        ? safeNonNegative(descriptor.boostedBuilding, 0)
        : affectedBuildings.length > 1 ? affectedBuildings[1] : null;
    return { baseBuilding, boostedBuilding };
  }

  function resolveKittenFactor(upgrade, descriptor) {
    const explicit = getPath(upgrade, ["effectModel", "kittenFactor"]);
    if (numberOrNull(explicit) != null) return safeNumber(explicit, 0.1);
    if (upgrade.kittenFactor != null && numberOrNull(upgrade.kittenFactor) != null) return safeNumber(upgrade.kittenFactor, 0.1);
    if (numberOrNull(descriptor.kittenFactor) != null) return safeNumber(descriptor.kittenFactor, 0.1);
    return 0.1;
  }

  function formulaForEffectType(effectType) {
    return {
      global_cps_multiplier: "directCpsGain = baseCps * (multiplier - 1)",
      building_tier_multiplier: "directCpsGain = sum(affected buildingEffectiveCps) * (multiplier - 1)",
      synergy_upgrade: "directCpsGain = baseAffectedCps * (0.001 * boostedCount) + boostedAffectedCps * (0.05 * baseCount)",
      kitten_milk_multiplier: "newKittenMultiplier = currentKittenMultiplier * (1 + milk * kittenFactor)",
      golden_cookie_upgrade: "fixed golden-cookie route formulas by exact upgrade name",
      research_upgrade: "researchRouteGain + wrinklerEVGain + unlockGain",
      season_drop: "seasonRouteGain + achievementGain + collectionProgressGain",
      heavenly_upgrade: "max(cookiesBakedAllTime, baseCps * 3600) * 0.005",
      toggle_upgrade: "non-executable toggle state",
      click_upgrade: "clickGain plus Click Frenzy and Godzamok combo value",
      unknown_upgrade: "diagnostic only"
    }[effectType] || "diagnostic only";
  }

  function reasonForEffectType(effectType) {
    return {
      global_cps_multiplier: "Global CpS multiplier affects base CpS and terminal CpS value.",
      building_tier_multiplier: "Building tier multiplier affects matching building effective CpS.",
      synergy_upgrade: "Synergy upgrade uses both building counts and affected building CpS.",
      kitten_milk_multiplier: "Kitten upgrade value is calculated from milk and kitten factor.",
      golden_cookie_upgrade: "Golden cookie upgrade changes shimmer EV, reserve EV and combo route value.",
      research_upgrade: "Research upgrade advances Grandmapocalypse and the research chain.",
      season_drop: "Season drop contributes collection, achievement and milk route value.",
      heavenly_upgrade: "Heavenly upgrade contributes ascension route and next-run value.",
      toggle_upgrade: "Toggle upgrade is tracked but unsafe for default automatic execution.",
      click_upgrade: "Click upgrade improves click income, Click Frenzy and Godzamok combo value.",
      unknown_upgrade: "Upgrade effect is unknown and blocked from execution."
    }[effectType] || "Upgrade effect is unknown and blocked from execution.";
  }

  function affectedStatePathsForEffectType(effectType) {
    return {
      global_cps_multiplier: ["economyState.baseCps"],
      building_tier_multiplier: ["buildingState.buildingEffectiveCps", "economyState.baseCps"],
      synergy_upgrade: ["buildingState.buildingCounts", "buildingState.buildingEffectiveCps"],
      kitten_milk_multiplier: ["achievementMilkState.milk", "achievementMilkState.kittenMultiplier"],
      golden_cookie_upgrade: ["shimmerState.goldenCookieSystem", "bankReserveState"],
      research_upgrade: ["upgradeState.researchState", "grandmapocalypseState"],
      season_drop: ["seasonState", "achievementMilkState"],
      heavenly_upgrade: ["ascensionState"],
      toggle_upgrade: ["upgradeState.toggleUpgradesState"],
      click_upgrade: ["economyState.cookiesPerClick", "economyState.effectiveClickCps"],
      unknown_upgrade: []
    }[effectType] || [];
  }

  function calculateGoldenCookieUpgradeBreakdown(name, baseCps, captureRate) {
    const lower = String(name || "").toLowerCase();
    const result = {
      goldenFrequencyGain: 0,
      goldenDurationGain: 0,
      luckyValueGain: 0,
      frenzyLuckyValueGain: 0,
      comboOverlapGain: 0,
      shimmerEVGain: 0,
      comboEVGain: 0,
      reserveTargetChange: 0
    };
    if (lower === "lucky day") {
      result.goldenFrequencyGain = 0.15;
      result.luckyValueGain = baseCps * 600;
      result.comboOverlapGain = baseCps * 300;
    } else if (lower === "serendipity") {
      result.goldenFrequencyGain = 0.15;
      result.luckyValueGain = baseCps * 900;
      result.comboOverlapGain = baseCps * 450;
    } else if (lower === "get lucky") {
      result.goldenDurationGain = 1;
      result.frenzyLuckyValueGain = baseCps * 42000 * captureRate * 0.15;
      result.comboOverlapGain = baseCps * 1800;
      result.reserveTargetChange = 42000 * baseCps;
    } else if (lower === "a golden idol") {
      result.shimmerEVGain = baseCps * 300;
      result.comboEVGain = baseCps * 150;
    } else if (lower === "lucky digit") {
      result.shimmerEVGain = baseCps * 600;
      result.comboEVGain = baseCps * 300;
    } else if (lower === "lucky number") {
      result.shimmerEVGain = baseCps * 900;
      result.comboEVGain = baseCps * 450;
    } else if (lower === "lucky payout") {
      result.shimmerEVGain = baseCps * 1200;
      result.comboEVGain = baseCps * 600;
    } else {
      result.shimmerEVGain = baseCps * 600 * captureRate;
      result.comboEVGain = baseCps * 300 * captureRate;
    }
    if (result.shimmerEVGain === 0) result.shimmerEVGain = result.luckyValueGain + result.frenzyLuckyValueGain;
    if (result.comboEVGain === 0) result.comboEVGain = result.comboOverlapGain;
    return result;
  }

  function matchUpgradeEffectRegistry(upgrade) {
    const name = String(upgrade.name || "").toLowerCase();
    const type = String(upgrade.type || "").toLowerCase();
    const effectType = String(upgrade.effectType || "").toLowerCase();
    const key = upgrade.id != null ? String(upgrade.id) : name;
    const base = {
      upgradeKey: key,
      affectedStatePaths: [],
      preconditions: [],
      unlockModel: {},
      riskModel: {},
      multiplier: numberOrNull(upgrade.multiplier) || null
    };
    if (upgrade.effectModel && upgrade.effectModel.effectType) {
      return Object.assign(base, upgrade.effectModel, { matchRule: "explicit_metadata_id_match", confidence: "exact", explanation: "Matched explicit metadata effect model." });
    }
    if (effectType) return registryEntryFromEffectType(effectType, "explicit_metadata_effectType_match", base);
    if (upgrade.isKittenUpgrade) return registryEntryFromEffectType("kitten_milk_multiplier", "boolean_metadata_flag_match", base);
    if (upgrade.isGoldenCookieUpgrade) return registryEntryFromEffectType("golden_cookie_upgrade", "boolean_metadata_flag_match", base);
    if (upgrade.isResearch) return registryEntryFromEffectType("research_upgrade", "boolean_metadata_flag_match", base);
    if (upgrade.isSeasonal) return registryEntryFromEffectType("season_drop", "boolean_metadata_flag_match", base);
    if (upgrade.isHeavenly) return registryEntryFromEffectType("heavenly_upgrade", "boolean_metadata_flag_match", base);
    if (upgrade.isToggle) return registryEntryFromEffectType("toggle_upgrade", "boolean_metadata_flag_match", base);
    if (upgrade.isCookieUpgrade) return registryEntryFromEffectType("global_cps_multiplier", "boolean_metadata_flag_match", base);
    if (type) return registryEntryFromEffectType(type, "type_field_match", base);
    if (name.includes("kitten")) return registryEntryFromEffectType("kitten_milk_multiplier", "name_parser_match", base);
    if (name.includes("golden") || name.includes("lucky")) return registryEntryFromEffectType("golden_cookie_upgrade", "name_parser_match", base);
    if (name.includes("research")) return registryEntryFromEffectType("research_upgrade", "name_parser_match", base);
    if (name.includes("synergy")) return registryEntryFromEffectType("synergy_upgrade", "name_parser_match", base);
    if (name.includes("cursor") || name.includes("grandma") || name.includes("farm") || name.includes("mine")) return registryEntryFromEffectType("building_tier_multiplier", "name_parser_match", base);
    if (name.includes("click") || name.includes("finger")) return registryEntryFromEffectType("click_upgrade", "name_parser_match", base);
    if (name.includes("switch") || name.includes("veil") || name.includes("covenant")) return registryEntryFromEffectType("toggle_upgrade", "name_parser_match", base);
    return registryEntryFromEffectType("unknown_upgrade", "unknown_fallback", base);
  }

  function registryEntryFromEffectType(effectType, matchRule, base) {
    const normalized = normalizeRegistryEffectType(effectType);
    const defaults = {
      building_tier_multiplier: {
        affectedStatePaths: ["buildingState.buildingEffectiveCps", "economyState.baseCps"],
        explanation: "Building tier multiplier affects building effective CpS and future marginal value."
      },
      global_cps_multiplier: {
        affectedStatePaths: ["economyState.baseCps"],
        explanation: "Global CpS multiplier affects base CpS and terminal CpS value."
      },
      kitten_milk_multiplier: {
        affectedStatePaths: ["achievementMilkState.milk", "achievementMilkState.kittenMultiplier"],
        explanation: "Kitten upgrade value is calculated from milk and kitten factor."
      },
      synergy_upgrade: {
        affectedStatePaths: ["buildingState.buildingEffectiveCps"],
        explanation: "Synergy upgrade affects both buildings participating in the synergy."
      },
      golden_cookie_upgrade: {
        affectedStatePaths: ["shimmerState.goldenCookieSystem", "bankReserveState"],
        explanation: "Golden cookie upgrade changes shimmer EV, Lucky reserve and combo probability proxy."
      },
      research_upgrade: {
        affectedStatePaths: ["upgradeState.researchState", "grandmapocalypseState"],
        explanation: "Research upgrade advances Grandmapocalypse, wrath rate and wrinkler EV route."
      },
      season_drop: {
        affectedStatePaths: ["seasonState", "upgradeState.seasonalDrops", "achievementMilkState"],
        explanation: "Season drop contributes collection, achievement and milk route value."
      },
      heavenly_upgrade: {
        affectedStatePaths: ["ascensionState"],
        explanation: "Heavenly upgrade contributes ascension route and next-run value."
      },
      toggle_upgrade: {
        affectedStatePaths: ["upgradeState.toggleUpgradesState"],
        explanation: "Toggle upgrade is tracked but unsafe for default automatic execution."
      },
      click_upgrade: {
        affectedStatePaths: ["economyState.cookiesPerClick", "economyState.effectiveClickCps"],
        explanation: "Click upgrade improves click income, Click Frenzy and Godzamok combo value."
      },
      unknown_upgrade: {
        affectedStatePaths: [],
        explanation: "Upgrade effect is unknown and blocked from execution."
      }
    };
    return Object.assign({}, base, defaults[normalized], {
      effectType: normalized,
      matchRule,
      preconditions: [],
      unlockModel: {},
      riskModel: normalized === "toggle_upgrade" ? { riskFlags: [RISK_FLAGS.unsafeToggle] } : {},
      confidence: matchRule === "explicit_metadata_id_match" ? "exact" : matchRule === "unknown_fallback" ? "unknown" : "parsed"
    });
  }

  function normalizeRegistryEffectType(value) {
    const effect = String(value || "").toLowerCase();
    if (effect.includes("kitten") || effect.includes("milk")) return "kitten_milk_multiplier";
    if (effect.includes("golden") || effect.includes("lucky")) return "golden_cookie_upgrade";
    if (effect.includes("research")) return "research_upgrade";
    if (effect.includes("season")) return "season_drop";
    if (effect.includes("heaven")) return "heavenly_upgrade";
    if (effect.includes("toggle")) return "toggle_upgrade";
    if (effect.includes("click")) return "click_upgrade";
    if (effect.includes("synergy")) return "synergy_upgrade";
    if (effect.includes("building")) return "building_tier_multiplier";
    if (effect.includes("global") || effect.includes("cookie") || effect.includes("cps")) return "global_cps_multiplier";
    return "unknown_upgrade";
  }

  function buildRegistryGainModel(upgrade, match, economyModel, buildingModel, achievementMilkModel, normalized, config) {
    const multiplier = numberOrNull(upgrade.multiplier) || match.multiplier || defaultMultiplierForEffect(match.effectType);
    const breakdown = {
      clickGain: 0,
      unlockGain: 0,
      achievementGain: 0,
      milkGain: 0,
      kittenGain: 0,
      shimmerEVGain: 0,
      comboEVGain: 0,
      wrinklerEVGain: 0,
      ascensionRouteGain: 0,
      researchRouteGain: 0,
      seasonRouteGain: 0,
      heavenlyRouteGain: 0
    };
    let directCpsGain = 0;
    let effectiveCpsGain = 0;
    let chainCpsGain = 0;
    let strategicValue = 0;
    let futureMarginalGainChange = 0;
    let confidence = match.confidence || "parsed";
    const riskFlags = [];
    let blockedReason = null;
    let reason = match.explanation;
    if (match.effectType === "building_tier_multiplier") {
      const affectedIds = normalizeArray(upgrade.affectedBuildings).length ? normalizeArray(upgrade.affectedBuildings) : inferAffectedBuildings(upgrade.name);
      const affectedCps = affectedIds.length ? sum(affectedIds.map((id) => safeNonNegative(buildingModel.buildingEffectiveCps[id], 0))) : economyModel.baseCps * 0.1;
      directCpsGain = affectedCps * Math.max(0, multiplier - 1);
      effectiveCpsGain = directCpsGain;
      futureMarginalGainChange = directCpsGain * 0.1 * config.terminalCpsValueSeconds;
      confidence = affectedIds.length || numberOrNull(upgrade.multiplier) != null ? "high" : "heuristic";
    } else if (match.effectType === "global_cps_multiplier") {
      directCpsGain = economyModel.baseCps * Math.max(0.01, multiplier - 1);
      effectiveCpsGain = directCpsGain;
      futureMarginalGainChange = directCpsGain * 0.05 * config.terminalCpsValueSeconds;
    } else if (match.effectType === "kitten_milk_multiplier") {
      directCpsGain = achievementMilkModel.marginalCpsGainFromKittenUpgrade;
      effectiveCpsGain = directCpsGain;
      breakdown.kittenGain = directCpsGain * config.terminalCpsValueSeconds;
      breakdown.milkGain = achievementMilkModel.milk * directCpsGain;
      futureMarginalGainChange = achievementMilkModel.marginalCpsGainFromOneAchievement * config.terminalCpsValueSeconds;
      confidence = "parsed";
    } else if (match.effectType === "synergy_upgrade") {
      const ids = inferAffectedBuildings(upgrade.name);
      const affectedCps = ids.length ? sum(ids.map((id) => safeNonNegative(buildingModel.buildingEffectiveCps[id], 0))) : economyModel.baseCps * 0.2;
      directCpsGain = affectedCps * 0.05;
      effectiveCpsGain = directCpsGain;
      chainCpsGain = directCpsGain * 0.25;
      futureMarginalGainChange = chainCpsGain * config.terminalCpsValueSeconds;
    } else if (match.effectType === "golden_cookie_upgrade") {
      breakdown.shimmerEVGain = economyModel.baseCps * 600;
      breakdown.comboEVGain = economyModel.baseCps * 300;
      strategicValue = breakdown.shimmerEVGain + breakdown.comboEVGain;
    } else if (match.effectType === "research_upgrade") {
      breakdown.researchRouteGain = economyModel.baseCps * 900;
      breakdown.wrinklerEVGain = economyModel.baseCps * 600;
      breakdown.unlockGain = economyModel.baseCps * 300;
      chainCpsGain = economyModel.baseCps * 0.01;
      strategicValue = breakdown.researchRouteGain + breakdown.wrinklerEVGain + breakdown.unlockGain;
    } else if (match.effectType === "season_drop") {
      breakdown.seasonRouteGain = economyModel.baseCps * 600;
      breakdown.achievementGain = achievementMilkModel.marginalCpsGainFromOneAchievement * 600;
      strategicValue = breakdown.seasonRouteGain + breakdown.achievementGain;
    } else if (match.effectType === "heavenly_upgrade") {
      breakdown.heavenlyRouteGain = Math.max(economyModel.cookiesBakedAllTime || 0, economyModel.baseCps * 3600) * 0.005;
      breakdown.ascensionRouteGain = breakdown.heavenlyRouteGain;
      strategicValue = breakdown.heavenlyRouteGain;
    } else if (match.effectType === "toggle_upgrade") {
      confidence = "unsafe";
      riskFlags.push(RISK_FLAGS.unsafeToggle);
      blockedReason = "toggle upgrades are non-executable by default";
    } else if (match.effectType === "click_upgrade") {
      breakdown.clickGain = safeNonNegative(economyModel.effectiveClickCps, 0) * Math.max(0.05, multiplier - 1);
      breakdown.comboEVGain = breakdown.clickGain * 777 * 10;
      strategicValue = breakdown.clickGain * config.terminalCpsValueSeconds + breakdown.comboEVGain;
    } else {
      confidence = "unknown";
      riskFlags.push(RISK_FLAGS.unknownUpgradeEffect);
      blockedReason = "unknown upgrade effect is blocked from execution";
      reason = "Upgrade effect is unknown and preserved only for diagnostics.";
    }
    if (match.effectType !== "unknown_upgrade" && match.effectType !== "toggle_upgrade") {
      strategicValue += breakdown.shimmerEVGain + breakdown.comboEVGain + breakdown.researchRouteGain + breakdown.seasonRouteGain + breakdown.heavenlyRouteGain + breakdown.kittenGain + futureMarginalGainChange;
    }
    return {
      directCpsGain,
      effectiveCpsGain: effectiveCpsGain || directCpsGain + chainCpsGain,
      chainCpsGain,
      strategicValue,
      futureMarginalGainChange,
      breakdown,
      confidence,
      riskFlags,
      reason,
      blockedReason
    };
  }

  function defaultMultiplierForEffect(effectType) {
    if (effectType === "global_cps_multiplier") return 1.05;
    if (effectType === "building_tier_multiplier") return 2;
    if (effectType === "kitten_milk_multiplier") return 1.1;
    if (effectType === "click_upgrade") return 1.1;
    return 1;
  }

  function applyReserveToCandidate(candidate, reserveModel, economyModel, config) {
    const cost = safeNonNegative(candidate.cost, 0);
    const projectedWaitIncome = candidate.isReserveRestoring
      ? integrateIncomeForSeconds(economyModel.incomeProjectionSegments, finiteOr(candidate.timeToComplete, 0), economyModel.totalEffectiveLongIncome)
      : 0;
    const bankAfterCandidatePurchase = candidate.isReserveRestoring
      ? economyModel.bank + projectedWaitIncome
      : candidate.type === "wait" || candidate.type === "combo" && cost === 0
        ? economyModel.bank
        : economyModel.bank - cost;
    const reserveShortfallBefore = Math.max(0, reserveModel.softReserve - economyModel.bank);
    const reserveShortfallAfter = Math.max(0, reserveModel.softReserve - bankAfterCandidatePurchase);
    const hardShortfall = Math.max(0, reserveModel.hardReserve - bankAfterCandidatePurchase);
    const consumesReserve = candidate.isReserveConsuming === true;
    const restoresReserve = candidate.isReserveRestoring === true;
    const breaksHardReserve = consumesReserve && economyModel.bank >= reserveModel.hardReserve && bankAfterCandidatePurchase < reserveModel.hardReserve;
    const breaksSoftReserve = consumesReserve && bankAfterCandidatePurchase < reserveModel.softReserve;
    const softShortfall = breaksSoftReserve ? reserveShortfallAfter : 0;
    const expectedLuckyLoss = breaksSoftReserve ? reserveModel.luckyReserve.expectedLuckyLossAtEmptyBank * clamp01(softShortfall / Math.max(1, reserveModel.softReserve)) : 0;
    const expectedFrenzyLuckyLoss = breaksSoftReserve ? reserveModel.frenzyLuckyReserveTarget * 0.002 * clamp01(softShortfall / Math.max(1, reserveModel.softReserve)) : 0;
    const expectedComboReadinessLoss = breaksSoftReserve ? softShortfall * 0.02 : 0;
    const chainDelayCost = candidate.type === "chain" && breaksSoftReserve ? softShortfall * 0.05 : 0;
    const safetyMarginLoss = breaksSoftReserve ? softShortfall * 0.01 : 0;
    const reserveOpportunityCost = expectedLuckyLoss + expectedFrenzyLuckyLoss + expectedComboReadinessLoss + chainDelayCost + safetyMarginLoss;
    const recoveredReserve = restoresReserve ? Math.max(0, reserveShortfallBefore - reserveShortfallAfter) : 0;
    const reserveRecoveryValue = restoresReserve && reserveShortfallBefore > 0
      ? Math.max(1, recoveredReserve) * (0.05 + reserveModel.captureRateUsed * 0.05) + reserveModel.luckyReserve.expectedLuckyLossAtEmptyBank * clamp01(recoveredReserve / Math.max(1, reserveModel.softReserve))
      : 0;
    const reservePenalty = restoresReserve ? 0 : reserveOpportunityCost +
      softShortfall * config.softReservePenaltyRatio +
      (breaksHardReserve ? hardShortfall * config.hardReserveBreakPenaltyRatio : 0);
    const riskFlags = [];
    if (breaksHardReserve) riskFlags.push(RISK_FLAGS.breaksHardReserve);
    if (breaksSoftReserve) riskFlags.push(RISK_FLAGS.breaksSoftReserve);
    return {
      bankAfterCandidatePurchase,
      breaksHardReserve,
      breaksSoftReserve,
      reserveShortfallBefore,
      reserveShortfallAfter,
      recoveredReserve,
      reserveRecoveryValue,
      reserveOpportunityCost,
      expectedLuckyLoss,
      expectedFrenzyLuckyLoss,
      expectedComboReadinessLoss,
      chainDelayCost,
      safetyMarginLoss,
      reservePenalty,
      riskFlags
    };
  }

  function estimateTimeToAfford(targetCost, currentBank, segments, fallbackRate) {
    const missing = Math.max(0, safeNonNegative(targetCost, 0) - safeNonNegative(currentBank, 0));
    if (missing <= 0) return 0;
    let earned = 0;
    for (const segment of segments || []) {
      const duration = Math.max(0, segment.endOffset - segment.startOffset);
      const segmentEarn = duration * safeNonNegative(segment.totalRate, 0);
      if (earned + segmentEarn >= missing) {
        const rate = safeNonNegative(segment.totalRate, 0);
        return rate > 0 ? segment.startOffset + (missing - earned) / rate : Infinity;
      }
      earned += segmentEarn;
    }
    const lastOffset = segments && segments.length ? segments[segments.length - 1].endOffset : 0;
    const rate = Math.max(0, safeNumber(fallbackRate, 0));
    if (rate <= 0) return Infinity;
    return lastOffset + (missing - earned) / rate;
  }

  function estimateSimpleEta(missing, rate) {
    const safeMissing = Math.max(0, safeNumber(missing, 0));
    const safeRate = Math.max(0, safeNumber(rate, 0));
    if (safeMissing <= 0) return 0;
    if (safeRate <= 0) return Infinity;
    return safeMissing / safeRate;
  }

  function normalizeFixedNumberArray(input, length, path, diagnostics) {
    if (!Array.isArray(input)) {
      diagnostics.missingFields.push(path);
      return Array.from({ length }, () => null);
    }
    const result = input.slice(0, length).map((value) => numberOrNull(value));
    while (result.length < length) {
      result.push(null);
      diagnostics.missingFields.push(`${path}.${result.length - 1}`);
    }
    return result;
  }

  function normalizeBulkGroup(group, length, diagnostics, path) {
    const safeGroup = isPlainObject(group) ? group : {};
    return {
      buy1: normalizeFixedNumberArray(safeGroup.buy1, length, `${path}.buy1`, diagnostics),
      buy10: normalizeFixedNumberArray(safeGroup.buy10, length, `${path}.buy10`, diagnostics),
      buy100: normalizeFixedNumberArray(safeGroup.buy100, length, `${path}.buy100`, diagnostics),
      buyMax: normalizeFixedNumberArray(safeGroup.buyMax, length, `${path}.buyMax`, diagnostics)
    };
  }

  function normalizeArray(value) {
    return Array.isArray(value) ? value.slice() : [];
  }

  function normalizeUpgradeList(list, sourceState) {
    return normalizeArray(list).map((item, index) => ({
      id: item.id == null ? null : item.id,
      name: item.name || `upgrade:${sourceState}:${index}`,
      pool: item.pool || null,
      type: item.type || item.effectType || null,
      price: safeNonNegative(item.price, null),
      order: safeNonNegative(item.order, null),
      effectModel: isPlainObject(item.effectModel) ? clonePlain(item.effectModel) : null,
      effectType: item.effectType || null,
      affectedBuildings: normalizeArray(item.affectedBuildings),
      multiplier: numberOrNull(item.multiplier),
      effectMultiplier: numberOrNull(item.effectMultiplier),
      kittenFactor: numberOrNull(item.kittenFactor),
      buildingId: numberOrNull(item.buildingId),
      unlockCondition: item.unlockCondition || null,
      isToggle: item.isToggle === true,
      isSeasonal: item.isSeasonal === true,
      isHeavenly: item.isHeavenly === true,
      isResearch: item.isResearch === true,
      isFortune: item.isFortune === true,
      isCookieUpgrade: item.isCookieUpgrade === true,
      isKittenUpgrade: item.isKittenUpgrade === true,
      isGoldenCookieUpgrade: item.isGoldenCookieUpgrade === true,
      state: item.state || sourceState,
      prerequisiteActions: normalizeArray(item.prerequisiteActions),
      prerequisiteCost: safeNonNegative(item.prerequisiteCost, 0),
      timeToUnlock: safeNonNegative(item.timeToUnlock, null),
      confidence: item.confidence || "parsed"
    }));
  }

  function buildUpgradePriceMap(upgradeState, globalMultiplier, upgradeMultipliers, discountMultiplier, debuffMultiplier, priceBuffMultiplier) {
    const lists = [
      upgradeState.storeUpgrades,
      upgradeState.affordableStoreUpgrades,
      upgradeState.visibleButUnaffordableUpgrades,
      upgradeState.lockedKnownUpgrades,
      upgradeState.upgradeMetadata
    ].flatMap(normalizeArray);
    const realUpgradeCost = {};
    const costBreakdown = [];
    const riskFlags = [];
    lists.forEach((upgrade, index) => {
      const id = upgrade.id == null ? upgrade.name || `upgrade:${index}` : upgrade.id;
      const basePrice = safeNonNegative(upgrade.price, null);
      const localMultiplier = globalMultiplier * multiplierOrOne(upgradeMultipliers[index]) * discountMultiplier * debuffMultiplier * priceBuffMultiplier;
      const price = basePrice == null ? null : basePrice * localMultiplier;
      if (price == null) riskFlags.push(`upgrade_${id}_missing_price`);
      realUpgradeCost[id] = price;
      costBreakdown.push({
        id,
        name: upgrade.name || `upgrade:${id}`,
        basePrice,
        localMultiplier,
        price,
        confidence: price == null ? "unknown" : "high",
        riskFlags: price == null ? [RISK_FLAGS.invalidCost] : []
      });
    });
    return {
      realUpgradeCost,
      costBreakdown,
      confidence: aggregateConfidence(costBreakdown.map((item) => item.confidence)),
      riskFlags
    };
  }

  function getUpgradePriceInfo(priceModel, upgrade) {
    const id = upgrade.id == null ? upgrade.name : upgrade.id;
    const fromMap = priceModel.realUpgradeCost[id];
    const price = fromMap == null ? safeNonNegative(upgrade.price, 0) : safeNonNegative(fromMap, 0);
    const confidence = fromMap == null && numberOrNull(upgrade.price) == null ? "unknown" : "high";
    return {
      price,
      confidence,
      riskFlags: confidence === "unknown" ? [RISK_FLAGS.invalidCost] : []
    };
  }

  function normalizeUpgradeChain(chain, index) {
    return {
      targetUpgrade: chain.targetUpgrade || chain.target || `chain:${index}`,
      requiredActions: normalizeArray(chain.requiredActions),
      totalCost: safeNonNegative(chain.totalCost, 0),
      totalExpectedGain: safeNonNegative(chain.totalExpectedGain, 0),
      unlockDepth: safeNonNegative(chain.unlockDepth, 1),
      priority: safeNonNegative(chain.priority, 0),
      reason: chain.reason || "Explicit upgrade chain from gameState.",
      confidence: chain.confidence || "parsed",
      riskFlags: normalizeArray(chain.riskFlags)
    };
  }

  function buildUpgradeChainFromCandidate(candidate, buildingModel, economyModel) {
    return {
      targetUpgrade: candidate.name,
      requiredActions: candidate.prerequisiteActions.length ? candidate.prerequisiteActions : ["earn_cookies", "satisfy_unlock_condition"],
      totalCost: candidate.totalCostToReach,
      totalExpectedGain: candidate.directCpsGain * 3600 + candidate.chainCpsGain * 3600 + candidate.strategicValue,
      unlockDepth: candidate.state === "locked_but_worth_unlocking" ? 2 : 1,
      priority: candidate.strategicValue,
      reason: `Chain target ${candidate.name} has modeled value from prerequisite actions, target gain and route value.`,
      confidence: candidate.confidence,
      riskFlags: candidate.riskFlags.slice()
    };
  }

  function compareCandidates(left, right) {
    if (left.executionPriority !== right.executionPriority) return left.executionPriority - right.executionPriority;
    if (right.normalizedScore !== left.normalizedScore) return right.normalizedScore - left.normalizedScore;
    if (right.score !== left.score) return right.score - left.score;
    return confidenceWeight(right.confidence) - confidenceWeight(left.confidence);
  }

  function limitByScoreSeed(candidates, limit) {
    return candidates
      .sort((left, right) => (right.effectiveCpsGain || 0) / Math.max(1, right.cost || 1) - (left.effectiveCpsGain || 0) / Math.max(1, left.cost || 1))
      .slice(0, limit);
  }

  function summarizeTopCandidates(candidateState) {
    const result = {};
    ["buildingCandidates", "upgradeCandidates", "chainCandidates", "comboCandidates", "waitCandidates"].forEach((key) => {
      result[key] = normalizeArray(candidateState[key])
        .slice()
        .sort(compareCandidates)
        .slice(0, 5)
        .map((candidate) => ({
          id: candidate.id,
          action: candidate.action,
          score: candidate.score,
          confidence: candidate.confidence,
          reason: candidate.reason,
          blockedReason: candidate.blockedReason || null
        }));
    });
    return result;
  }

  function collectBlockedCandidates(candidateState) {
    return normalizeArray(candidateState.allCandidates)
      .filter((candidate) => candidate.executable === false)
      .map((candidate) => ({
        id: candidate.id,
        action: candidate.action,
        blockedReason: candidate.blockedReason,
        riskFlags: candidate.riskFlags,
        confidence: candidate.confidence
      }));
  }

  function summarizeConfidence(modelState, candidateState) {
    const counts = {};
    Object.values(modelState).forEach((model) => {
      const confidence = model && model.confidence ? model.confidence : "unknown";
      counts[confidence] = (counts[confidence] || 0) + 1;
    });
    normalizeArray(candidateState.allCandidates).forEach((candidate) => {
      counts[candidate.confidence] = (counts[candidate.confidence] || 0) + 1;
    });
    return counts;
  }

  function summarizeRisks(modelState, candidateState, diagnostics) {
    const counts = {};
    const add = (flag) => {
      if (!flag) return;
      counts[flag] = (counts[flag] || 0) + 1;
    };
    normalizeArray(diagnostics.riskFlags).forEach(add);
    Object.values(modelState).forEach((model) => normalizeArray(model && model.riskFlags).forEach(add));
    normalizeArray(candidateState.allCandidates).forEach((candidate) => normalizeArray(candidate.riskFlags).forEach(add));
    return counts;
  }

  function finalizeDiagnostics(diagnostics, normalized, modelState, candidateState, searchResult, bestCandidate) {
    diagnostics.topCandidatesByType = summarizeTopCandidates(candidateState);
    diagnostics.blockedCandidates = collectBlockedCandidates(candidateState);
    diagnostics.confidenceSummary = summarizeConfidence(modelState, candidateState);
    diagnostics.riskSummary = summarizeRisks(modelState, candidateState, diagnostics);
    diagnostics.decisionTrace = buildDecisionTrace(normalized, modelState, candidateState, searchResult, bestCandidate);
    diagnostics.modelWarnings = buildModelWarnings(normalized, modelState, candidateState, searchResult);
    diagnostics.scoreAudit = buildScoreAudit(candidateState);
    diagnostics.transitionAudit = normalizeArray(searchResult.pathAudits).map((audit) => ({
      action: audit.action,
      before: audit.before,
      after: audit.after,
      diff: audit.diff,
      scoreBefore: audit.scoreBefore,
      scoreAfter: audit.scoreAfter,
      cumulativeScore: audit.cumulativeScore,
      explanation: audit.explanation,
      confidence: audit.diff ? audit.diff.confidence : "unknown",
      riskFlags: audit.riskFlags
    }));
    diagnostics.reserveAudit = buildReserveAudit(modelState, candidateState);
    diagnostics.searchAudit = buildSearchAudit(searchResult);
    diagnostics.candidateAudit = {
      counts: {
        building: candidateState.buildingCandidates.length,
        upgrade: candidateState.upgradeCandidates.length,
        chain: candidateState.chainCandidates.length,
        combo: candidateState.comboCandidates.length,
        wait: candidateState.waitCandidates.length,
        blocked: diagnostics.blockedCandidates.length
      },
      topCandidatesByType: diagnostics.topCandidatesByType
    };
    diagnostics.whyBlocked = diagnostics.blockedCandidates.map(explainBlockedCandidate);
    diagnostics.whyWait = explainWhyWait(candidateState, bestCandidate);
    diagnostics.whyReserve = explainWhyReserve(modelState, candidateState, bestCandidate);
    diagnostics.whyNotBuyNow = explainWhyNotBuyNow(candidateState, modelState, bestCandidate);
    diagnostics.whyThisCandidate = explainWhyThisCandidate(bestCandidate, searchResult);
    diagnostics.explanation = buildDiagnosticsExplanation(diagnostics, bestCandidate);
  }

  function buildDecisionTrace(normalized, modelState, candidateState, searchResult, bestCandidate) {
    const blocked = collectBlockedCandidates(candidateState);
    const step = (index, title, summary, data) => ({ step: index, title, summary, data });
    return [
      step(1, "normalized_state", "Normalized state summary, missing fields, stale fields and risk flags.", normalized.summary),
      step(2, "economy", `Bank ${formatNumber(modelState.economyModel.bank)}, base CpS ${formatNumber(modelState.economyModel.baseCps)}, live CpS ${formatNumber(modelState.economyModel.liveCps)}.`, {
        cookies: modelState.economyModel.cookies,
        bank: modelState.economyModel.bank,
        baseCps: modelState.economyModel.baseCps,
        liveCps: modelState.economyModel.liveCps,
        totalEffectiveLongIncome: modelState.economyModel.totalEffectiveLongIncome,
        totalEffectiveShortIncome: modelState.economyModel.totalEffectiveShortIncome
      }),
      step(3, "reserve", modelState.bankReserveModel.reserveShortfall > 0 ? `Reserve shortfall ${formatNumber(modelState.bankReserveModel.reserveShortfall)}.` : "Reserve target is satisfied.", {
        bank: modelState.economyModel.bank,
        hardReserve: modelState.bankReserveModel.hardReserve,
        softReserve: modelState.bankReserveModel.softReserve,
        targetCookies: modelState.bankReserveModel.targetCookies,
        reason: modelState.bankReserveModel.reason,
        reserveSatisfied: modelState.bankReserveModel.reserveSatisfied,
        reserveShortfall: modelState.bankReserveModel.reserveShortfall
      }),
      step(4, "buffs", modelState.buffModel.comboState.isComboActive ? "Combo window is active." : "No modeled combo window is active.", {
        buffs: modelState.buffModel.buffs,
        comboState: modelState.buffModel.comboState,
        multipliers: modelState.buffModel.buffMultipliers
      }),
      step(5, "top_building_candidates", candidateState.buildingCandidates.length ? "Top building candidates after typed scoring." : "No building candidates generated.", summarizeCandidateList(candidateState.buildingCandidates.slice().sort(compareCandidates).slice(0, 5))),
      step(6, "top_upgrade_candidates", candidateState.upgradeCandidates.length ? "Top upgrade candidates after registry scoring." : "No upgrade candidates generated.", summarizeCandidateList(candidateState.upgradeCandidates.slice().sort(compareCandidates).slice(0, 5))),
      step(7, "top_chain_candidates", candidateState.chainCandidates.length ? "Top chain candidates." : "No chain candidates generated.", summarizeCandidateList(candidateState.chainCandidates.slice().sort(compareCandidates).slice(0, 5))),
      step(8, "top_wait_candidates", candidateState.waitCandidates.length ? "Top wait and reserve-restoring candidates." : "No wait candidates generated.", summarizeCandidateList(candidateState.waitCandidates.slice().sort(compareCandidates).slice(0, 5))),
      step(9, "top_combo_candidates", candidateState.comboCandidates.length ? "Top combo candidates." : "No combo candidates generated.", summarizeCandidateList(candidateState.comboCandidates.slice().sort(compareCandidates).slice(0, 5))),
      step(10, "blocked_candidates", blocked.length ? `${blocked.length} candidate(s) blocked by safety, reserve, confidence or risk rules.` : "No candidates blocked.", blocked.slice(0, 12).map((candidate) => ({
        id: candidate.id,
        type: candidate.type,
        blockedReason: candidate.blockedReason,
        riskFlags: candidate.riskFlags,
        confidence: candidate.confidence
      }))),
      step(11, "search_result", searchResult.bestCandidate ? `Search selected first action ${searchResult.bestCandidate.id}.` : "Search found no executable path.", {
        algorithm: searchResult.algorithm,
        depth: searchResult.depth,
        beamWidth: searchResult.beamWidth,
        expandedNodeCount: searchResult.expandedNodeCount,
        truncated: searchResult.truncated,
        bestPath: searchResult.bestPath ? searchResult.bestPath.path.map((candidate) => candidate.id) : []
      }),
      step(12, "selected_best_candidate", bestCandidate ? `Selected ${bestCandidate.id} with score ${formatNumber(bestCandidate.score)}.` : "No executable best candidate selected.", bestCandidate ? summarizeCandidateList([bestCandidate])[0] : null)
    ];
  }

  function buildModelWarnings(normalized, modelState, candidateState, searchResult) {
    const warnings = [];
    if (modelState.economyModel.baseCps > 0 && Math.abs(modelState.economyModel.liveCps / modelState.economyModel.baseCps - 1) > 2) warnings.push("liveCps differs greatly from baseCps");
    if (normalizeArray(normalized.summary.riskFlags).includes("base_cps_from_raw_cps")) warnings.push("baseCps missing and derived from rawCps");
    if (normalizeArray(normalized.summary.riskFlags).includes(RISK_FLAGS.liveCpsPollution)) warnings.push("baseCps missing and set to 0");
    if (modelState.buildingModel.confidence === "heuristic") warnings.push("buildingEffectiveCps estimated from naked building cps");
    if (candidateState.upgradeCandidates.filter((candidate) => candidate.confidence === "unknown").length >= 3) warnings.push("many upgrade effects unknown");
    if (modelState.bankReserveModel.confidence === "heuristic") warnings.push("reserve target heuristic");
    if (searchResult.truncated) warnings.push("search truncated");
    if (normalizeArray(normalized.summary.riskFlags).includes(RISK_FLAGS.moddedGameRisk)) warnings.push("modded game detected");
    if (normalizeArray(normalized.summary.riskFlags).includes(RISK_FLAGS.staleSnapshot)) warnings.push("stale snapshot detected");
    if (modelState.buffModel.comboState.isComboActive && candidateState.comboCandidates.every((candidate) => candidate.executable === false)) warnings.push("combo active but combo candidates blocked");
    if (candidateState.purchaseCandidates.length && candidateState.purchaseCandidates.every((candidate) => candidate.breaksHardReserve)) warnings.push("hard reserve violated by all purchase candidates");
    if (getPath(modelState, ["grandmapocalypseModel", "wrinklerValue", "idleHoldMode"])) warnings.push("idle mode preserves wrinklers because modeled long-term hold value is at least immediate pop value");
    if (!selectExecutableCandidates(candidateState.allCandidates).length) warnings.push("no executable candidate found");
    return warnings;
  }

  function buildScoreAudit(candidateState) {
    return normalizeArray(candidateState.allCandidates).slice().sort(compareCandidates).slice(0, 30).map((candidate) => ({
      candidateId: candidate.id,
      type: candidate.type,
      action: candidate.action,
      candidateKind: candidate.candidateKind || null,
      positive: candidate.scoreBreakdown ? candidate.scoreBreakdown.positive : {},
      negative: candidate.scoreBreakdown ? candidate.scoreBreakdown.negative : {},
      rawScore: candidate.rawScore,
      normalizedScore: candidate.normalizedScore,
      executionPriority: candidate.executionPriority,
      executable: candidate.executable,
      blockedReason: candidate.blockedReason,
      confidence: candidate.confidence,
      riskFlags: candidate.riskFlags,
      reason: candidate.reason
    }));
  }

  function buildReserveAudit(modelState, candidateState) {
    const restoring = normalizeArray(candidateState.allCandidates).filter((candidate) => candidate.isReserveRestoring);
    const consuming = normalizeArray(candidateState.allCandidates).filter((candidate) => candidate.isReserveConsuming);
    return {
      currentBank: modelState.economyModel.bank,
      hardReserve: modelState.bankReserveModel.hardReserve,
      softReserve: modelState.bankReserveModel.softReserve,
      targetCookies: modelState.bankReserveModel.targetCookies,
      reserveReason: modelState.bankReserveModel.reason,
      luckyReserveTarget: modelState.bankReserveModel.luckyReserveTarget,
      frenzyLuckyReserveTarget: modelState.bankReserveModel.frenzyLuckyReserveTarget,
      comboReserveTarget: modelState.bankReserveModel.comboReserveTarget,
      chainReserveTarget: modelState.bankReserveModel.chainReserveTarget,
      manualReserveTarget: modelState.bankReserveModel.manualReserveTarget,
      reserveShortfall: modelState.bankReserveModel.reserveShortfall,
      reserveWaitCandidates: restoring.map((candidate) => ({ id: candidate.id, target: candidate.target, waitTime: candidate.timeToComplete, reserveRecoveryValue: candidate.reserveRecoveryValue, waitOpportunityCost: candidate.waitOpportunityCost, score: candidate.score })),
      blockedReserveConsumingCandidates: consuming.filter((candidate) => candidate.executable === false).map((candidate) => ({ id: candidate.id, type: candidate.type, blockedReason: candidate.blockedReason, riskFlags: candidate.riskFlags, reservePenalty: candidate.reservePenalty })),
      allowedReserveConsumingCandidates: consuming.filter((candidate) => candidate.executable !== false).map((candidate) => ({ id: candidate.id, type: candidate.type, reservePenalty: candidate.reservePenalty, reserveShortfallAfter: candidate.reserveShortfallAfter })),
      reserveWaitScoreExplanation: restoring.map((candidate) => `${candidate.id}: recovery=${formatNumber(candidate.reserveRecoveryValue)} opportunityCost=${formatNumber(candidate.waitOpportunityCost)}`)
    };
  }

  function buildSearchAudit(searchResult) {
    return {
      algorithm: searchResult.algorithm,
      depth: searchResult.depth,
      beamWidth: searchResult.beamWidth,
      expandedNodeCount: searchResult.expandedNodeCount,
      truncated: searchResult.truncated,
      truncationReason: searchResult.truncationReason,
      rootCandidateSummary: searchResult.rootCandidateSummary,
      perDepthCandidateSummaries: searchResult.perDepthCandidateSummaries || [],
      bestPathSummary: searchResult.bestPath ? { score: searchResult.bestPath.score, path: searchResult.bestPath.path.map((candidate) => candidate.id), activeRisks: searchResult.bestPath.activeRisks } : null,
      rejectedPathSummary: normalizeArray(searchResult.paths).slice(1).map((node) => ({ score: node.score, path: node.path.map((candidate) => candidate.id), activeRisks: node.activeRisks })),
      finalNodeSummary: searchResult.finalNodeSummary,
      explanation: searchResult.explanation
    };
  }

  function explainWhyWait(candidateState, bestCandidate) {
    if (bestCandidate && bestCandidate.type === "wait") {
      const bestProduction = findBestAffordableProductionCandidate(candidateState.buildingCandidates, { economyModel: { bank: Infinity } });
      return `Wait target=${safeId(bestCandidate.target)} waitTime=${formatNumber(bestCandidate.timeToComplete)} reserveRecoveryValue=${formatNumber(bestCandidate.reserveRecoveryValue)} waitOpportunityCost=${formatNumber(bestCandidate.waitOpportunityCost)} expectedLuckyRecovery=${formatNumber(getPath(bestCandidate, ["scoreBreakdown", "positive", "expectedLuckyRecovery"]))} expectedComboReadinessRecovery=${formatNumber(getPath(bestCandidate, ["scoreBreakdown", "positive", "expectedComboReadinessRecovery"]))} targetValue=${formatNumber(getPath(bestCandidate, ["scoreBreakdown", "positive", "targetValue"]))}. Waiting beats buying now because wait score ${formatNumber(bestCandidate.score)} is compared against production ${bestProduction ? `${bestProduction.id} score ${formatNumber(bestProduction.score)}` : "none"}. ${bestCandidate.reason}`;
    }
    const wait = normalizeArray(candidateState.waitCandidates).slice().sort(compareCandidates)[0];
    return wait ? `Top wait candidate ${wait.id}: ${wait.reason}` : "No wait candidate had positive modeled value.";
  }

  function explainWhyReserve(modelState, candidateState, bestCandidate) {
    if (modelState.bankReserveModel.reserveShortfall <= 0) return "Reserve target is currently satisfied.";
    const reserve = normalizeArray(candidateState.waitCandidates).find((candidate) => candidate.isReserveRestoring);
    const expectedRecoveryTime = reserve ? reserve.timeToComplete : estimateTimeToAfford(modelState.bankReserveModel.softReserve, modelState.economyModel.bank, modelState.economyModel.incomeProjectionSegments, modelState.economyModel.totalEffectiveLongIncome);
    const purchasesBlocked = normalizeArray(candidateState.allCandidates).some((candidate) => candidate.isReserveConsuming && candidate.executable === false && normalizeArray(candidate.riskFlags).includes(RISK_FLAGS.breaksHardReserve));
    return `Reserve currentBank=${formatNumber(modelState.economyModel.bank)} hardReserve=${formatNumber(modelState.bankReserveModel.hardReserve)} softReserve=${formatNumber(modelState.bankReserveModel.softReserve)} targetReserve=${formatNumber(modelState.bankReserveModel.targetCookies)} reason=${modelState.bankReserveModel.reason} shortfall=${formatNumber(modelState.bankReserveModel.reserveShortfall)} expectedRecoveryTime=${formatNumber(expectedRecoveryTime)} purchasesBlocked=${purchasesBlocked} bestReserveRestoringCandidate=${reserve ? reserve.id : "none"}.`;
  }

  function explainWhyNotBuyNow(candidateState, modelState, bestCandidate) {
    if (bestCandidate && ["buy_building", "buy_upgrade"].includes(bestCandidate.action)) return "Best candidate is an immediate purchase.";
    const topProduction = normalizeArray(candidateState.buildingCandidates).filter((candidate) => candidate.cost <= modelState.economyModel.bank).sort(compareCandidates)[0];
    const topBlocked = normalizeArray(candidateState.purchaseCandidates).filter((candidate) => candidate.executable === false).sort(compareCandidates)[0];
    const comboWindowActive = modelState.buffModel.comboState.isComboActive === true;
    const ascensionPenalized = modelState.ascensionModel.ascensionPressure > 0.75;
    return `Top affordable production candidate=${topProduction ? topProduction.id : "none"} score=${formatNumber(topProduction && topProduction.score)} breaksReserve=${topProduction ? !!topProduction.breaksHardReserve || !!topProduction.breaksSoftReserve : "n/a"} comboWindowActive=${comboWindowActive} unknownOrUnsafeBlocked=${topBlocked ? `${topBlocked.id}:${topBlocked.confidence}` : "none"} ascensionPressurePenalizedLongPayback=${ascensionPenalized}. Final reason: ${bestCandidate ? `${bestCandidate.id} (${bestCandidate.action}) scored ${formatNumber(bestCandidate.score)} after reserve, timing, risk and confidence penalties.` : "no executable candidate"}`;
  }

  function explainBlockedCandidate(candidate) {
    const rule = inferSafetyRuleFromBlockedReason(candidate.blockedReason, candidate.riskFlags);
    return `${candidate.id} type=${candidate.type} blockedReason=${candidate.blockedReason || "none"} riskFlags=${safeId(candidate.riskFlags)} safetyRule=${rule} confidence=${candidate.confidence}`;
  }

  function inferSafetyRuleFromBlockedReason(blockedReason, riskFlags) {
    const text = String(blockedReason || "").toLowerCase();
    if (text.includes("hard reserve") || normalizeArray(riskFlags).includes(RISK_FLAGS.breaksHardReserve)) return "neverSpendBelowHardReserve";
    if (text.includes("autospell") || text.includes("spell")) return "autoSpellEnabled/spell safety";
    if (text.includes("sell") || text.includes("key building") || normalizeArray(riskFlags).includes(RISK_FLAGS.godzamokSellRisk)) return "doNotSellKeyBuildings";
    if (text.includes("unknown")) return "manualOverride or whitelist required";
    if (text.includes("unsafe")) return "allowUnsafeExecution/manualOverride required";
    if (text.includes("autopurchase")) return "autoPurchaseEnabled";
    return "candidate safety policy";
  }

  function explainWhyThisCandidate(bestCandidate, searchResult) {
    if (!bestCandidate) return "No candidate selected.";
    const positives = topNumericComponents(getPath(bestCandidate, ["scoreBreakdown", "positive"]));
    const negatives = topNumericComponents(getPath(bestCandidate, ["scoreBreakdown", "negative"]));
    const path = searchResult && searchResult.bestPath ? searchResult.bestPath.path.map((candidate) => candidate.id).join(" -> ") : "none";
    const transition = normalizeArray(searchResult && searchResult.pathAudits).find((audit) => audit.action === bestCandidate.id);
    return `Selected ${bestCandidate.id} action=${bestCandidate.action} type=${bestCandidate.type} score=${formatNumber(bestCandidate.score)} normalizedScore=${formatNumber(bestCandidate.normalizedScore)} executionPriority=${bestCandidate.executionPriority}. Top positive score components=${safeId(positives)}. Top negative score components=${safeId(negatives)}. Reserve impact bankAfter=${formatNumber(bestCandidate.bankAfterPurchase)} reservePenalty=${formatNumber(bestCandidate.reservePenalty)} shortfallAfter=${formatNumber(bestCandidate.reserveShortfallAfter)}. Transition summary=${transition ? transition.explanation : "no transition audit for selected first action"}. Search path=${path}.`;
  }

  function topNumericComponents(components) {
    return Object.entries(components || {})
      .filter((entry) => Number.isFinite(Number(entry[1])))
      .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))
      .slice(0, 5)
      .map(([key, value]) => ({ key, value }));
  }

  function buildDiagnosticsExplanation(diagnostics, bestCandidate) {
    if (!bestCandidate) return "Model completed, but every candidate was blocked or unavailable.";
    return `Best candidate ${bestCandidate.id} scored ${formatNumber(bestCandidate.score)} with confidence ${bestCandidate.confidence}. ${bestCandidate.reason}`;
  }

  function appendScoreReason(reason, candidate) {
    const parts = [reason || "Candidate scored by 2.0 model."];
    if (candidate.blockedReason) parts.push(`Blocked: ${candidate.blockedReason}.`);
    if (candidate.reservePenalty > 0) parts.push(`Reserve penalty ${formatNumber(candidate.reservePenalty)} applied.`);
    if (candidate.riskPenalty > 0) parts.push(`Risk/confidence penalty ${formatNumber(candidate.riskPenalty)} applied.`);
    parts.push(`Horizon net ${formatNumber(candidate.horizonNetValue)}, ROI ${formatNumber(candidate.roi)}, score ${formatNumber(candidate.score)}.`);
    return parts.join(" ");
  }

  function createComboReadinessLoss(candidate, modelState) {
    if (!modelState.buffModel.comboState.isComboActive) return 0;
    if (candidate.type === "combo") return 0;
    return modelState.buffModel.comboState.estimatedValue * 0.15;
  }

  function estimateOpportunityCost(candidate, modelState, activeSeconds) {
    const waitCost = candidate.type === "wait"
      ? modelState.economyModel.totalEffectiveLongIncome * Math.min(activeSeconds, safeNonNegative(candidate.timeToComplete, 0))
      : 0;
    return waitCost + createComboReadinessLoss(candidate, modelState);
  }

  function buildAchievementRewardValue(target, marginalCpsGain, milkGain, config) {
    const direct = safeNonNegative(target.rewardValue && target.rewardValue.direct, 0);
    const route = safeNonNegative(target.rewardValue && target.rewardValue.routeValue, marginalCpsGain * config.terminalCpsValueSeconds * 0.25);
    const future = safeNonNegative(target.rewardValue && target.rewardValue.futureUnlockValue, marginalCpsGain * config.terminalCpsValueSeconds * 0.1);
    const milk = milkGain * config.terminalCpsValueSeconds;
    const kitten = marginalCpsGain * config.terminalCpsValueSeconds;
    return {
      directAchievementValue: direct,
      milkGain: milk,
      kittenMultiplierGain: kitten,
      routeValue: route,
      futureUnlockValue: future,
      total: direct + milk + kitten + route + future
    };
  }

  function estimateGoldenCookieValue(economyModel, buffModel, bank) {
    const frenzyActive = buffModel.buffs.some((buff) => /frenzy/i.test(buff.name) && buff.remainingTime > 0 && !/click/i.test(buff.name));
    const luckyCap = frenzyActive ? economyModel.baseCps * 6300 : economyModel.baseCps * 900;
    const bankValue = safeNonNegative(bank, 0) * 0.15;
    const luckyValue = Math.min(luckyCap, bankValue);
    const frenzyValue = economyModel.baseCps * 7 * 77;
    return Math.max(luckyValue, frenzyValue * 0.25);
  }

  function estimateGoldenCookieHits(system, horizon) {
    const min = safeNonNegative(system.nextSpawnMin, 300);
    const max = safeNonNegative(system.nextSpawnMax, 900);
    const averageSpawn = Math.max(1, (min + max) / 2);
    return horizon / averageSpawn * clamp01(system.modeledCaptureRate);
  }

  function normalizeGoldenCookieSystem(system, normalized, economyModel, buffModel, config) {
    const safeSystem = isPlainObject(system) ? system : {};
    const clicked = safeNonNegative(safeSystem.clickedCount, 0);
    const missed = safeNonNegative(safeSystem.missedCount, 0);
    const observedCaptureRate = clicked + missed > 0 ? clicked / (clicked + missed) : 0.5;
    return {
      clickedCount: clicked,
      missedCount: missed,
      lastSpawnTime: safeNonNegative(safeSystem.lastSpawnTime, null),
      lastClickTime: safeNonNegative(safeSystem.lastClickTime, null),
      lastOutcome: safeSystem.lastOutcome || null,
      previousOutcome: safeSystem.previousOutcome || null,
      nextSpawnMin: safeNonNegative(safeSystem.nextSpawnMin, 300),
      nextSpawnMax: safeNonNegative(safeSystem.nextSpawnMax, 900),
      onScreenDuration: safeNonNegative(safeSystem.onScreenDuration, 13),
      effectDurationMultiplier: multiplierOrOne(safeSystem.effectDurationMultiplier),
      frequencyMultiplier: multiplierOrOne(safeSystem.frequencyMultiplier),
      observedCaptureRate,
      modeledCaptureRate: observedCaptureRate,
      expectedGoldenCookieHitsWithinHorizon: 0,
      expectedGoldenCookieValueWithinHorizon: 0,
      confidence: isPlainObject(system) ? "parsed" : "heuristic",
      riskFlags: []
    };
  }

  function normalizeWrathCookieSystem(system, normalized) {
    const safeSystem = isPlainObject(system) ? system : {};
    const wrathRate = safeNonNegative(safeSystem.wrathRate, inferWrathRate(normalized.states.grandmapocalypseState.grandmapocalypseStage));
    const unsafe = safeSystem.unsafeStateFlag === true || normalized.states.automationState.safetyRules && normalized.states.automationState.safetyRules.doNotClickWrathDuringUnsafeState !== false;
    return {
      wrathRate,
      clickPolicy: unsafe ? "avoid_unsafe_wrath" : "click_when_positive_or_combo_policy_allows",
      negativeOutcomeRisk: wrathRate * 0.65,
      positiveOutcomeOpportunity: wrathRate * 0.35,
      grandmapocalypseStageDependency: normalizeGrandmapocalypseStage(normalized.states.grandmapocalypseState.grandmapocalypseStage),
      unsafeStateFlag: unsafe,
      confidence: isPlainObject(system) ? "parsed" : "heuristic",
      riskFlags: unsafe ? [RISK_FLAGS.wrathCookieRisk] : []
    };
  }

  function normalizeReindeerSystem(system, normalized, economyModel) {
    const safeSystem = isPlainObject(system) ? system : {};
    return {
      onScreenValue: safeNonNegative(safeSystem.onScreenValue, economyModel.baseCps * 60),
      spawnPatternEstimate: safeSystem.spawnPatternEstimate || "seasonal_random",
      seasonDependency: normalized.states.seasonState.currentSeason === "christmas",
      rewardValue: safeNonNegative(safeSystem.rewardValue, economyModel.baseCps * 60),
      clickPolicy: "click_when_on_screen",
      confidence: isPlainObject(system) ? "parsed" : "heuristic"
    };
  }

  function normalizeShimmer(shimmer, index, economyModel, buffModel) {
    const type = shimmer.type || "golden_cookie";
    const expectedValue = safeNonNegative(shimmer.expectedValue, inferShimmerValue(type, economyModel, buffModel));
    const isWrath = type === "wrath_cookie";
    return {
      id: shimmer.id || `${type}:${index}`,
      type,
      spawnSource: shimmer.spawnSource || "unknown",
      spawnTime: safeNonNegative(shimmer.spawnTime, null),
      duration: safeNonNegative(shimmer.duration, null),
      remainingTime: safeNonNegative(shimmer.remainingTime, safeNonNegative(shimmer.duration, 0)),
      position: shimmer.position || null,
      predictedOutcome: shimmer.predictedOutcome || null,
      shouldClick: shimmer.shouldClick !== false && !isWrath,
      expectedValue,
      risk: isWrath ? "wrath_cookie_outcome" : null,
      reason: isWrath ? "Wrath cookie click requires safety policy." : "Positive shimmer can be clicked for expected value.",
      confidence: shimmer.confidence || "heuristic",
      riskFlags: isWrath ? [RISK_FLAGS.wrathCookieRisk] : []
    };
  }

  function modelWrinkler(wrinkler, index, economyModel) {
    const suckedCookies = safeNonNegative(wrinkler.suckedCookies, 0);
    const isShiny = wrinkler.isShiny === true || wrinkler.type === "shiny";
    const rewardMultiplier = isShiny ? 3.3 : 1.1;
    const rewardIfPopped = safeNonNegative(wrinkler.rewardIfPopped, suckedCookies * rewardMultiplier);
    return {
      id: wrinkler.id || `wrinkler:${index}`,
      phase: wrinkler.phase || "absent",
      hp: safeNonNegative(wrinkler.hp, null),
      type: isShiny ? "shiny" : wrinkler.type || "normal",
      isShiny,
      suckedCookies,
      rewardIfPopped,
      isSucking: wrinkler.isSucking === true || wrinkler.phase === "sucking",
      position: wrinkler.position || null,
      currentPopValue: rewardIfPopped,
      longRunEffectiveCps: economyModel.baseCps * 0.005 * rewardMultiplier,
      shortTermVisibleCpsLoss: economyModel.baseCps * 0.05,
      liquidityValue: rewardIfPopped,
      holdValue: suckedCookies * 0.1,
      popNowValue: rewardIfPopped,
      popRisk: isShiny ? "shiny_wrinkler_protection" : null,
      confidence: wrinkler.rewardIfPopped == null ? "heuristic" : "high"
    };
  }

  function normalizePledgeState(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      active: safeState.active === true,
      remainingTime: safeNonNegative(safeState.remainingTime, 0),
      canBuyPledge: safeState.canBuyPledge === true,
      pledgeCost: safeNonNegative(safeState.pledgeCost, null)
    };
  }

  function normalizeCovenantState(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      active: safeState.active === true,
      cpsPenalty: safeNonNegative(safeState.cpsPenalty, 0),
      canRevoke: safeState.canRevoke === true,
      revokeCost: safeNonNegative(safeState.revokeCost, null)
    };
  }

  function normalizeSpiritEffects(effects) {
    const safeEffects = isPlainObject(effects) ? effects : {};
    return {
      cpsMultiplier: multiplierOrOne(safeEffects.cpsMultiplier),
      milkMultiplier: multiplierOrOne(safeEffects.milkMultiplier),
      buildingMultiplier: multiplierOrOne(safeEffects.buildingMultiplier),
      goldenCookieModifier: multiplierOrOne(safeEffects.goldenCookieModifier),
      wrinklerModifier: multiplierOrOne(safeEffects.wrinklerModifier),
      clickModifier: multiplierOrOne(safeEffects.clickModifier),
      priceModifier: multiplierOrOne(safeEffects.priceModifier)
    };
  }

  function findGodzamokSlot(slots) {
    for (const slot of ["diamond", "ruby", "jade"]) {
      if (/godzamok/i.test(String(slots[slot] || ""))) return slot;
    }
    return null;
  }

  function buildGodzamokSellPlan(buildingId, slot, buildingModel, economyModel, priceModel, normalized) {
    const rate = slot === "diamond" ? 0.01 : slot === "ruby" ? 0.005 : slot === "jade" ? 0.0025 : 0;
    const efficiency = buildingModel.sellEfficiency[buildingId];
    const sellCount = slot ? efficiency.sellCount : 0;
    const clickBurstGain = sellCount * rate * safeNonNegative(economyModel.cookiesPerClick, 0) * 10 * safeNonNegative(normalized.math.clicksPerSecond, 0);
    const cookiesGained = efficiency.cookiesReturned;
    const lostCpsDuringRecovery = efficiency.cpsLost * 300;
    const buyBackPremium = Math.max(0, efficiency.buyBackCost - cookiesGained);
    const brokenThresholdPenalty = efficiency.cpsContribution > 0.1 ? economyModel.baseCps * 60 : 0;
    const brokenUpgradeConditionPenalty = [2, 5, 6, 7].includes(buildingId) ? economyModel.baseCps * 120 : 0;
    const brokenComboSetupPenalty = slot ? 0 : economyModel.baseCps * 60;
    const netValue = clickBurstGain + cookiesGained - lostCpsDuringRecovery - buyBackPremium - brokenThresholdPenalty - brokenUpgradeConditionPenalty - brokenComboSetupPenalty;
    return {
      building: BUILDING_NAMES[buildingId],
      buildingId,
      sellCount,
      cpsLost: efficiency.cpsLost,
      cookiesGained,
      godzamokGain: sellCount * rate,
      buyBackCost: efficiency.buyBackCost,
      netValue,
      risk: netValue <= 0 ? "recovery_cost_exceeds_burst" : null,
      reason: netValue > 0 ? "Godzamok click burst exceeds recovery and buyback costs." : "Godzamok sale is kept for audit but net value is not positive.",
      confidence: "heuristic",
      riskFlags: [RISK_FLAGS.godzamokSellRisk]
    };
  }

  function normalizeSpellCosts(costs) {
    const safeCosts = isPlainObject(costs) ? costs : {};
    return {
      forceTheHandOfFate: safeNonNegative(safeCosts.forceTheHandOfFate, null),
      conjureBakedGoods: safeNonNegative(safeCosts.conjureBakedGoods, null),
      stretchTime: safeNonNegative(safeCosts.stretchTime, null),
      spontaneousEdifice: safeNonNegative(safeCosts.spontaneousEdifice, null),
      hagglerCharm: safeNonNegative(safeCosts.hagglerCharm, null),
      resurrectAbomination: safeNonNegative(safeCosts.resurrectAbomination, null),
      diminishIneptitude: safeNonNegative(safeCosts.diminishIneptitude, null),
      gamblerFeverDream: safeNonNegative(safeCosts.gamblerFeverDream, null)
    };
  }

  function normalizeSpellCastability(spellName, cost, state) {
    const currentMagic = safeNonNegative(state.currentMagic, 0);
    const affordableByMagic = cost != null && currentMagic >= cost;
    return {
      spellName,
      affordableByMagic,
      blockedByState: state.unlocked !== true,
      reason: state.unlocked !== true ? "Grimoire is locked." : affordableByMagic ? "Enough magic available." : "Insufficient magic.",
      confidence: cost == null ? "unknown" : "high"
    };
  }

  function normalizeCastHistory(history) {
    const safeHistory = isPlainObject(history) ? history : {};
    return {
      totalSpellsCast: safeNonNegative(safeHistory.totalSpellsCast, null),
      lastSpell: safeHistory.lastSpell || null,
      lastOutcome: safeHistory.lastOutcome || null,
      lastBackfire: safeHistory.lastBackfire === true,
      spellsCastThisAscension: safeNonNegative(safeHistory.spellsCastThisAscension, null)
    };
  }

  function normalizeLumpRefillState(state, economyModel, buffModel) {
    const safeState = isPlainObject(state) ? state : {};
    const refillComboValue = buffModel.comboState.isComboActive ? buffModel.comboState.estimatedValue : economyModel.baseCps * 300;
    return {
      canRefill: safeState.canRefill === true,
      lastRefillTime: safeNonNegative(safeState.lastRefillTime, null),
      refillCooldownRemaining: safeNonNegative(safeState.refillCooldownRemaining, null),
      refillOpportunityCost: economyModel.baseCps * 3600,
      refillComboValue,
      refillRisk: refillComboValue < economyModel.baseCps * 3600 ? "low_refill_value" : null
    };
  }

  function normalizeGardenPlant(plant, index) {
    return {
      slot: plant.slot == null ? index : plant.slot,
      plantType: plant.plantType || plant.name || "empty",
      age: safeNonNegative(plant.age, null),
      maturity: safeNonNegative(plant.maturity, null),
      isMature: plant.isMature === true,
      timeToMature: safeNonNegative(plant.timeToMature, null),
      timeToDecay: safeNonNegative(plant.timeToDecay, null),
      effects: normalizeArray(plant.effects),
      canHarvest: plant.canHarvest === true
    };
  }

  function normalizeGardenEffects(effects, isFrozen) {
    const safeEffects = isPlainObject(effects) && !isFrozen ? effects : {};
    return {
      cpsMultiplier: multiplierOrOne(safeEffects.cpsMultiplier),
      goldenCookieFrequencyModifier: multiplierOrOne(safeEffects.goldenCookieFrequencyModifier),
      goldenCookieGainModifier: multiplierOrOne(safeEffects.goldenCookieGainModifier),
      milkModifier: multiplierOrOne(safeEffects.milkModifier),
      buildingModifier: multiplierOrOne(safeEffects.buildingModifier),
      clickModifier: multiplierOrOne(safeEffects.clickModifier)
    };
  }

  function normalizeHarvestTarget(target, index, economyModel, buffModel) {
    return {
      plant: target.plant || target.plantType || `plant:${index}`,
      expectedReward: safeNonNegative(target.expectedReward, economyModel.baseCps * 60),
      bestHarvestWindow: target.bestHarvestWindow || (buffModel.comboState.isComboActive ? "now" : "combo"),
      comboRequired: target.comboRequired === true,
      shouldHarvestNow: target.shouldHarvestNow === true || (target.comboRequired === true && buffModel.comboState.isComboActive),
      risk: target.risk || null,
      confidence: target.confidence || "heuristic"
    };
  }

  function normalizeStockGood(good, index) {
    return {
      id: good.id == null ? index : good.id,
      name: good.name || `good:${index}`,
      currentPrice: safeNonNegative(good.currentPrice, null),
      restingValue: safeNonNegative(good.restingValue, null),
      stockOwned: safeNonNegative(good.stockOwned, 0),
      maxStock: safeNonNegative(good.maxStock, 0),
      averageBuyPrice: safeNonNegative(good.averageBuyPrice, null),
      mode: good.mode || "unknown",
      delta: safeNumber(good.delta, 0),
      history: normalizeArray(good.history)
    };
  }

  function normalizeLoans(loans) {
    const safeLoans = isPlainObject(loans) ? loans : {};
    return {
      activeLoans: normalizeArray(safeLoans.activeLoans),
      loanBuffs: normalizeArray(safeLoans.loanBuffs),
      loanDebuffs: normalizeArray(safeLoans.loanDebuffs),
      remainingTime: safeNonNegative(safeLoans.remainingTime, null),
      canTakeLoan: safeLoans.canTakeLoan === true
    };
  }

  function inferDragonAuraEffect(aura, economyModel, buffModel) {
    const name = String(aura).toLowerCase();
    const effect = {
      aura,
      cpsEffect: 0,
      clickEffect: 0,
      goldenCookieEffect: 0,
      wrathEffect: 0,
      dragonHarvestEffect: 0,
      dragonflightEffect: 0,
      sellValueEffect: 0,
      priceEffect: 0,
      comboEffect: 0,
      risk: null,
      confidence: "heuristic"
    };
    if (name.includes("breath of milk")) effect.cpsEffect = economyModel.baseCps * 0.05;
    if (name.includes("radiant appetite")) effect.cpsEffect = economyModel.baseCps;
    if (name.includes("dragonflight")) effect.dragonflightEffect = safeNonNegative(economyModel.cookiesPerClick, 0) * 1111;
    if (name.includes("dragon harvest")) effect.dragonHarvestEffect = economyModel.baseCps * 15 * 60;
    if (name.includes("reaper")) effect.goldenCookieEffect = economyModel.baseCps * 300;
    if (name.includes("earth shatterer")) effect.sellValueEffect = economyModel.baseCps * 60;
    if (name.includes("master of the armory")) effect.priceEffect = economyModel.baseCps * 60;
    effect.comboEffect = effect.clickEffect + effect.goldenCookieEffect + effect.dragonHarvestEffect + effect.dragonflightEffect;
    return effect;
  }

  function normalizeLumpPlan(plan, index, economyModel) {
    const benefit = isPlainObject(plan.benefit) ? plan.benefit : {};
    const totalBenefit = safeNonNegative(benefit.total, safeNonNegative(plan.benefit, economyModel.baseCps * 3600));
    return {
      target: plan.target || `lump-plan:${index}`,
      cost: safeNonNegative(plan.cost, 1),
      benefit: {
        buildingLevelDirectCpsGain: safeNonNegative(benefit.buildingLevelDirectCpsGain, 0),
        minigameUnlockValue: safeNonNegative(benefit.minigameUnlockValue, 0),
        grimoireValue: safeNonNegative(benefit.grimoireValue, 0),
        pantheonValue: safeNonNegative(benefit.pantheonValue, 0),
        gardenValue: safeNonNegative(benefit.gardenValue, 0),
        stockMarketValue: safeNonNegative(benefit.stockMarketValue, 0),
        achievementValue: safeNonNegative(benefit.achievementValue, 0),
        futureRouteValue: safeNonNegative(benefit.futureRouteValue, 0),
        total: totalBenefit
      },
      priority: safeNonNegative(plan.priority, totalBenefit),
      reason: plan.reason || "Sugar lump plan contributes long-term route value.",
      confidence: plan.confidence || "heuristic",
      riskFlags: normalizeArray(plan.riskFlags).concat(RISK_FLAGS.sugarLumpSpendRisk)
    };
  }

  function buildGeneratedLumpPlans(sugarLumps, buildingModel, gardenModel, grimoireModel, pantheonModel, stockMarketModel, economyModel) {
    const plans = [];
    if (gardenModel.unlocked !== true) plans.push(generatedLumpPlan("unlock_farm_garden", economyModel.baseCps * 7200, "Unlock Garden minigame."));
    if (stockMarketModel.unlocked !== true) plans.push(generatedLumpPlan("unlock_bank_stock_market", economyModel.baseCps * 3600, "Unlock Stock Market minigame."));
    if (pantheonModel.unlocked !== true) plans.push(generatedLumpPlan("unlock_temple_pantheon", economyModel.baseCps * 3600, "Unlock Pantheon minigame."));
    if (grimoireModel.unlocked !== true) plans.push(generatedLumpPlan("unlock_wizard_tower_grimoire", economyModel.baseCps * 7200, "Unlock Grimoire minigame."));
    const bestBuilding = buildingModel.buildingCpsContribution
      .map((value, id) => ({ id, value }))
      .sort((a, b) => b.value - a.value)[0];
    if (bestBuilding) plans.push(generatedLumpPlan(`level_building:${bestBuilding.id}`, economyModel.baseCps * bestBuilding.value * 3600, "Improve high-contribution building level."));
    return plans.slice(0, Math.max(0, Math.floor(sugarLumps)));
  }

  function generatedLumpPlan(target, benefit, reason) {
    return {
      target,
      cost: 1,
      benefit: {
        buildingLevelDirectCpsGain: benefit / 3600,
        minigameUnlockValue: benefit,
        grimoireValue: 0,
        pantheonValue: 0,
        gardenValue: 0,
        stockMarketValue: 0,
        achievementValue: benefit * 0.1,
        futureRouteValue: benefit * 0.25,
        total: benefit * 1.35
      },
      priority: benefit,
      reason,
      confidence: "heuristic",
      riskFlags: [RISK_FLAGS.sugarLumpSpendRisk]
    };
  }

  function normalizeSantaState(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      santaLevel: safeNonNegative(safeState.santaLevel, null),
      santaUpgrades: normalizeArray(safeState.santaUpgrades),
      missingSantaUpgrades: normalizeArray(safeState.missingSantaUpgrades),
      canUpgradeSanta: safeState.canUpgradeSanta === true,
      upgradeCost: safeNonNegative(safeState.upgradeCost, null)
    };
  }

  function normalizeReindeerState(state, economyModel) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      onScreen: safeState.onScreen === true,
      spawnTime: safeNonNegative(safeState.spawnTime, null),
      remainingTime: safeNonNegative(safeState.remainingTime, 0),
      clickedCount: safeNonNegative(safeState.clickedCount, 0),
      missedCount: safeNonNegative(safeState.missedCount, 0),
      lastReward: safeNonNegative(safeState.lastReward, null),
      expectedReward: safeNonNegative(safeState.lastReward, economyModel.baseCps * 60)
    };
  }

  function normalizeResearchState(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      isResearchActive: safeState.isResearchActive === true,
      currentResearchUpgrade: safeState.currentResearchUpgrade || null,
      nextResearchUpgrade: safeState.nextResearchUpgrade || null,
      timeRemaining: safeNonNegative(safeState.timeRemaining, null),
      researchPurchased: normalizeArray(safeState.researchPurchased),
      oneMindUnlocked: safeState.oneMindUnlocked === true,
      grandmapocalypseProgress: safeNonNegative(safeState.grandmapocalypseProgress, null)
    };
  }

  function normalizeSeasonalDrops(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      christmasDrops: normalizeArray(safeState.christmasDrops),
      halloweenDrops: normalizeArray(safeState.halloweenDrops),
      easterEggs: normalizeArray(safeState.easterEggs),
      valentinesUpgrades: normalizeArray(safeState.valentinesUpgrades),
      businessDayUpgrades: normalizeArray(safeState.businessDayUpgrades),
      missingDrops: normalizeArray(safeState.missingDrops),
      dropRateModifiers: normalizeArray(safeState.dropRateModifiers)
    };
  }

  function normalizeHeavenlyUpgrades(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      owned: normalizeArray(safeState.owned),
      available: normalizeArray(safeState.available),
      affordable: normalizeArray(safeState.affordable),
      lockedKnown: normalizeArray(safeState.lockedKnown),
      permanentUpgradeSlots: normalizeArray(safeState.permanentUpgradeSlots),
      nextImportantHeavenlyUpgrade: safeState.nextImportantHeavenlyUpgrade || null
    };
  }

  function normalizeNextUnlocks(state) {
    const safeState = isPlainObject(state) ? state : {};
    return {
      buildingThresholdUnlocks: normalizeArray(safeState.buildingThresholdUnlocks),
      achievementUnlocks: normalizeArray(safeState.achievementUnlocks),
      goldenCookieUnlocks: normalizeArray(safeState.goldenCookieUnlocks),
      researchUnlocks: normalizeArray(safeState.researchUnlocks),
      seasonUnlocks: normalizeArray(safeState.seasonUnlocks),
      heavenlyUnlocks: normalizeArray(safeState.heavenlyUnlocks)
    };
  }

  function normalizeToggleUpgrade(toggle) {
    return {
      name: toggle.name || "toggle",
      enabled: toggle.enabled === true,
      costToEnable: safeNonNegative(toggle.costToEnable, null),
      costToDisable: safeNonNegative(toggle.costToDisable, null),
      cpsEffect: safeNumber(toggle.cpsEffect, 0),
      shimmerEffect: safeNumber(toggle.shimmerEffect, 0),
      reason: toggle.reason || "Toggle state is tracked separately from ordinary upgrade purchases."
    };
  }

  function mergeUpgrade(left, right) {
    return Object.assign({}, left, right, {
      affectedBuildings: unique(normalizeArray(left.affectedBuildings).concat(normalizeArray(right.affectedBuildings))),
      prerequisiteActions: unique(normalizeArray(left.prerequisiteActions).concat(normalizeArray(right.prerequisiteActions)))
    });
  }

  function inferUpgradeState(upgrade, affordable, visibleUnaffordable, lockedKnown) {
    const key = upgrade.id != null ? `id:${upgrade.id}` : `name:${upgrade.name}`;
    const inList = (list) => list.some((item) => (item.id != null ? `id:${item.id}` : `name:${item.name}`) === key);
    if (inList(affordable) || upgrade.state === "visible_affordable") return "visible_affordable";
    if (inList(visibleUnaffordable) || upgrade.state === "visible_unaffordable") return "visible_unaffordable";
    if (inList(lockedKnown) || String(upgrade.state).startsWith("locked")) return "locked_but_known";
    return upgrade.state || "visible_unaffordable";
  }

  function inferUpgradeUnlockCondition(upgrade) {
    if (upgrade.unlockCondition) return upgrade.unlockCondition;
    const name = String(upgrade.name || "").toLowerCase();
    if (name.includes("kitten")) return "milk_and_achievement_threshold";
    if (name.includes("golden") || name.includes("lucky")) return "golden_cookie_click_count_or_chain";
    if (name.includes("grandma")) return "grandma_or_building_type_count";
    if (name.includes("research")) return "research_timer";
    return "known_game_data_or_metadata";
  }

  function inferUpgradeMultiplier(name, type) {
    if (name.includes("twice") || name.includes("double")) return 2;
    if (type.includes("synergy")) return 1.05;
    if (name.includes("kitten")) return 1.1;
    if (type.includes("cookie")) return 1.05;
    return 1.05;
  }

  function inferAffectedBuildings(name) {
    const lower = String(name).toLowerCase();
    return BUILDING_NAMES
      .map((building, id) => ({ building: building.toLowerCase(), id }))
      .filter((item) => lower.includes(item.building.toLowerCase()))
      .map((item) => item.id);
  }

  function inferReserveReason(reason, state) {
    if (reason) return reason;
    if (state.comboPreparationTarget > 0) return "combo_preparation";
    if (state.hasFrenzy) return "lucky_cap";
    if (state.ascensionPressure > 0.75) return "ascension_push";
    if (state.providedTarget > 0) return "manual_override";
    return "safety_margin";
  }

  function chooseReserveCaptureRate(goldenCookieSystem, automationState) {
    const clicked = safeNonNegative(goldenCookieSystem.clickedCount, 0);
    const missed = safeNonNegative(goldenCookieSystem.missedCount, 0);
    const hasObserved = clicked + missed > 0;
    if (hasObserved) return clamp01(clicked / (clicked + missed));
    let modeled = 0.35;
    const mode = String(automationState.mode || "").toLowerCase();
    if (mode === "active" || mode === "combo") modeled += 0.2;
    if (automationState.autoGoldenCookieEnabled === true) modeled += 0.25;
    if (automationState.clickerEnabled === true) modeled += 0.1;
    return clamp01(modeled);
  }

  function estimateChainReserveTarget(upgradeModel, economyModel) {
    const candidates = normalizeArray(upgradeModel.upgradeCandidates)
      .filter((candidate) => candidate.state === "visible_unaffordable" || candidate.state === "locked_but_worth_unlocking")
      .sort((a, b) => safeNonNegative(b.strategicValue, 0) - safeNonNegative(a.strategicValue, 0));
    if (!candidates.length) return 0;
    const target = candidates[0];
    return Math.min(safeNonNegative(target.totalCostToReach, 0), economyModel.baseCps * 24000);
  }

  function estimateAscensionPressure(ascensionState, economyModel) {
    const prestigeGain = safeNonNegative(ascensionState.prestigeGainIfAscendNow, 0);
    const prestigeLevel = safeNonNegative(ascensionState.prestigeLevel, 0);
    const runDuration = safeNonNegative(ascensionState.currentRunDuration, 0);
    const gainRatio = prestigeGain / Math.max(1, prestigeLevel + prestigeGain);
    const durationPressure = runDuration > 7 * 24 * 3600 ? 0.25 : 0;
    return clamp01(gainRatio * 1.5 + durationPressure);
  }

  function inferWrathRate(stage) {
    const normalized = normalizeGrandmapocalypseStage(stage);
    if (normalized === "awoken") return 0.33;
    if (normalized === "displeased") return 0.66;
    if (normalized === "angered") return 1;
    return 0;
  }

  function normalizeGrandmapocalypseStage(stage) {
    if (stage === 1 || stage === "awoken") return "awoken";
    if (stage === 2 || stage === "displeased") return "displeased";
    if (stage === 3 || stage === "angered") return "angered";
    return "inactive";
  }

  function inferShimmerValue(type, economyModel, buffModel) {
    if (type === "golden_cookie" || type === "spell_cookie") return estimateGoldenCookieValue(economyModel, buffModel, economyModel.bank);
    if (type === "wrath_cookie") return estimateGoldenCookieValue(economyModel, buffModel, economyModel.bank) * 0.3;
    if (type === "reindeer") return economyModel.baseCps * 60;
    if (type === "cookie_storm_drop") return economyModel.baseCps * 5;
    if (type === "cookie_chain") return economyModel.baseCps * 120;
    return economyModel.baseCps * 30;
  }

  function inferComboType(activeComponents) {
    const lower = activeComponents.join(" ").toLowerCase();
    if (lower.includes("click") || lower.includes("dragonflight") || lower.includes("godzamok")) return "click_combo";
    if (activeComponents.length >= 2) return "stacked_cps_combo";
    if (activeComponents.length === 1) return "single_buff";
    return "none";
  }

  function estimateSpellOpportunityCost(normalized) {
    const currentMagic = safeNonNegative(normalized.states.grimoireState.currentMagic, 0);
    const maxMagic = safeNonNegative(normalized.states.grimoireState.maxMagic, 0);
    return maxMagic > 0 ? (currentMagic / maxMagic) * normalized.math.baseCps * 600 : 0;
  }

  function estimateSugarLumpOpportunityCost(normalized) {
    return safeNonNegative(normalized.states.sugarLumpState.sugarLumps, 0) * normalized.math.baseCps * 3600;
  }

  function inferPriceModifier(modifier, isDiscount) {
    if (typeof modifier === "number") return modifier;
    if (modifier && typeof modifier.multiplier === "number") return modifier.multiplier;
    if (modifier && typeof modifier.percent === "number") {
      return isDiscount ? Math.max(0, 1 - modifier.percent) : 1 + modifier.percent;
    }
    return isDiscount ? 0.98 : 1.02;
  }

  function multiplyBuffs(buffs) {
    return normalizeArray(buffs).reduce((product, buff) => product * multiplierOrOne(buff.multiplier), 1);
  }

  function aggregateConfidence(values) {
    const list = normalizeArray(values).filter(Boolean);
    if (!list.length) return "high";
    let lowest = "exact";
    list.forEach((value) => {
      if (CONFIDENCE_ORDER.indexOf(value) < CONFIDENCE_ORDER.indexOf(lowest)) lowest = value;
    });
    return lowest;
  }

  function confidenceWeight(confidence) {
    return CONFIDENCE[confidence] == null ? CONFIDENCE.unknown : CONFIDENCE[confidence];
  }

  function extractCost(cost) {
    if (isPlainObject(cost)) return safeNonNegative(cost.cost, Infinity);
    return safeNonNegative(cost, Infinity);
  }

  function getBuyMaxAmount(cost) {
    return isPlainObject(cost) ? safeNonNegative(cost.amount, 0) : 0;
  }

  function getTimestamp(config) {
    return numberOrNull(config.currentTime) == null ? Math.floor(Date.now() / 1000) : Number(config.currentTime);
  }

  function mergeConfig(base, overrides) {
    return Object.assign({}, base, overrides || {});
  }

  function clonePlain(value) {
    if (value == null) return value;
    return JSON.parse(JSON.stringify(value));
  }

  function isPlainObject(value) {
    return value != null && typeof value === "object" && !Array.isArray(value);
  }

  function numberOrNull(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function safeNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function safeString(value, fallback) {
    return value === null || value === undefined ? fallback : String(value);
  }

  function safeNonNegative(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, number);
  }

  function multiplierOrOne(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 1;
  }

  function sum(values) {
    return normalizeArray(values).reduce((total, value) => total + safeNumber(value, 0), 0);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, safeNumber(value, min)));
  }

  function clamp01(value) {
    return clamp(value, 0, 1);
  }

  function unique(values) {
    return Array.from(new Set(normalizeArray(values).filter((value) => value !== undefined && value !== null && value !== "")));
  }

  function uniqueObjectsById(values) {
    const seen = new Set();
    const result = [];
    normalizeArray(values).forEach((value) => {
      const id = value && value.id ? value.id : JSON.stringify(value);
      if (seen.has(id)) return;
      seen.add(id);
      result.push(value);
    });
    return result;
  }

  function finiteOr(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function upgradeKey(upgrade) {
    if (!upgrade) return "upgrade:unknown";
    if (upgrade.id != null) return `id:${upgrade.id}`;
    if (upgrade.name != null) return `name:${upgrade.name}`;
    return "upgrade:unknown";
  }

  function getPath(object, path) {
    return normalizeArray(path).reduce((current, key) => current == null ? undefined : current[key], object);
  }

  function safeId(value) {
    if (value == null) return "unknown";
    if (typeof value === "string" || typeof value === "number") return String(value);
    if (value.id != null) return String(value.id);
    if (value.name != null) return String(value.name);
    if (value.target != null) return safeId(value.target);
    return JSON.stringify(value).slice(0, 80);
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    if (Math.abs(number) >= 1000000 || Math.abs(number) < 0.001 && number !== 0) return number.toExponential(3);
    return number.toFixed(3);
  }

  return {
    MODEL_VERSION,
    CONFIDENCE,
    RISK_FLAGS,
    DEFAULT_CONFIG,
    BUILDING_NAMES,
    GODZAMOK_DEFAULT_SELL_BUILDING_IDS,
    GODZAMOK_NEVER_SELL_BUILDING_IDS,
    buildMathModel,
    buildComboOrchestrationModel,
    predictForceTheHandOfFate,
    computeWizardTowerMaxMagic,
    computeFtHoFCost,
    planWizardTowerDualCast,
    normalizeGameState,
    estimateTimeToAfford,
    buildIncomeProjectionSegments,
    createCompactSimulatedState,
    cloneSimulatedState,
    applySimulatedAction,
    deriveModelsForSimulatedState,
    diffModelStates,
    simulateCandidateTransition
  };
});

(function initCookieClickerV2Runtime(root) {
  "use strict";

  const BUILDING_SLOT_COUNT = 20;
  const PANEL_ID = "cookie-clicker-v2-runtime-panel";
  const PANEL_UI_STATE_KEY = "CookieClickerV2Runtime.panelUiState";
  const PANEL_TABS = ["Main", "Combo", "FtHoF", "Actions", "Audit", "Logs"];
  const DEFAULT_PANEL_UI_STATE = {
    collapsed: false,
    hidden: false,
    compactMode: false,
    selectedTab: "Main",
    panelLeft: null,
    panelTop: null
  };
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
  const WAIT_ACTIONS = new Set([
    "wait",
    "reserve",
    "observe",
    "wait_for_lucky_reserve",
    "wait_for_frenzy_lucky_reserve",
    "wait_for_combo_preparation",
    "wait_for_next_chain_upgrade"
  ]);

  function isWaitAction(action) {
    return WAIT_ACTIONS.has(action) || /^wait_/.test(safeString(action, ""));
  }
  const UNSAFE_UPGRADE_RISK_FLAGS = new Set(["unsafe_toggle", "unknown_upgrade_effect"]);
  const CONFIDENCE_ORDER = ["unsafe", "unknown", "heuristic", "parsed", "high", "exact"];
  const BULK_BUILDING_CANDIDATE_KINDS = new Set([
    "buy10",
    "buy100",
    "buymax",
    "buy_to_threshold",
    "buy_to_upgrade_unlock",
    "buy_to_achievement",
    "buy_to_combo_count",
    "threshold",
    "bulk"
  ]);
  const CONSERVATIVE_RISK_BLOCKLIST = new Set([
    "breaks_hard_reserve",
    "unsafe_toggle",
    "unknown_upgrade_effect",
    "spell_backfire_risk",
    "godzamok_sell_risk",
    "sugar_lump_spend_risk",
    "ascension_horizon_risk"
  ]);
  const VALID_LEDGER_SOURCES = new Set([
    "manual_run_once",
    "auto_loop",
    "golden_cookie_channel",
    "auto_fast_purchase",
    "direct_executor",
    "dry_run",
    "conservative_guard"
  ]);
  const AUTO_NON_FATAL_BLOCK_REASONS = new Set([
    "insufficient_cookies",
    "breaks_hard_reserve",
    "upgrade_not_visible",
    "upgrade_cannot_buy",
    "building_cannot_buy"
  ]);
  const AUTO_RECOVERABLE_PREFLIGHT_BLOCK_REASONS = new Set([
    "candidate_not_stable",
    "preflight_candidate_changed",
    "preflight_price_changed",
    "preflight_insufficient_cookies",
    "preflight_breaks_hard_reserve"
  ]);
  const COMBO_ACTIONS = new Set([
    "cast_spell",
    "sell_wizard_towers_for_dualcast",
    "sell_buildings_for_godzamok",
    "high_frequency_click_burst",
    "combo_recovery"
  ]);
  const PURCHASE_RELATED_ACTIONS = new Set([
    "buy_to_threshold",
    "buy_building",
    "buy_upgrade",
    "bulk_buy",
    "buy_best",
    "purchase"
  ]);
  const BUILDING_SPECIAL_BUFF_NAMES = new Set([
    "high-five",
    "congregation",
    "luxuriant harvest",
    "ore vein",
    "oiled-up",
    "juicy profits",
    "fervent adoration",
    "manabloom",
    "delicious lifeforms",
    "breakthrough",
    "righteous cataclysm",
    "golden ages",
    "extra cycles",
    "solar flare",
    "winning streak",
    "macrocosm",
    "refactoring",
    "cosmic nursery",
    "brainstorm",
    "deduplication"
  ]);

  const DEFAULT_RUNTIME_CONFIG = {
    dryRun: true,
    autoEnabled: false,
    decisionIntervalMs: 15000,
    actionCooldownMs: 300,
    maxActionsPerMinute: 240,
    fastPurchaseEnabled: true,
    maxFastPurchasesPerModel: 8,
    panelRenderThrottleMs: 1000,
    autoPurchaseEnabled: true,
    autoGoldenCookieEnabled: true,
    autoSpellEnabled: false,
    autoGardenEnabled: false,
    autoPantheonEnabled: false,
    autoStockMarketEnabled: false,
    autoDragonEnabled: false,
    comboAutomationEnabled: false,
    comboPlanningEnabled: true,
    comboManualArmRequired: true,
    comboAutoExecuteEnabled: false,
    allowFtHoFCast: false,
    allowFtHoFDualCast: false,
    allowWizardTowerSellForDualCast: false,
    allowGodzamokSell: false,
    allowComboBuildingQuantityActions: false,
    allowHighFrequencyClickBurst: false,
    comboDecisionIntervalMs: 250,
    comboClickPollIntervalMs: 25,
    comboMaxClicksPerSecond: 80,
    comboMaxBurstSeconds: 15,
    comboAbortOnUnexpectedBuffChange: true,
    comboAbortOnPredictionMismatch: true,
    comboAllowPartialRecovery: false,
    comboMinimumScoreToArm: 250,
    comboMinimumScoreToExecute: 500,
    godzamokDefaultSellAmount: 100,
    godzamokMaxTotalBuildingsSold: 600,
    godzamokMaxCpsContributionPerSoldBuilding: 0.05,
    godzamokMaxTotalCpsContributionSold: 0.20,
    godzamokProtectKeyBuildings: true,
    godzamokRebuildAfterBurst: true,
    wizardTowerMinKeep: 1,
    wizardTowerRestoreAfterDualCast: true,
    wizardTowerMaxSellForDualCast: 1000,
    goldenCookieNormalPolicy: "click_immediately",
    goldenCookieComboPolicy: "smart_combo_timing",
    goldenCookieHoldDuringComboSetup: true,
    goldenCookieAllowWrathDuringCombo: false,
    allowSugarLumpSpend: false,
    allowAscension: false,
    allowBulkBuildingBuyExecution: false,
    neverSpendBelowHardReserve: true,
    logLevel: "warn",
    clickerEnabled: false,
    clicksPerSecond: 0,
    clickerDefaultClicksPerSecond: 20,
    maxClickerClicksPerSecond: 50,
    conservativeAutoEnabled: true,
    requireStableCandidateCaptures: true,
    stableCandidateRequiredCount: 2,
    maxConsecutiveActionFailures: 3,
    minCandidateConfidenceForRealAction: "parsed",
    allowedRealActions: ["buy_building", "buy_upgrade", "click_shimmer"],
    recaptureBeforeExecute: true,
    verifyCandidatePriceBeforeExecute: true,
    candidatePriceToleranceRatio: 0.02,
    goldenCookieChannelEnabled: false,
    goldenCookiePollIntervalMs: 1000,
    clickGoldenCookies: true,
    clickReindeer: true,
    allowWrathCookieClick: false,
    maxGoldenCookieClicksPerMinute: 30
  };

  const DOM_SELECTORS = {
    buildingProduct: (buildingId) => `#product${buildingId}`,
    productList: "#products",
    upgradeCrate: (upgradeId) => `#upgrade${upgradeId}`,
    upgradeList: "#upgrades",
    shimmer: ".shimmer",
    specialPopup: "#specialPopup, .framed.prompt",
    closePopup: ".close, .promptClose, #notes .close",
    dragonMenu: "#dragon, #specialPopup .dragon, .dragonAura",
    minigamePanel: ".minigame, #rowSpecial1, #rowSpecial2, #rowSpecial3",
    spellButton: ".spell, .grimoireSpell",
    pantheonSlot: ".templeGod, .godSlot",
    gardenPlot: ".gardenTile, .gardenPlot",
    gardenHarvestButton: ".gardenHarvest, .harvestButton",
    stockLoanButton: ".bankLoan, .loanButton",
    dragonAuraSlot: ".dragonAuraSlot, .auraSlot",
    dragonAuraOption: ".dragonAura, .auraOption",
    seasonSpecialButton: "#specialPopup button, .seasonButton"
  };

  const runtimeConfig = Object.assign({}, DEFAULT_RUNTIME_CONFIG);
  const runtimeState = {
    status: "idle",
    autoTimerId: null,
    autoRunning: false,
    actionInFlight: false,
    recentActionTimes: [],
    consecutiveExecutorErrors: 0,
    lastCaptureTime: null,
    lastActionAt: 0,
    lastFullAutoTickAt: 0,
    lastFastPurchaseAt: 0,
    autoFastPurchaseQueue: [],
    lastPanelRenderAt: 0,
    lastError: null,
    lastGameState: null,
    lastModelResult: null,
    lastExecutionResult: null,
    lastOpenResult: null,
    lastDecisionAudit: null,
    actionLedger: [],
    nextLedgerId: 1,
    candidateStability: {
      lastSignature: null,
      count: 0
    },
    goldenCookieTimerId: null,
    goldenCookieRecentClicks: [],
    clickerTimerId: null,
    clickerClickCount: 0,
    clickerLastStartedAt: null,
    comboClickBurstTimerId: null,
    comboClickBurstEndsAt: null,
    comboClickBurstClickCount: 0,
    comboClickBurstReason: null,
    comboClickBurstBuffSignature: null,
    comboRecoveryPlan: null,
    comboLedger: [],
    nextComboLedgerId: 1,
    lastComboOrchestrationState: null,
    comboStateMachine: {
      phase: "IDLE",
      armed: false,
      activePlan: null,
      activeExecutionPromise: null,
      abortReason: null,
      startedAt: null,
      updatedAt: null
    },
    lastCaptureCalibrationReport: null,
    testMathModel: null,
    panel: null,
    panelUiState: null,
    panelResizeBound: false,
    panelDragMoved: false,
    lastFtHoFCheck: null,
    lastBuffCheck: null,
    lastSafeFtHoFReadiness: null,
    lastPanelActionResult: null
  };

  const RuntimeLogger = createRuntimeLogger();

  function createRuntimeLogger() {
    const logs = [];
    const levelWeight = { debug: 10, info: 20, warn: 30, error: 40 };

    function shouldLog(level) {
      return levelWeight[level] >= levelWeight[runtimeConfig.logLevel || "debug"];
    }

    function push(level, phase, payload) {
      const entry = {
        timestamp: new Date().toISOString(),
        level,
        phase: phase || "runtime",
        action: payload && payload.action ? payload.action : null,
        candidateId: payload && payload.candidateId ? payload.candidateId : null,
        message: payload && payload.message ? payload.message : "",
        result: payload && Object.prototype.hasOwnProperty.call(payload, "result") ? payload.result : null,
        blockedReason: payload && payload.blockedReason ? payload.blockedReason : null,
        error: payload && payload.error ? String(payload.error) : null
      };
      logs.push(entry);
      while (logs.length > 50) logs.shift();
      if (level === "error") runtimeState.lastError = entry.message || entry.error || "runtime_error";
      if (shouldLog(level) && root.console && typeof root.console[level] === "function") {
        root.console[level]("[CookieClickerV2Runtime]", entry);
      } else if (shouldLog(level) && root.console && typeof root.console.log === "function") {
        root.console.log("[CookieClickerV2Runtime]", entry);
      }
      return entry;
    }

    return {
      logs,
      debug(phase, payload) { return push("debug", phase, payload || {}); },
      info(phase, payload) { return push("info", phase, payload || {}); },
      warn(phase, payload) { return push("warn", phase, payload || {}); },
      error(phase, payload) { return push("error", phase, payload || {}); }
    };
  }

  function getGame() {
    return root.Game || null;
  }

  function getReadyGame() {
    const Game = getGame();
    if (!isGameReady(Game)) return null;
    return Game;
  }

  function isGameReady(Game) {
    return Boolean(
      Game &&
      (
        Game.ready === true ||
        Game.ready === 1 ||
        Array.isArray(Game.ObjectsById) && Game.ObjectsById.length >= 20
      )
    );
  }

  function safeNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function numberOrNull(value) {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function safeBoolean(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
  }

  function safeString(value, fallback) {
    return value === null || value === undefined ? fallback : String(value);
  }

  function safeArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function safeObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }

  function callNumber(fn, fallback) {
    try {
      return safeNumber(fn(), fallback);
    } catch (_error) {
      return fallback;
    }
  }

  function callValue(fn, fallback) {
    try {
      const value = fn();
      return value === undefined ? fallback : value;
    } catch (_error) {
      return fallback;
    }
  }

  function nowSeconds() {
    return Date.now() / 1000;
  }

  function normalizeFrames(frames) {
    const fps = safeNumber(getGame() && getGame().fps, 30);
    return safeNumber(frames, 0) / (fps > 0 ? fps : 30);
  }

  function finitePositive(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0;
  }

  function normalizeClickerCps(value) {
    const fallback = safeNumber(runtimeConfig.clickerDefaultClicksPerSecond, 20);
    const maxCps = Math.max(1, safeNumber(runtimeConfig.maxClickerClicksPerSecond, 50));
    const number = safeNumber(value, fallback);
    return Math.min(maxCps, Math.max(0, number));
  }

  function getActiveClickerCps() {
    if (runtimeConfig.clickerEnabled !== true) return 0;
    return normalizeClickerCps(runtimeConfig.clicksPerSecond);
  }

  function clonePlain(value) {
    if (value === undefined) return undefined;
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_error) {
      return null;
    }
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }

  function getPathSafe(object, path) {
    return safeArray(path).reduce((current, key) => current == null ? undefined : current[key], object);
  }

  function uniqueById(values) {
    const seen = new Set();
    const output = [];
    safeArray(values).forEach((value, index) => {
      const key = value && value.id != null ? String(value.id) : `${index}:${stableStringify(value)}`;
      if (seen.has(key)) return;
      seen.add(key);
      output.push(value);
    });
    return output;
  }

  function candidateScoreValue(candidate) {
    if (!candidate) return -Infinity;
    const score = numberOrNull(candidate.score);
    if (score !== null) return score;
    const normalizedScore = numberOrNull(candidate.normalizedScore);
    if (normalizedScore !== null) return normalizedScore;
    const priority = numberOrNull(candidate.executionPriority);
    if (priority !== null) return -priority;
    return -Infinity;
  }

  function sortCandidatesForAudit(candidates) {
    return safeArray(candidates)
      .map((candidate, index) => ({ candidate, index }))
      .sort((left, right) => {
        const leftScore = candidateScoreValue(left.candidate);
        const rightScore = candidateScoreValue(right.candidate);
        if (leftScore !== rightScore) return rightScore - leftScore;
        return left.index - right.index;
      })
      .map((entry) => entry.candidate);
  }

  function getBuildingBuyAmount(candidate) {
    const target = candidate && candidate.target ? candidate.target : {};
    const rawValue = target.buyAmount !== undefined ? target.buyAmount : candidate && candidate.buyAmount !== undefined ? candidate.buyAmount : candidate && candidate.amount;
    if (rawValue === undefined || rawValue === null || rawValue === "") return 1;
    if (typeof rawValue === "string") {
      const normalized = rawValue.trim().toLowerCase();
      if (normalized === "buy1") return 1;
      if (normalized === "buy10") return 10;
      if (normalized === "buy100") return 100;
      if (normalized === "buymax") return Infinity;
    }
    const number = Number(rawValue);
    if (!Number.isFinite(number)) return 1;
    if (number < 1) return 1;
    return Math.floor(number);
  }

  function getBuildingCandidateKind(candidate) {
    const target = candidate && candidate.target ? candidate.target : {};
    const rawValue = candidate && candidate.candidateKind !== undefined ? candidate.candidateKind
      : candidate && candidate.kind !== undefined ? candidate.kind
      : candidate && candidate.type !== undefined ? candidate.type
      : target.kind !== undefined ? target.kind
      : target.buyMode !== undefined ? target.buyMode
      : null;
    return rawValue === null || rawValue === undefined || rawValue === "" ? null : String(rawValue);
  }

  function normalizeBuildingCandidateKind(kind) {
    return kind === null || kind === undefined ? "" : String(kind).trim().toLowerCase();
  }

  function isBulkBuildingBuyCandidate(candidate) {
    if (!candidate || candidate.action !== "buy_building") return false;
    const buyAmount = getBuildingBuyAmount(candidate);
    if (buyAmount !== 1) return true;
    return BULK_BUILDING_CANDIDATE_KINDS.has(normalizeBuildingCandidateKind(getBuildingCandidateKind(candidate))) && !hasExplicitSingleBuildingBuyAmount(candidate);
  }

  function hasExplicitSingleBuildingBuyAmount(candidate) {
    const target = candidate && candidate.target ? candidate.target : {};
    const rawValue = target.buyAmount !== undefined ? target.buyAmount : candidate && candidate.buyAmount !== undefined ? candidate.buyAmount : candidate && candidate.amount;
    if (rawValue === undefined || rawValue === null || rawValue === "") return false;
    return getBuildingBuyAmount(candidate) === 1;
  }

  function isPurchaseRelatedCandidate(candidate) {
    const action = normalizeBuildingCandidateKind(candidate && candidate.action);
    if (PURCHASE_RELATED_ACTIONS.has(action)) return true;
    return /purchase|bulk[_-]?buy|buy[_-]?to[_-]?threshold/.test(action);
  }

  function shouldSkipPurchaseCandidateBecauseBulkBuyOff(candidate, config, source) {
    if (source !== "auto_loop" || config.allowBulkBuildingBuyExecution === true) return false;
    if (isBulkBuildingBuyCandidate(candidate)) return true;
    const action = normalizeBuildingCandidateKind(candidate && candidate.action);
    return action === "buy_to_threshold" || action === "bulk_buy" || action === "buy_best" || action === "purchase" ||
      /bulk[_-]?buy|buy[_-]?to[_-]?threshold/.test(action);
  }

  function buildAutoPurchaseSkipResult(candidate, gameState, modelResult) {
    return {
      ok: true,
      skipped: true,
      dryRun: Boolean(runtimeConfig.dryRun),
      action: safeString(candidate && candidate.action, "observe"),
      candidateId: safeString(candidate && candidate.id, null),
      target: candidate && candidate.target ? clonePlain(candidate.target) : null,
      method: "skipped",
      beforeSnapshotSummary: summarizeState(gameState),
      afterSnapshotSummary: null,
      message: "Purchase candidate skipped because BulkBuy is off",
      blockedReason: "bulk_buy_disabled",
      error: null,
      modelVersion: modelResult && modelResult.modelVersion ? modelResult.modelVersion : null
    };
  }

  function isExecutableSingleBuildingBuy(candidate) {
    return Boolean(candidate && candidate.action === "buy_building" && !isBulkBuildingBuyCandidate(candidate));
  }

  function findBulkDisabledAutoFallbackCandidate(modelResult, blockedCandidate, config, source) {
    if (!shouldSkipPurchaseCandidateBecauseBulkBuyOff(blockedCandidate, config, source)) return null;
    return findAutoPurchaseFallbackCandidate(modelResult, blockedCandidate, config, source);
  }

  function shouldFallbackFromPlanningWait(candidate, config, source) {
    if (source !== "auto_loop" || config.autoPurchaseEnabled !== true) return false;
    const action = safeString(candidate && candidate.action, "");
    return action === "wait_for_locked_chain_target" || action === "wait_for_next_chain_upgrade";
  }

  function findPlanningWaitAutoFallbackCandidate(modelResult, waitCandidate, config, source) {
    if (!shouldFallbackFromPlanningWait(waitCandidate, config, source)) return null;
    return findAutoPurchaseFallbackCandidate(modelResult, waitCandidate, config, source);
  }

  function findAutoPurchaseFallbackCandidate(modelResult, blockedCandidate, config, source) {
    if (source !== "auto_loop") return null;
    const currentBank = safeNumber(modelResult && modelResult.economyModel && modelResult.economyModel.bank, null);
    return sortCandidatesForAudit(extractAllCandidatesForAudit(modelResult)).find((candidate) => {
      if (!candidate || candidate === blockedCandidate) return false;
      if (safeString(candidate.id, "") === safeString(blockedCandidate && blockedCandidate.id, "")) return false;
      if (shouldSkipPurchaseCandidateBecauseBulkBuyOff(candidate, config, source)) return false;
      if (candidate.blockedReason || candidate.executable === false) return false;
      if (safeArray(candidate.riskFlags).includes("breaks_hard_reserve")) return false;
      if (safeNumber(candidate.timeToAfford, 0) > 0) return false;
      if (currentBank !== null && extractCandidateCost(candidate) > currentBank) return false;
      return isExecutableSingleBuildingBuy(candidate) || candidate.action === "buy_upgrade";
    }) || null;
  }

  function logBulkDisabledFallback(blockedCandidate, fallbackCandidate) {
    RuntimeLogger.info("auto", {
      action: fallbackCandidate && fallbackCandidate.action,
      candidateId: fallbackCandidate && fallbackCandidate.id,
      message: "BulkBuy is off; using best single-purchase fallback",
      result: {
        blockedCandidateId: blockedCandidate && blockedCandidate.id || null,
        blockedAction: blockedCandidate && blockedCandidate.action || null,
        fallbackCandidateId: fallbackCandidate && fallbackCandidate.id || null,
        fallbackAction: fallbackCandidate && fallbackCandidate.action || null
      }
    });
  }

  function logPlanningWaitFallback(waitCandidate, fallbackCandidate) {
    RuntimeLogger.info("auto", {
      action: fallbackCandidate && fallbackCandidate.action,
      candidateId: fallbackCandidate && fallbackCandidate.id,
      message: "Planning wait is active; using best immediate purchase fallback",
      result: {
        waitCandidateId: waitCandidate && waitCandidate.id || null,
        waitAction: waitCandidate && waitCandidate.action || null,
        fallbackCandidateId: fallbackCandidate && fallbackCandidate.id || null,
        fallbackAction: fallbackCandidate && fallbackCandidate.action || null
      }
    });
  }

  function buildFastPurchaseQueue(modelResult, excludeCandidateId) {
    const economy = safeObject(modelResult && modelResult.economyModel);
    const currentBank = safeNumber(economy.bank, null);
    const queue = sortCandidatesForAudit(extractAllCandidatesForAudit(modelResult)).filter((candidate) => {
      if (!candidate) return false;
      if (safeString(candidate.id, "") === safeString(excludeCandidateId, "")) return false;
      if (candidate.blockedReason || candidate.executable === false) return false;
      if (safeArray(candidate.riskFlags).includes("breaks_hard_reserve")) return false;
      if (safeString(candidate.confidence, "heuristic") === "unknown" || safeString(candidate.confidence, "heuristic") === "unsafe") return false;
      if (safeNumber(candidate.timeToAfford, 0) > 0) return false;
      if (currentBank !== null && extractCandidateCost(candidate) > currentBank) return false;
      return isExecutableSingleBuildingBuy(candidate) || candidate.action === "buy_upgrade";
    });
    return uniqueById(queue).slice(0, Math.max(0, safeNumber(runtimeConfig.maxFastPurchasesPerModel, 8)));
  }

  function updateFastPurchaseQueueFromFullResult(result) {
    if (runtimeConfig.fastPurchaseEnabled !== true || runtimeConfig.dryRun === true || runtimeConfig.autoPurchaseEnabled !== true) {
      runtimeState.autoFastPurchaseQueue = [];
      return;
    }
    const modelResult = result && result.modelResult;
    const executionResult = result && result.executionResult;
    runtimeState.autoFastPurchaseQueue = buildFastPurchaseQueue(modelResult, executionResult && executionResult.candidateId);
  }

  function refreshFastPurchaseCandidateForExecution(candidate) {
    if (!candidate) return null;
    const cloned = clonePlain(candidate);
    const Game = getReadyGame();
    if (!Game) return null;
    if (cloned.action === "buy_building") {
      const target = cloned.target || {};
      const buildingId = Number(target.buildingId);
      const building = safeArray(Game.ObjectsById)[buildingId];
      if (!building) return null;
      cloned.target = Object.assign({}, target, { buildingId, buyAmount: 1 });
      cloned.buyAmount = 1;
      cloned.cost = safeNumber(callValue(() => typeof building.getPrice === "function" ? building.getPrice() : building.price, building.price), extractCandidateCost(cloned));
      return cloned;
    }
    if (cloned.action === "buy_upgrade") {
      const targetId = cloned.target && cloned.target.id;
      const targetName = safeString(cloned.target && cloned.target.name, "");
      const upgrade = safeArray(Game.UpgradesInStore).find((item) => item && (item.id === targetId || safeString(item.name, "") === targetName));
      if (!upgrade) return null;
      cloned.cost = safeNumber(callValue(() => typeof upgrade.getPrice === "function" ? upgrade.getPrice() : upgrade.price, upgrade.price), extractCandidateCost(cloned));
      return cloned;
    }
    return null;
  }

  function getFastPurchaseSkipReason(candidate, gameState) {
    if (!candidate) return "candidate_missing";
    const cost = extractCandidateCost(candidate);
    const cookies = safeNumber(gameState && gameState.economyState && gameState.economyState.cookies, 0);
    if (cost > cookies) return "insufficient_cookies";
    if (violatesHardReserve(candidate, gameState, cost, runtimeConfig)) return "breaks_hard_reserve";
    return null;
  }

  function logFastPurchaseSkip(candidate, reason) {
    RuntimeLogger.info("auto", {
      action: candidate && candidate.action,
      candidateId: candidate && candidate.id,
      message: "Fast purchase candidate skipped after live preflight",
      blockedReason: reason
    });
  }

  function isPreflightBlockedReason(reason) {
    return [
      "candidate_missing",
      "action_not_allowed_by_conservative_auto",
      "candidate_blocked",
      "candidate_not_executable",
      "candidate_risk_blocked",
      "candidate_confidence_too_low",
      "bulk_buy_not_enabled",
      "candidate_not_stable",
      "preflight_recapture_failed",
      "preflight_candidate_changed",
      "preflight_price_changed",
      "preflight_insufficient_cookies",
      "preflight_breaks_hard_reserve"
    ].includes(reason);
  }

  function isComboAction(action) {
    return COMBO_ACTIONS.has(action);
  }

  function mapShimmerType(rawType) {
    if (rawType === "golden" || rawType === "cookie") return "golden_cookie";
    if (rawType === "wrath") return "wrath_cookie";
    if (rawType === "reindeer") return "reindeer";
    return safeString(rawType, "unknown");
  }

  function mapGrandmapocalypseStage(value) {
    const number = Number(value);
    if (number === 0) return "inactive";
    if (number === 1) return "awoken";
    if (number === 2) return "displeased";
    if (number >= 3) return "angered";
    return "inactive";
  }

  function inferBuffAffects(buff, name) {
    const affects = [];
    const cps = Number(buff && buff.multCpS);
    const click = Number(buff && buff.multClick);
    if (Number.isFinite(cps) && cps !== 1) affects.push("cps");
    if (Number.isFinite(click) && click !== 1) affects.push("click");
    if (/frenzy|clot|elder frenzy|dragon harvest|building special/i.test(name || "")) affects.push("cps");
    if (/click frenzy|dragonflight/i.test(name || "")) affects.push("click");
    if (/discount|haggler/i.test(name || "")) affects.push("price");
    return Array.from(new Set(affects));
  }

  function inferBuffType(_buff, name, affects) {
    const hasClick = safeArray(affects).includes("click");
    const hasCps = safeArray(affects).includes("cps");
    if (hasClick && !hasCps) return "click";
    if (hasCps && !hasClick) return "cps";
    if (hasClick && hasCps) return "combo";
    if (/clot|rusted|debuff/i.test(name || "")) return "negative";
    if (/dragon harvest|building special|elder frenzy/i.test(name || "")) return "special";
    return "special";
  }

  function captureGameStateV2() {
    const Game = getReadyGame();
    const warnings = [];
    let captureError = null;
    if (!getGame()) {
      captureError = "Game object is not available";
      warnings.push(captureError);
    } else if (!Game) {
      captureError = "Game is not ready";
      warnings.push(captureError);
    }

    const activeGame = Game || getGame() || {};
    const buffState = Game ? captureBuffState(activeGame) : emptyBuffState();
    const shimmerState = Game ? captureShimmerState(activeGame) : emptyShimmerState();
    const buildingState = Game ? captureBuildingState(activeGame, warnings) : emptyBuildingState();
    const economyState = Game ? captureEconomyState(activeGame, buffState, buildingState, warnings) : emptyEconomyState();
    const environmentState = captureEnvironmentState(activeGame, warnings, captureError);
    const gameState = {
      economyState,
      bankReserveState: captureBankReserveState(economyState),
      buildingState,
      upgradeState: Game ? captureUpgradeState(activeGame, warnings) : emptyUpgradeState(),
      achievementMilkState: Game ? captureAchievementMilkState(activeGame, warnings) : emptyAchievementMilkState(),
      buffState,
      shimmerState,
      grandmapocalypseState: Game ? captureGrandmapocalypseState(activeGame) : emptyGrandmapocalypseState(),
      pantheonState: Game ? capturePantheonState(activeGame, warnings) : emptyPantheonState(false, null),
      grimoireState: Game ? captureGrimoireState(activeGame, warnings) : emptyGrimoireState(false, null, null, 0, 0, 0, null),
      gardenState: Game ? captureGardenState(activeGame, warnings) : emptyGardenState(false, null, null, null, false),
      stockMarketState: Game ? captureStockMarketState(activeGame, warnings) : emptyStockMarketState(false, null, null, null, null),
      dragonState: Game ? captureDragonState(activeGame, warnings) : emptyDragonState(),
      sugarLumpState: Game ? captureSugarLumpState(activeGame, warnings) : emptySugarLumpState(),
      seasonState: Game ? captureSeasonState(activeGame, shimmerState) : emptySeasonState(),
      ascensionState: Game ? captureAscensionState(activeGame) : emptyAscensionState(),
      priceModifierState: capturePriceModifierState(),
      automationState: captureAutomationState(),
      comboOrchestrationState: captureComboOrchestrationState(),
      candidateState: captureCandidateState(),
      environmentState
    };

    runtimeState.lastCaptureTime = environmentState.currentTime;
    runtimeState.lastGameState = gameState;
    return gameState;
  }

  function captureEconomyState(Game, buffState, buildingState, warnings) {
    const cookies = safeNumber(Game.cookies, 0);
    const liveCps = captureLiveCps(Game, buffState, warnings);
    const rawCps = captureRawCps(Game, buildingState, warnings);
    const baseCps = captureBaseCps(Game, rawCps, liveCps, buffState, warnings);
    const cookiesPerClick = safeNumber(Game.computedMouseCps, safeNumber(Game.mouseCps, 0));
    return {
      cookies,
      bank: cookies,
      baseCps,
      liveCps,
      rawCps,
      cookiesPerClick,
      effectiveClickCps: cookiesPerClick * getActiveClickerCps(),
      cookiesEarnedThisAscension: safeNumber(Game.cookiesEarned, null),
      cookiesBakedThisRun: safeNumber(Game.cookiesReset, null),
      cookiesBakedAllTime: safeNumber(Game.cookiesEarned, null),
      highestUnbuffedCpsThisAscension: safeNumber(Game.cookiesPs, baseCps)
    };
  }

  function captureLiveCps(Game, _buffState, warnings) {
    const directCandidates = [
      Game.cookiesPs,
      Game.currentCps,
      Game.liveCps,
      typeof Game.getCps === "function" ? callNumber(() => Game.getCps(), null) : null
    ];
    const liveCps = directCandidates.map(numberOrNull).find((value) => value !== null);
    if (liveCps !== undefined) return liveCps;
    warnings.push("liveCps_unavailable_defaulted_to_0");
    return 0;
  }

  function captureRawCps(Game, buildingState, warnings) {
    const explicitCandidates = [
      Game.rawCps,
      Game.rawCookiesPs,
      Game.cookiesPsRaw,
      Game.cookiesPsBase,
      typeof Game.getRawCookiesPs === "function" ? callNumber(() => Game.getRawCookiesPs(), null) : null
    ];
    const explicitRaw = explicitCandidates.map(numberOrNull).find((value) => value !== null);
    if (explicitRaw !== undefined) return explicitRaw;

    const buildingBaseCps = safeArray(buildingState && buildingState.buildingBaseCps);
    const buildingSum = buildingBaseCps.reduce((sum, value) => sum + safeNumber(value, 0), 0);
    if (buildingSum > 0) {
      warnings.push("rawCps_estimated_from_buildings");
      return buildingSum;
    }

    const cookiesPs = safeNumber(Game.cookiesPs, null);
    if (cookiesPs !== null) {
      warnings.push("rawCps_fallback_to_Game.cookiesPs");
      return cookiesPs;
    }

    warnings.push("rawCps_unavailable_defaulted_to_0");
    return 0;
  }

  function captureBaseCps(Game, rawCps, liveCps, _buffState, warnings) {
    const explicitCandidates = [
      Game.unbuffedCps,
      Game.baseCps,
      Game.cookiesPsUnbuffed,
      typeof Game.getUnbuffedCps === "function" ? callNumber(() => Game.getUnbuffedCps(), null) : null,
      typeof Game.getBaseCps === "function" ? callNumber(() => Game.getBaseCps(), null) : null
    ];
    const explicitBase = explicitCandidates.map(numberOrNull).find((value) => value !== null);
    if (explicitBase !== undefined) return explicitBase;

    if (safeNumber(rawCps, 0) > 0 && warnings.includes("rawCps_estimated_from_buildings")) {
      return rawCps;
    }

    const cookiesPs = safeNumber(Game.cookiesPs, null);
    if (cookiesPs !== null) {
      warnings.push("baseCps_fallback_to_Game.cookiesPs");
      return cookiesPs;
    }

    if (safeNumber(liveCps, 0) > 0) {
      warnings.push("baseCps_fallback_to_liveCps");
      return liveCps;
    }

    warnings.push("baseCps_unavailable_defaulted_to_0");
    return 0;
  }

  function emptyEconomyState() {
    return {
      cookies: 0,
      bank: 0,
      baseCps: 0,
      liveCps: 0,
      rawCps: 0,
      cookiesPerClick: null,
      effectiveClickCps: null,
      cookiesEarnedThisAscension: null,
      cookiesBakedThisRun: null,
      cookiesBakedAllTime: null,
      highestUnbuffedCpsThisAscension: null
    };
  }

  function captureBankReserveState(economyState) {
    const baseCps = safeNumber(economyState.baseCps, 0);
    const liveCps = safeNumber(economyState.liveCps, 0);
    const hardReserve = baseCps * 6000;
    return {
      targetCookies: hardReserve,
      targetSecondsOfBaseCps: 6000,
      targetSecondsOfLiveCps: liveCps > 0 ? hardReserve / liveCps : null,
      reason: "lucky_cap",
      hardReserve,
      softReserve: hardReserve * 0.5,
      penaltyIfViolated: null,
      bankAfterCandidatePurchase: null,
      reserveSatisfied: safeNumber(economyState.bank, 0) >= hardReserve
    };
  }

  function captureBuildingState(Game, warnings) {
    const objects = safeArray(Game.ObjectsById);
    const buildingCounts = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingLevels = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingPrices = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingSellValues = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingBaseCps = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingEffectiveCps = Array(BUILDING_SLOT_COUNT).fill(0);
    const buildingCpsContribution = Array(BUILDING_SLOT_COUNT).fill(0);
    const bulkBuyCosts = {
      buy1: Array(BUILDING_SLOT_COUNT).fill(0),
      buy10: Array(BUILDING_SLOT_COUNT).fill(0),
      buy100: Array(BUILDING_SLOT_COUNT).fill(0),
      buyMax: Array.from({ length: BUILDING_SLOT_COUNT }, () => ({ amount: 0, cost: 0 }))
    };

    for (let index = 0; index < BUILDING_SLOT_COUNT; index += 1) {
      const building = objects[index];
      if (!building) continue;
      buildingCounts[index] = safeNumber(building.amount, 0);
      buildingLevels[index] = safeNumber(building.level, 0);
      buildingPrices[index] = callNumber(() => building.getPrice(), safeNumber(building.price, 0));
      buildingSellValues[index] = callNumber(() => building.sellPrice(1), buildingPrices[index] * 0.25);
      buildingBaseCps[index] = typeof building.storedCps === "function"
        ? callNumber(() => building.storedCps(), 0)
        : safeNumber(building.storedCps, 0);
      buildingEffectiveCps[index] = typeof building.cps === "function"
        ? callNumber(() => building.cps(Game), buildingBaseCps[index])
        : buildingBaseCps[index];
      bulkBuyCosts.buy1[index] = callNumber(() => building.getSumPrice(1), geometricCost(buildingPrices[index], 1));
      bulkBuyCosts.buy10[index] = callNumber(() => building.getSumPrice(10), geometricCost(buildingPrices[index], 10));
      bulkBuyCosts.buy100[index] = callNumber(() => building.getSumPrice(100), geometricCost(buildingPrices[index], 100));
      bulkBuyCosts.buyMax[index] = calculateBuyMax(buildingPrices[index], safeNumber(Game.cookies, 0));
    }

    const totalEffectiveCps = buildingEffectiveCps.reduce((sum, value) => sum + safeNumber(value, 0), 0);
    buildingEffectiveCps.forEach((value, index) => {
      buildingCpsContribution[index] = totalEffectiveCps > 0 ? safeNumber(value, 0) / totalEffectiveCps : 0;
    });
    if (!objects.length) warnings.push("Game.ObjectsById was empty; building arrays use zero defaults");

    return {
      buildingCounts,
      buildingLevels,
      buildingPrices,
      buildingSellValues,
      buildingBaseCps,
      buildingEffectiveCps,
      buildingCpsContribution,
      bulkBuyCosts,
      bulkBuyGains: {
        buy1: Array(BUILDING_SLOT_COUNT).fill(0),
        buy10: Array(BUILDING_SLOT_COUNT).fill(0),
        buy100: Array(BUILDING_SLOT_COUNT).fill(0),
        buyMax: Array(BUILDING_SLOT_COUNT).fill(0)
      },
      nextBuildingThresholds: [],
      sellEfficiency: []
    };
  }

  function emptyBuildingState() {
    return {
      buildingCounts: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingLevels: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingPrices: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingSellValues: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingBaseCps: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingEffectiveCps: Array(BUILDING_SLOT_COUNT).fill(0),
      buildingCpsContribution: Array(BUILDING_SLOT_COUNT).fill(0),
      bulkBuyCosts: {
        buy1: Array(BUILDING_SLOT_COUNT).fill(0),
        buy10: Array(BUILDING_SLOT_COUNT).fill(0),
        buy100: Array(BUILDING_SLOT_COUNT).fill(0),
        buyMax: Array.from({ length: BUILDING_SLOT_COUNT }, () => ({ amount: 0, cost: 0 }))
      },
      bulkBuyGains: {
        buy1: Array(BUILDING_SLOT_COUNT).fill(0),
        buy10: Array(BUILDING_SLOT_COUNT).fill(0),
        buy100: Array(BUILDING_SLOT_COUNT).fill(0),
        buyMax: Array(BUILDING_SLOT_COUNT).fill(0)
      },
      nextBuildingThresholds: [],
      sellEfficiency: []
    };
  }

  function geometricCost(currentPrice, amount) {
    let total = 0;
    let price = safeNumber(currentPrice, 0);
    for (let index = 0; index < amount; index += 1) {
      total += price;
      price *= 1.15;
    }
    return total;
  }

  function calculateBuyMax(currentPrice, cookies) {
    let amount = 0;
    let cost = 0;
    let price = safeNumber(currentPrice, 0);
    while (amount < 10000 && price > 0 && cost + price <= cookies) {
      cost += price;
      amount += 1;
      price *= 1.15;
    }
    return { amount, cost };
  }

  function captureUpgradeState(Game, warnings) {
    const allUpgrades = safeArray(Game.UpgradesById);
    const storeObjects = safeArray(Game.UpgradesInStore);
    const storeUpgrades = storeObjects.map(mapUpgrade);
    const affordableObjects = storeObjects.filter((upgrade) => canBuyUpgradeNow(upgrade, Game));
    warnings.push("lockedKnownUpgrades capture is heuristic-limited and returns an empty list in this runtime step");
    return {
      ownedUpgrades: allUpgrades.filter((upgrade) => upgrade && (upgrade.bought === 1 || upgrade.bought === true)).map(mapUpgrade),
      storeUpgrades,
      affordableStoreUpgrades: affordableObjects.map(mapUpgrade),
      visibleButUnaffordableUpgrades: storeObjects.filter((upgrade) => !affordableObjects.includes(upgrade)).map(mapUpgrade),
      lockedKnownUpgrades: [],
      upgradeCandidates: [],
      upgradeChains: [],
      nextUnlocks: {
        buildingThresholdUnlocks: [],
        achievementUnlocks: [],
        goldenCookieUnlocks: [],
        researchUnlocks: [],
        seasonUnlocks: [],
        heavenlyUnlocks: []
      },
      upgradeMetadata: allUpgrades.map(mapUpgrade),
      toggleUpgradesState: [],
      researchState: {
        isResearchActive: null,
        currentResearchUpgrade: null,
        nextResearchUpgrade: null,
        timeRemaining: null,
        researchPurchased: [],
        oneMindUnlocked: null,
        grandmapocalypseProgress: null
      },
      seasonalDrops: {
        christmasDrops: [],
        halloweenDrops: [],
        easterEggs: [],
        valentinesUpgrades: [],
        businessDayUpgrades: [],
        missingDrops: [],
        dropRateModifiers: []
      },
      heavenlyUpgrades: {
        owned: [],
        available: [],
        affordable: [],
        lockedKnown: [],
        permanentUpgradeSlots: [],
        nextImportantHeavenlyUpgrade: null
      }
    };
  }

  function emptyUpgradeState() {
    return captureUpgradeState({ UpgradesById: [], UpgradesInStore: [], cookies: 0 }, []);
  }

  function mapUpgrade(upgrade) {
    const name = safeString(upgrade && upgrade.name, "");
    const pool = safeString(upgrade && upgrade.pool, "");
    const isToggle = pool === "toggle" || /switch|veil/i.test(name);
    const isResearch = /research|bingo|one mind|communal brainsweep|elder pact/i.test(name);
    const isHeavenly = pool === "prestige";
    const isFortune = pool === "fortune" || /fortune/i.test(name);
    const isCookieUpgrade = pool === "cookie" || /cookie/i.test(name);
    const isKittenUpgrade = /kitten/i.test(name);
    const isGoldenCookieUpgrade = /golden|lucky|serendipity/i.test(name);
    let type = safeString(pool, "unknown");
    if (isKittenUpgrade) type = "kitten";
    else if (isGoldenCookieUpgrade) type = "golden";
    else if (isResearch) type = "research";
    else if (isHeavenly) type = "heavenly";
    else if (isToggle) type = "toggle";
    else if (isFortune) type = "fortune";
    else if (isCookieUpgrade) type = "cookie";
    return {
      id: safeNumber(upgrade && upgrade.id, null),
      name,
      price: callNumber(() => upgrade.getPrice(), safeNumber(upgrade && upgrade.basePrice, safeNumber(upgrade && upgrade.price, 0))),
      pool,
      type,
      order: safeNumber(upgrade && upgrade.order, null),
      unlocked: safeBoolean(Boolean(upgrade && (upgrade.unlocked === 1 || upgrade.unlocked === true)), false),
      bought: safeBoolean(Boolean(upgrade && (upgrade.bought === 1 || upgrade.bought === true)), false),
      isToggle,
      isSeasonal: /christmas|halloween|easter|valentine|business/i.test(pool) || /reindeer|santa|egg|heart|cookie/i.test(name),
      isHeavenly,
      isResearch,
      isFortune,
      isCookieUpgrade,
      isKittenUpgrade,
      isGoldenCookieUpgrade
    };
  }

  function canBuyUpgradeNow(upgrade, Game) {
    if (!upgrade) return false;
    if (typeof upgrade.canBuy === "function") return Boolean(callValue(() => upgrade.canBuy(), false));
    const price = callNumber(() => upgrade.getPrice(), safeNumber(upgrade.basePrice, safeNumber(upgrade.price, 0)));
    return (upgrade.unlocked === 1 || upgrade.unlocked === true) && upgrade.bought !== 1 && price <= safeNumber(Game.cookies, 0);
  }

  function captureAchievementMilkState(Game, warnings) {
    const achievements = safeArray(Game.AchievementsById).map((achievement) => ({
      id: safeNumber(achievement && achievement.id, null),
      name: safeString(achievement && achievement.name, ""),
      won: Boolean(achievement && (achievement.won === 1 || achievement.won === true)),
      hide: safeNumber(achievement && achievement.hide, null)
    }));
    const achievementCount = achievements.filter((achievement) => achievement.won).length;
    const shadowAchievementCount = achievements.filter((achievement) => achievement.won && achievement.hide === 3).length;
    const normalAchievementCount = achievementCount - shadowAchievementCount;
    if (Game.GetHeavenlyMultiplier === undefined) warnings.push("kittenMultiplier could not be precisely derived from Game API; using null");
    return {
      achievements,
      achievementCount,
      normalAchievementCount,
      shadowAchievementCount,
      milk: normalAchievementCount * 0.04,
      milkProgress: safeNumber(Game.milkProgress, null),
      kittenMultiplier: null,
      ownedKittenUpgrades: safeArray(Game.UpgradesById)
        .filter((upgrade) => upgrade && (upgrade.bought === 1 || upgrade.bought === true) && /kitten/i.test(upgrade.name || ""))
        .map((upgrade) => upgrade.name),
      availableKittenUpgrades: safeArray(Game.UpgradesInStore)
        .filter((upgrade) => upgrade && /kitten/i.test(upgrade.name || ""))
        .map((upgrade) => upgrade.name),
      nextAchievementTargets: []
    };
  }

  function emptyAchievementMilkState() {
    return {
      achievements: [],
      achievementCount: null,
      normalAchievementCount: null,
      shadowAchievementCount: null,
      milk: null,
      milkProgress: null,
      kittenMultiplier: null,
      ownedKittenUpgrades: [],
      availableKittenUpgrades: [],
      nextAchievementTargets: []
    };
  }

  function captureBuffState(Game) {
    const rawBuffs = Object.values(safeObject(Game.buffs));
    let cpsMultiplier = 1;
    let clickMultiplier = 1;
    let hasCps = false;
    let hasClick = false;
    const buffs = rawBuffs.map((buff) => {
      const name = safeString(buff && buff.name, "");
      const affects = inferBuffAffects(buff, name);
      const multiplier = safeNumber(buff && buff.multCpS, safeNumber(buff && buff.multClick, safeNumber(buff && buff.power, 1)));
      const isNegative = /clot|rusted|debuff/i.test(name) || multiplier < 1;
      if (finitePositive(buff && buff.multCpS)) {
        cpsMultiplier *= Number(buff.multCpS);
        hasCps = true;
      }
      if (finitePositive(buff && buff.multClick)) {
        clickMultiplier *= Number(buff.multClick);
        hasClick = true;
      }
      return {
        name,
        type: inferBuffType(buff, name, affects),
        multiplier,
        startTime: null,
        duration: normalizeFrames(buff && buff.maxTime),
        remainingTime: normalizeFrames(buff && buff.time),
        affects,
        source: "Game.buffs",
        isPositive: !isNegative && multiplier >= 1,
        isNegative
      };
    });
    const buffRemainingTimes = {};
    buffs.forEach((buff) => {
      buffRemainingTimes[buff.name] = buff.remainingTime;
    });
    const activeComponents = buffs.map((buff) => buff.name).filter(Boolean);
    const positiveRemaining = buffs.filter((buff) => buff.isPositive && buff.remainingTime > 0).map((buff) => buff.remainingTime);
    return {
      buffs,
      cpsBuffs: buffs.filter((buff) => buff.affects.includes("cps")),
      clickBuffs: buffs.filter((buff) => buff.affects.includes("click")),
      negativeBuffs: buffs.filter((buff) => buff.isNegative),
      buffMultipliers: {
        cpsMultiplier: hasCps ? cpsMultiplier : 1,
        clickMultiplier: hasClick ? clickMultiplier : 1,
        buildingMultiplier: 1,
        priceMultiplier: 1
      },
      buffRemainingTimes,
      comboState: {
        isComboActive: activeComponents.length >= 2,
        comboType: activeComponents.length >= 2 ? "active_combo" : null,
        activeComponents,
        estimatedValue: 0,
        remainingWindow: positiveRemaining.length ? Math.min.apply(null, positiveRemaining) : 0,
        recommendedAction: activeComponents.length >= 2 ? "prefer_combo_candidates_and_protect_bank" : "normal_planning"
      }
    };
  }

  function emptyBuffState() {
    return {
      buffs: [],
      cpsBuffs: [],
      clickBuffs: [],
      negativeBuffs: [],
      buffMultipliers: { cpsMultiplier: 1, clickMultiplier: 1, buildingMultiplier: 1, priceMultiplier: 1 },
      buffRemainingTimes: {},
      comboState: { isComboActive: false, comboType: null, activeComponents: [], estimatedValue: 0, remainingWindow: 0, recommendedAction: "normal_planning" }
    };
  }

  function captureShimmerState(Game) {
    const shimmersOnScreen = safeArray(Game.shimmers).map((shimmer, index) => {
      const type = shimmer && (shimmer.wrath === 1 || shimmer.wrath === true) ? "wrath_cookie" : mapShimmerType(shimmer && shimmer.type);
      return {
        id: safeString(shimmer && shimmer.id, String(index)),
        type,
        spawnSource: "Game.shimmers",
        spawnTime: null,
        duration: normalizeFrames(shimmer && shimmer.dur),
        remainingTime: normalizeFrames(shimmer && shimmer.life),
        position: { x: safeNumber(shimmer && shimmer.x, null), y: safeNumber(shimmer && shimmer.y, null) },
        predictedOutcome: null,
        shouldClick: type === "golden_cookie" || type === "reindeer"
      };
    });
    return {
      shimmersOnScreen,
      goldenCookiesOnScreen: shimmersOnScreen.filter((shimmer) => shimmer.type === "golden_cookie").length,
      wrathCookiesOnScreen: shimmersOnScreen.filter((shimmer) => shimmer.type === "wrath_cookie").length,
      reindeerOnScreen: shimmersOnScreen.filter((shimmer) => shimmer.type === "reindeer").length,
      shimmerDetails: shimmersOnScreen,
      goldenCookieSystem: {
        clickedCount: safeNumber(Game.goldenClicks, null),
        missedCount: safeNumber(Game.missedGoldenClicks, null),
        lastSpawnTime: null,
        lastClickTime: null,
        lastOutcome: null,
        previousOutcome: null,
        nextSpawnMin: null,
        nextSpawnMax: null,
        onScreenDuration: null,
        effectDurationMultiplier: null,
        frequencyMultiplier: null
      },
      wrathCookieSystem: {},
      reindeerSystem: {}
    };
  }

  function emptyShimmerState() {
    return {
      shimmersOnScreen: [],
      goldenCookiesOnScreen: 0,
      wrathCookiesOnScreen: 0,
      reindeerOnScreen: 0,
      shimmerDetails: [],
      goldenCookieSystem: {
        clickedCount: null,
        missedCount: null,
        lastSpawnTime: null,
        lastClickTime: null,
        lastOutcome: null,
        previousOutcome: null,
        nextSpawnMin: null,
        nextSpawnMax: null,
        onScreenDuration: null,
        effectDurationMultiplier: null,
        frequencyMultiplier: null
      },
      wrathCookieSystem: {},
      reindeerSystem: {}
    };
  }

  function captureGrandmapocalypseState(Game) {
    const wrinklers = safeArray(Game.wrinklers).map((wrinkler, index) => {
      const suckedCookies = safeNumber(wrinkler && wrinkler.sucked, 0);
      const phase = suckedCookies > 0 ? "sucking" : safeNumber(wrinkler && wrinkler.phase, 0) > 0 ? "spawning" : "absent";
      return {
        id: index,
        phase,
        hp: safeNumber(wrinkler && wrinkler.hp, null),
        type: safeString(wrinkler && wrinkler.type, null),
        isShiny: Boolean(wrinkler && wrinkler.type === 1),
        suckedCookies,
        rewardIfPopped: suckedCookies * 1.1,
        isSucking: suckedCookies > 0,
        position: { x: safeNumber(wrinkler && wrinkler.x, null), y: safeNumber(wrinkler && wrinkler.y, null) }
      };
    });
    return {
      grandmapocalypseStage: mapGrandmapocalypseStage(safeNumber(Game.elderWrath, 0)),
      researchState: null,
      pledgeState: {
        active: Boolean(Game.pledges > 0),
        remainingTime: null,
        canBuyPledge: null,
        pledgeCost: null
      },
      covenantState: {
        active: Boolean(callValue(() => Game.Has && Game.Has("Elder Covenant"), false)),
        cpsPenalty: null,
        canRevoke: null,
        revokeCost: null
      },
      wrinklers,
      wrinklerCount: wrinklers.filter((wrinkler) => wrinkler.phase !== "absent").length,
      maxWrinklers: callNumber(() => Game.getWrinklersMax(), null),
      totalSuckedCookies: wrinklers.reduce((sum, wrinkler) => sum + safeNumber(wrinkler.suckedCookies, 0), 0),
      wrathCookieRate: null
    };
  }

  function emptyGrandmapocalypseState() {
    return {
      grandmapocalypseStage: null,
      researchState: null,
      pledgeState: { active: null, remainingTime: null, canBuyPledge: null, pledgeCost: null },
      covenantState: { active: null, cpsPenalty: null, canRevoke: null, revokeCost: null },
      wrinklers: [],
      wrinklerCount: null,
      maxWrinklers: null,
      totalSuckedCookies: null,
      wrathCookieRate: null
    };
  }

  function capturePantheonState(Game, warnings) {
    const temple = Game.Objects && Game.Objects["Temple"];
    const minigame = temple && temple.minigame;
    const templeLevel = temple ? safeNumber(temple.level, null) : null;
    if (!minigame) return emptyPantheonState(false, templeLevel);
    const slots = {
      diamond: resolvePantheonSlot(minigame, getSlotValue(minigame.slot, "diamond", 0)),
      ruby: resolvePantheonSlot(minigame, getSlotValue(minigame.slot, "ruby", 1)),
      jade: resolvePantheonSlot(minigame, getSlotValue(minigame.slot, "jade", 2))
    };
    if (!minigame.gods) warnings.push("Pantheon spirits were captured from slots only; effect values are null");
    const godzamokSlot = Object.keys(slots).find((slot) => /Godzamok/i.test(slots[slot] || "")) || null;
    return {
      unlocked: true,
      templeLevel,
      slots,
      activeSpirits: Object.values(slots).filter(Boolean),
      swapsRemaining: safeNumber(minigame.swaps, null),
      maxSwaps: null,
      nextSwapRechargeTime: null,
      spiritEffects: pantheonEffectsNull(),
      godzamokState: {
        isSlotted: Boolean(godzamokSlot),
        slot: godzamokSlot,
        active: false,
        remainingTime: null,
        buildingsSoldForBuff: null,
        currentClickMultiplier: null,
        sellableBuildings: [],
        recommendedSellPlan: []
      }
    };
  }

  function emptyPantheonState(unlocked, templeLevel) {
    return {
      unlocked: Boolean(unlocked),
      templeLevel,
      slots: { diamond: null, ruby: null, jade: null },
      activeSpirits: [],
      swapsRemaining: null,
      maxSwaps: null,
      nextSwapRechargeTime: null,
      spiritEffects: pantheonEffectsNull(),
      godzamokState: {
        isSlotted: false,
        slot: null,
        active: false,
        remainingTime: null,
        buildingsSoldForBuff: null,
        currentClickMultiplier: null,
        sellableBuildings: [],
        recommendedSellPlan: []
      }
    };
  }

  function pantheonEffectsNull() {
    return {
      cpsMultiplier: null,
      milkMultiplier: null,
      buildingMultiplier: null,
      goldenCookieModifier: null,
      wrinklerModifier: null,
      clickModifier: null,
      priceModifier: null
    };
  }

  function getSlotValue(slots, name, index) {
    if (Array.isArray(slots)) return slots[index];
    if (slots && typeof slots === "object") return slots[name] === undefined ? slots[index] : slots[name];
    return null;
  }

  function resolvePantheonSlot(minigame, value) {
    if (value === null || value === undefined || value === -1) return null;
    if (typeof value === "object") return safeString(value.name, null);
    const gods = Object.values(safeObject(minigame.gods)).concat(safeArray(minigame.godsById));
    const match = gods.find((god) => god && (String(god.id) === String(value) || god.name === value));
    return match ? safeString(match.name, null) : safeString(value, null);
  }

  function captureGrimoireState(Game, warnings) {
    const tower = Game.Objects && Game.Objects["Wizard tower"];
    const minigame = tower && tower.minigame;
    if (!minigame) return emptyGrimoireState(false, tower ? safeNumber(tower.amount, null) : null, tower ? safeNumber(tower.level, null) : null, 0, 0, 0, null);
    const fthof = minigame.spells && minigame.spells["hand of fate"];
    const cost = fthof && typeof minigame.getSpellCost === "function" ? callNumber(() => minigame.getSpellCost(fthof), null) : null;
    if (cost === null) warnings.push("Force the Hand of Fate cost could not be captured precisely");
    const totalSpellsCast = [
      minigame.spellsCastTotal,
      minigame.spellsCast,
      Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].minigame && Game.Objects["Wizard tower"].minigame.spellsCastTotal,
      Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].minigame && Game.Objects["Wizard tower"].minigame.spellsCast
    ].map(numberOrNull).find((value) => value !== null);
    if (totalSpellsCast === undefined) warnings.push("Grimoire total spell cast count could not be captured");
    const state = emptyGrimoireState(true, safeNumber(tower.amount, null), safeNumber(tower.level, null), safeNumber(minigame.magic, 0), safeNumber(minigame.magicM, 0), safeNumber(minigame.magicPS, 0), cost);
    state.buildingsOwned = safeNumber(Game.BuildingsOwned, safeArray(Game.ObjectsById).reduce((sum, building) => sum + safeNumber(building && building.amount, 0), 0));
    state.supremeIntellectAuraMult = typeof Game.auraMult === "function" ? callNumber(() => Game.auraMult("Supreme Intellect"), 0) : 0;
    state.supremeIntellectActive = state.supremeIntellectAuraMult > 0;
    state.diminishIneptitudeActive = typeof Game.hasBuff === "function" ? Boolean(callValue(() => Game.hasBuff("Magic adept"), false)) : Boolean(Game.buffs && Game.buffs["Magic adept"]);
    state.magicIneptActive = typeof Game.hasBuff === "function" ? Boolean(callValue(() => Game.hasBuff("Magic inept"), false)) : Boolean(Game.buffs && Game.buffs["Magic inept"]);
    state.fthofSpellName = safeString(fthof && fthof.name, "Force the Hand of Fate");
    state.fthofSpellId = safeNumber(fthof && fthof.id, null);
    state.fthofFailChance = fthof && typeof minigame.getFailChance === "function" ? callNumber(() => minigame.getFailChance(fthof), null) : null;
    if (state.fthofFailChance === null) warnings.push("Force the Hand of Fate fail chance could not be captured precisely");
    state.fthofRuntimeCheck = inspectFtHoFRuntimeAlgorithm(Game, minigame, fthof, cost, state.fthofFailChance);
    if (!state.fthofRuntimeCheck.verified) warnings.push("Force the Hand of Fate runtime algorithm could not be verified; prediction confidence is unsafe");
    state.castHistory = {
      totalSpellsCast: totalSpellsCast === undefined ? null : totalSpellsCast,
      spellsCastThisAscension: numberOrNull(minigame.spellsCast),
      lastSpell: safeString(minigame.lastSpell, null),
      lastOutcome: safeString(minigame.lastOutcome, null),
      lastBackfire: minigame.lastBackfire === true
    };
    return state;
  }

  function emptyGrimoireState(unlocked, count, level, magic, maxMagic, magicRegen, fthofCost) {
    const canCost = Number.isFinite(Number(fthofCost));
    return {
      unlocked: Boolean(unlocked),
      wizardTowerCount: count,
      wizardTowerLevel: level,
      buildingsOwned: null,
      supremeIntellectAuraMult: 0,
      supremeIntellectActive: false,
      diminishIneptitudeActive: false,
      magicIneptActive: false,
      fthofSpellName: "Force the Hand of Fate",
      fthofSpellId: null,
      fthofFailChance: null,
      fthofRuntimeCheck: { verified: false, reason: "grimoire_missing", warnings: ["grimoire_missing"], checks: {} },
      currentMagic: magic,
      maxMagic,
      magicRegen,
      spells: [],
      spellCosts: {
        forceTheHandOfFate: canCost ? fthofCost : null,
        conjureBakedGoods: null,
        stretchTime: null,
        spontaneousEdifice: null,
        hagglerCharm: null,
        resurrectAbomination: null,
        diminishIneptitude: null,
        gamblerFeverDream: null
      },
      canCast: canCost ? [{ spellName: "Force the Hand of Fate", affordableByMagic: magic >= fthofCost, blockedByState: false, reason: "captured_magic_cost" }] : [],
      castHistory: { totalSpellsCast: null, lastSpell: null, lastOutcome: null, lastBackfire: null, spellsCastThisAscension: null },
      predictedSpellOutcomes: { nextFtHoF: null, nextFtHoFBackfire: null, secondFtHoF: null, confidence: "unknown" },
      lumpRefillState: { canRefill: null, lastRefillTime: null, refillCooldownRemaining: null }
    };
  }

  function inspectFtHoFRuntimeAlgorithm(Game, minigame, spell, cost, failChance) {
    const sources = {
      win: functionSource(spell && spell.win),
      fail: functionSource(spell && spell.fail),
      failFunc: functionSource(spell && spell.failFunc),
      castSpell: functionSource(minigame && minigame.castSpell),
      getFailChance: functionSource(minigame && minigame.getFailChance)
    };
    const checks = {
      hasSpell: Boolean(spell),
      hasWinFunction: Boolean(sources.win),
      hasFailFunction: Boolean(sources.fail),
      castSeedsWithTotal: /seedrandom\s*\(\s*Game\.seed\s*\+\s*['"]\/['"]\s*\+\s*M\.spellsCastTotal\s*\)/.test(sources.castSpell),
      castIncrementsTotal: /M\.spellsCastTotal\s*\+\+/.test(sources.castSpell),
      castUsesFailChance: /Math\.random\s*\(\s*\)\s*<\s*\(\s*1\s*-\s*failChance\s*\)/.test(sources.castSpell),
      failChanceUsesMagicAdept: /Magic adept/.test(sources.getFailChance),
      failChanceUsesMagicInept: /Magic inept/.test(sources.getFailChance),
      failChanceUsesSupremeIntellect: /Supreme Intellect/.test(sources.getFailChance),
      failFuncUsesGoldenCount: /0\.15\s*\*\s*Game\.shimmerTypes\[['"]golden['"]\]\.n/.test(sources.failFunc),
      winCreatesNoWrathGolden: /new Game\.shimmer\(['"]golden['"]\s*,\s*\{\s*noWrath\s*:\s*true\s*\}\s*\)/.test(sources.win),
      winHasBaseChoices: /choices\.push\(['"]frenzy['"]\s*,\s*['"]multiply cookies['"]\)/.test(sources.win),
      winChecksDragonflight: /Game\.hasBuff\(['"]Dragonflight['"]\)/.test(sources.win),
      winHasCookieStormBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.1/.test(sources.win) && /cookie storm/.test(sources.win) && /blab/.test(sources.win),
      winHasBuildingSpecialBranch: /Game\.BuildingsOwned\s*>=\s*10/.test(sources.win) && /building special/.test(sources.win),
      winHasCookieStormDropBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.15/.test(sources.win) && /cookie storm drop/.test(sources.win),
      winHasFreeSugarLumpBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.0001/.test(sources.win) && /free sugar lump/.test(sources.win),
      winUsesChoose: /newShimmer\.force\s*=\s*choose\(choices\)/.test(sources.win),
      failCreatesWrathGolden: /new Game\.shimmer\(['"]golden['"]\s*,\s*\{\s*wrath\s*:\s*true\s*\}\s*\)/.test(sources.fail),
      failHasBaseChoices: /choices\.push\(['"]clot['"]\s*,\s*['"]ruin cookies['"]\)/.test(sources.fail),
      failHasCursedFingerBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.1/.test(sources.fail) && /cursed finger/.test(sources.fail) && /blood frenzy/.test(sources.fail),
      failHasFreeSugarLumpBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.003/.test(sources.fail) && /free sugar lump/.test(sources.fail),
      failHasBlabBranch: /Math\.random\s*\(\s*\)\s*<\s*0\.1/.test(sources.fail) && /blab/.test(sources.fail),
      failUsesChoose: /newShimmer\.force\s*=\s*choose\(choices\)/.test(sources.fail)
    };
    const missingChecks = Object.keys(checks).filter((key) => checks[key] !== true);
    const verified = missingChecks.length === 0;
    return {
      verified,
      reason: verified ? "cookie_clicker_fthof_runtime_fingerprint_matched" : "cookie_clicker_fthof_runtime_fingerprint_mismatch",
      gameVersion: safeString(Game && Game.version, null),
      spellName: safeString(spell && spell.name, null),
      spellId: safeNumber(spell && spell.id, null),
      spellCost: numberOrNull(cost),
      failChance: numberOrNull(failChance),
      checks,
      missingChecks,
      sourceHashes: {
        win: sourceHash(sources.win),
        fail: sourceHash(sources.fail),
        failFunc: sourceHash(sources.failFunc),
        castSpell: sourceHash(sources.castSpell),
        getFailChance: sourceHash(sources.getFailChance)
      },
      warnings: missingChecks
    };
  }

  function functionSource(value) {
    if (typeof value !== "function") return "";
    try {
      return Function.prototype.toString.call(value);
    } catch (_error) {
      return "";
    }
  }

  function sourceHash(text) {
    const source = safeString(text, "");
    let hash = 2166136261;
    for (let index = 0; index < source.length; index += 1) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(16);
  }

  function captureGardenState(Game, warnings) {
    const farm = Game.Objects && Game.Objects["Farm"];
    const minigame = farm && farm.minigame;
    if (!minigame) return emptyGardenState(false, farm ? safeNumber(farm.level, null) : null, null, null, false);
    const plants = captureGardenPlants(minigame, warnings);
    return Object.assign(emptyGardenState(true, safeNumber(farm.level, null), getGardenPlotSize(minigame), safeString(minigame.soil, null), Boolean(minigame.freeze)), {
      plants,
      unlockedSeeds: Object.values(safeObject(minigame.plants)).filter((plant) => plant && plant.unlocked).map((plant) => safeString(plant.name, "")),
      harvestTargets: plants.filter((plant) => plant.isMature && plant.canHarvest)
    });
  }

  function emptyGardenState(unlocked, farmLevel, plotSize, soil, isFrozen) {
    return {
      unlocked: Boolean(unlocked),
      farmLevel,
      plotSize,
      soil,
      isFrozen,
      nextTickTime: null,
      plants: [],
      unlockedSeeds: [],
      gardenEffects: {
        cpsMultiplier: null,
        goldenCookieFrequencyModifier: null,
        goldenCookieGainModifier: null,
        milkModifier: null,
        buildingModifier: null,
        clickModifier: null
      },
      harvestTargets: []
    };
  }

  function getGardenPlotSize(minigame) {
    if (Array.isArray(minigame.plot) && Array.isArray(minigame.plot[0])) {
      return { rows: minigame.plot.length, columns: minigame.plot[0].length };
    }
    return null;
  }

  function captureGardenPlants(minigame, warnings) {
    const plot = safeArray(minigame.plot);
    const plantsById = safeArray(minigame.plantsById);
    if (!plot.length) {
      warnings.push("Garden plot grid was not available; plants is empty");
      return [];
    }
    const plants = [];
    plot.forEach((row, y) => {
      safeArray(row).forEach((tile, x) => {
        const plantId = Array.isArray(tile) ? tile[0] : tile && tile.id;
        if (!plantId) return;
        const plant = plantsById[plantId] || {};
        const age = safeNumber(Array.isArray(tile) ? tile[1] : tile.age, null);
        const maturity = safeNumber(plant.mature, null);
        plants.push({
          slot: { x, y },
          plantType: safeString(plant.name, String(plantId)),
          age,
          maturity,
          isMature: maturity === null ? null : age >= maturity,
          timeToMature: null,
          timeToDecay: null,
          effects: [],
          canHarvest: !minigame.freeze
        });
      });
    });
    return plants;
  }

  function captureStockMarketState(Game, warnings) {
    const bank = Game.Objects && Game.Objects["Bank"];
    const minigame = bank && bank.minigame;
    if (!minigame) return emptyStockMarketState(false, bank ? safeNumber(bank.level, null) : null, null, null, safeNumber(Game.cookiesPs, null));
    const goods = Object.values(safeObject(minigame.goodsById || minigame.goods)).map((good, index) => ({
      id: safeNumber(good && good.id, index),
      name: safeString(good && good.name, ""),
      currentPrice: safeNumber(good && good.val, null),
      restingValue: safeNumber(good && good.restingVal, null),
      stockOwned: safeNumber(good && good.stock, null),
      maxStock: safeNumber(good && good.stockMax, null),
      averageBuyPrice: safeNumber(good && good.boughtVal, null),
      mode: safeString(good && good.mode, null),
      delta: safeNumber(good && good.d, null),
      history: safeArray(good && good.vals)
    }));
    if (!goods.length) warnings.push("Stock Market goods were not available or empty");
    return Object.assign(emptyStockMarketState(true, safeNumber(bank.level, null), safeNumber(minigame.officeLevel, null), safeNumber(minigame.brokers, null), safeNumber(Game.cookiesPs, null)), {
      goods,
      loans: {
        activeLoans: [],
        loanBuffs: [],
        loanDebuffs: [],
        remainingTime: null,
        canTakeLoan: false
      },
      profits: {
        currentProfit: safeNumber(minigame.profit, null),
        lifetimeProfit: safeNumber(minigame.profitAll, null),
        profitThisAscension: safeNumber(minigame.profit, null)
      }
    });
  }

  function emptyStockMarketState(unlocked, bankLevel, officeLevel, brokers, highestUnbuffedCpsThisAscension) {
    return {
      unlocked: Boolean(unlocked),
      bankLevel,
      officeLevel,
      brokers,
      goods: [],
      loans: { activeLoans: [], loanBuffs: [], loanDebuffs: [], remainingTime: null, canTakeLoan: false },
      marketTick: null,
      profits: { currentProfit: null, lifetimeProfit: null, profitThisAscension: null },
      highestUnbuffedCpsThisAscension
    };
  }

  function captureDragonState(Game, warnings) {
    const primary = safeString(Game.dragonAura, null);
    const secondary = safeString(Game.dragonAura2, null);
    warnings.push("Dragon aura switching is intentionally not executable by default");
    return {
      unlocked: Boolean(Game.dragonLevel && Game.dragonLevel > 0),
      dragonLevel: safeNumber(Game.dragonLevel, null),
      dragonAuras: { primary, secondary },
      auraSlots: secondary ? 2 : primary ? 1 : 0,
      canSwitchAura: false,
      switchAuraCost: null,
      dragonDrops: [],
      dragonBuffs: []
    };
  }

  function emptyDragonState() {
    return {
      unlocked: null,
      dragonLevel: null,
      dragonAuras: { primary: null, secondary: null },
      auraSlots: null,
      canSwitchAura: false,
      switchAuraCost: null,
      dragonDrops: [],
      dragonBuffs: []
    };
  }

  function captureSugarLumpState(Game, warnings) {
    warnings.push("Sugar lump spending is intentionally not executable");
    const sugarLumps = safeNumber(Game.lumps, 0);
    return {
      sugarLumps,
      totalSugarLumps: safeNumber(Game.lumpsTotal, sugarLumps),
      currentLumpType: safeString(Game.lumpCurrentType, null),
      lumpAge: safeNumber(Game.lumpT, null),
      timeToMature: null,
      timeToRipe: null,
      timeToFall: null,
      canHarvest: Boolean(callValue(() => Game.canLumps && Game.canLumps(), false)),
      harvestChance: null,
      lumpSpendingPlan: []
    };
  }

  function emptySugarLumpState() {
    return {
      sugarLumps: null,
      totalSugarLumps: null,
      currentLumpType: null,
      lumpAge: null,
      timeToMature: null,
      timeToRipe: null,
      timeToFall: null,
      canHarvest: null,
      harvestChance: null,
      lumpSpendingPlan: []
    };
  }

  function captureSeasonState(Game, shimmerState) {
    const reindeer = safeArray(shimmerState.shimmersOnScreen).find((shimmer) => shimmer.type === "reindeer");
    return {
      currentSeason: safeString(Game.season, "none") || "none",
      seasonRemainingTime: null,
      seasonSwitchCost: null,
      canSwitchSeason: false,
      seasonalUpgrades: [],
      seasonalDrops: [],
      santaState: {
        santaLevel: safeNumber(Game.santaLevel, null),
        santaUpgrades: [],
        missingSantaUpgrades: [],
        canUpgradeSanta: false,
        upgradeCost: null
      },
      reindeerState: {
        onScreen: Boolean(reindeer),
        spawnTime: null,
        remainingTime: reindeer ? reindeer.remainingTime : null,
        clickedCount: safeNumber(Game.reindeerClicked, null),
        missedCount: null,
        lastReward: null
      }
    };
  }

  function emptySeasonState() {
    return {
      currentSeason: null,
      seasonRemainingTime: null,
      seasonSwitchCost: null,
      canSwitchSeason: false,
      seasonalUpgrades: [],
      seasonalDrops: [],
      santaState: { santaLevel: null, santaUpgrades: [], missingSantaUpgrades: [], canUpgradeSanta: false, upgradeCost: null },
      reindeerState: { onScreen: null, spawnTime: null, remainingTime: null, clickedCount: null, missedCount: null, lastReward: null }
    };
  }

  function captureAscensionState(Game) {
    return {
      ascensionCount: safeNumber(Game.resets, 0),
      prestigeLevel: safeNumber(Game.prestige, 0),
      prestigeGainIfAscendNow: callNumber(() => Game.HowMuchPrestige(safeNumber(Game.cookiesReset, 0) + safeNumber(Game.cookiesEarned, 0)) - safeNumber(Game.prestige, 0), 0),
      heavenlyChips: safeNumber(Game.heavenlyChips, 0),
      heavenlyChipsSpent: safeNumber(Game.heavenlyChipsSpent, 0),
      heavenlyChipsAvailable: safeNumber(Game.heavenlyChips, 0),
      heavenlyUpgradesOwned: [],
      heavenlyUpgradesAffordable: [],
      permanentUpgradeSlots: [],
      challengeMode: safeString(Game.ascensionMode, "normal"),
      currentRunStartTime: null,
      currentRunDuration: null
    };
  }

  function emptyAscensionState() {
    return {
      ascensionCount: null,
      prestigeLevel: null,
      prestigeGainIfAscendNow: null,
      heavenlyChips: null,
      heavenlyChipsSpent: null,
      heavenlyChipsAvailable: null,
      heavenlyUpgradesOwned: [],
      heavenlyUpgradesAffordable: [],
      permanentUpgradeSlots: [],
      challengeMode: null,
      currentRunStartTime: null,
      currentRunDuration: null
    };
  }

  function capturePriceModifierState() {
    return {
      globalPriceMultiplier: 1,
      buildingPriceMultipliers: Array(BUILDING_SLOT_COUNT).fill(1),
      upgradePriceMultipliers: [],
      activeDiscounts: [],
      activePriceDebuffs: []
    };
  }

  function captureAutomationState() {
    const activeClickerCps = getActiveClickerCps();
    return {
      mode: runtimeConfig.autoEnabled ? "active" : "idle",
      clickerEnabled: runtimeConfig.clickerEnabled === true && activeClickerCps > 0,
      clicksPerSecond: activeClickerCps,
      autoGoldenCookieEnabled: Boolean(runtimeConfig.autoGoldenCookieEnabled),
      autoPurchaseEnabled: Boolean(runtimeConfig.autoPurchaseEnabled),
      autoSpellEnabled: Boolean(runtimeConfig.autoSpellEnabled),
      autoWrinklerEnabled: false,
      comboAutomationEnabled: Boolean(runtimeConfig.comboAutomationEnabled),
      comboPlanningEnabled: Boolean(runtimeConfig.comboPlanningEnabled),
      comboManualArmRequired: Boolean(runtimeConfig.comboManualArmRequired),
      comboAutoExecuteEnabled: Boolean(runtimeConfig.comboAutoExecuteEnabled),
      allowFtHoFCast: Boolean(runtimeConfig.allowFtHoFCast),
      allowFtHoFDualCast: Boolean(runtimeConfig.allowFtHoFDualCast),
      allowWizardTowerSellForDualCast: Boolean(runtimeConfig.allowWizardTowerSellForDualCast),
      allowGodzamokSell: Boolean(runtimeConfig.allowGodzamokSell),
      allowComboBuildingQuantityActions: Boolean(runtimeConfig.allowComboBuildingQuantityActions),
      allowHighFrequencyClickBurst: Boolean(runtimeConfig.allowHighFrequencyClickBurst),
      comboDecisionIntervalMs: runtimeConfig.comboDecisionIntervalMs,
      comboClickPollIntervalMs: runtimeConfig.comboClickPollIntervalMs,
      comboMaxClicksPerSecond: runtimeConfig.comboMaxClicksPerSecond,
      comboMaxBurstSeconds: runtimeConfig.comboMaxBurstSeconds,
      comboAbortOnUnexpectedBuffChange: Boolean(runtimeConfig.comboAbortOnUnexpectedBuffChange),
      comboAbortOnPredictionMismatch: Boolean(runtimeConfig.comboAbortOnPredictionMismatch),
      comboAllowPartialRecovery: Boolean(runtimeConfig.comboAllowPartialRecovery),
      comboMinimumScoreToArm: runtimeConfig.comboMinimumScoreToArm,
      comboMinimumScoreToExecute: runtimeConfig.comboMinimumScoreToExecute,
      godzamokDefaultSellAmount: runtimeConfig.godzamokDefaultSellAmount,
      godzamokMaxTotalBuildingsSold: runtimeConfig.godzamokMaxTotalBuildingsSold,
      godzamokMaxCpsContributionPerSoldBuilding: runtimeConfig.godzamokMaxCpsContributionPerSoldBuilding,
      godzamokMaxTotalCpsContributionSold: runtimeConfig.godzamokMaxTotalCpsContributionSold,
      godzamokProtectKeyBuildings: Boolean(runtimeConfig.godzamokProtectKeyBuildings),
      godzamokRebuildAfterBurst: Boolean(runtimeConfig.godzamokRebuildAfterBurst),
      wizardTowerMinKeep: runtimeConfig.wizardTowerMinKeep,
      wizardTowerRestoreAfterDualCast: Boolean(runtimeConfig.wizardTowerRestoreAfterDualCast),
      wizardTowerMaxSellForDualCast: runtimeConfig.wizardTowerMaxSellForDualCast,
      goldenCookieNormalPolicy: runtimeConfig.goldenCookieNormalPolicy,
      goldenCookieComboPolicy: runtimeConfig.goldenCookieComboPolicy,
      goldenCookieHoldDuringComboSetup: Boolean(runtimeConfig.goldenCookieHoldDuringComboSetup),
      goldenCookieAllowWrathDuringCombo: Boolean(runtimeConfig.goldenCookieAllowWrathDuringCombo),
      comboPhase: runtimeState.comboStateMachine.phase,
      comboArmed: runtimeState.comboStateMachine.armed,
      comboAbortReason: runtimeState.comboStateMachine.abortReason,
      lastDecisionTime: runtimeState.lastCaptureTime,
      lastPurchase: null,
      currentTarget: runtimeState.lastModelResult && runtimeState.lastModelResult.bestCandidate ? runtimeState.lastModelResult.bestCandidate.target : null,
      decisionCooldown: 0,
      safetyRules: {
        neverSpendBelowHardReserve: runtimeConfig.neverSpendBelowHardReserve,
        doNotSellKeyBuildings: !runtimeConfig.allowGodzamokSell,
        doNotCastBadSpells: true,
        doNotClickWrathDuringUnsafeState: true,
        doNotAscendAutomaticallyWithoutApproval: !runtimeConfig.allowAscension
      }
    };
  }

  function captureComboOrchestrationState() {
    const last = safeObject(runtimeState.lastComboOrchestrationState);
    return Object.assign(emptyComboOrchestrationState(), last, {
      unlocked: last.unlocked == null ? null : last.unlocked,
      mode: runtimeConfig.comboAutomationEnabled ? "combo" : runtimeConfig.autoEnabled ? "active" : "idle",
      phase: runtimeState.comboStateMachine.phase,
      armed: runtimeState.comboStateMachine.armed,
      active: isComboPhaseActive(runtimeState.comboStateMachine.phase),
      activePlan: clonePlain(runtimeState.comboStateMachine.activePlan),
      abortReason: runtimeState.comboStateMachine.abortReason,
      lastComboLedgerEntryId: runtimeState.comboLedger.length ? runtimeState.comboLedger[runtimeState.comboLedger.length - 1].id : last.lastComboLedgerEntryId || null,
      lastComboResult: runtimeState.lastExecutionResult && isComboAction(runtimeState.lastExecutionResult.action) ? clonePlain(runtimeState.lastExecutionResult) : last.lastComboResult || null
    });
  }

  function emptyComboOrchestrationState() {
    return {
      unlocked: null,
      mode: null,
      phase: null,
      armed: null,
      active: null,
      abortReason: null,
      activePlan: null,
      comboScore: null,
      comboTier: null,
      activeBuffSummary: [],
      activeBuffFlags: {
        frenzy: null,
        clickFrenzy: null,
        buildingSpecial: null,
        elderFrenzy: null,
        dragonHarvest: null,
        dragonflight: null,
        clot: null,
        cursedFinger: null,
        godzamok: null
      },
      cpsMultiplier: null,
      clickMultiplier: null,
      shortestPositiveBuffRemaining: null,
      burstWindowSeconds: null,
      fthofPlan: {
        canPredict: null,
        predictionConfidence: null,
        nextOutcome: null,
        nextBackfire: null,
        secondOutcome: null,
        secondBackfire: null,
        bestSeasonVariant: null,
        shouldCastNow: null,
        shouldDualCast: null,
        expectedValue: null,
        riskFlags: [],
        reason: null
      },
      towerDualCastPlan: {
        possible: null,
        currentWizardTowers: null,
        targetWizardTowersAfterSell: null,
        wizardTowersToSell: null,
        currentMagic: null,
        maxMagicBefore: null,
        maxMagicAfter: null,
        firstCastCost: null,
        secondCastCostAfterSell: null,
        restoreAfter: null,
        riskFlags: [],
        reason: null
      },
      godzamokPlan: {
        possible: null,
        isSlotted: null,
        slot: null,
        sellPlan: [],
        totalBuildingsToSell: null,
        totalCpsContributionSold: null,
        expectedClickGain: null,
        rebuildAfter: null,
        riskFlags: [],
        reason: null
      },
      highFrequencyClickPlan: {
        shouldClick: null,
        clicksPerSecond: null,
        durationSeconds: null,
        triggerReason: null,
        riskFlags: []
      },
      recoveryPlan: {
        rebuildBuildings: [],
        restoreWizardTowers: null,
        stopClicker: null,
        verifyStateAfter: null
      },
      lastComboLedgerEntryId: null,
      lastComboResult: null
    };
  }

  function isComboPhaseActive(phase) {
    return [
      "CASTING_FTHOF",
      "DUALCAST_TOWER_SELL",
      "CASTING_SECOND_FTHOF",
      "GODZAMOK_SELL",
      "CLICK_BURST",
      "RECOVERY"
    ].includes(phase);
  }

  function captureCandidateState() {
    return {
      purchaseCandidates: [],
      upgradeCandidates: [],
      buildingCandidates: [],
      chainCandidates: [],
      comboCandidates: [],
      waitCandidates: [],
      bestCandidate: null
    };
  }

  function captureEnvironmentState(Game, warnings, captureError) {
    const canAccessGameObject = Boolean(getGame());
    return {
      gameVersion: safeString(Game.version, null),
      platform: "web",
      modded: Boolean(Game.mods && Object.keys(Game.mods).length),
      activeMods: Object.keys(safeObject(Game.mods)),
      seed: safeString(Game.seed, null),
      saveSeed: safeString(Game.seed, null),
      currentTime: nowSeconds(),
      tickRate: safeNumber(Game.fps, null),
      debugMode: true,
      captureError,
      captureWarnings: warnings,
      runtimeCapabilities: {
        canAccessGameObject,
        canCaptureBuildings: Boolean(Game.ObjectsById),
        canCaptureUpgrades: Boolean(Game.UpgradesById),
        canCaptureBuffs: Boolean(Game.buffs),
        canCaptureShimmers: Boolean(Game.shimmers),
        canOpenBuildingPanel: canAccessGameObject,
        canOpenTempleMinigame: Boolean(Game.Objects && Game.Objects["Temple"]),
        canOpenWizardTowerMinigame: Boolean(Game.Objects && Game.Objects["Wizard tower"]),
        canOpenFarmMinigame: Boolean(Game.Objects && Game.Objects["Farm"]),
        canOpenBankMinigame: Boolean(Game.Objects && Game.Objects["Bank"]),
        canBuyBuildings: canAccessGameObject,
        canBuyUpgrades: canAccessGameObject,
        canClickShimmers: Boolean(Game.shimmers),
        canCastFtHoF: Boolean(Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].minigame),
        canHarvestGarden: Boolean(Game.Objects && Game.Objects["Farm"] && Game.Objects["Farm"].minigame),
        canTakeStockLoan: Boolean(Game.Objects && Game.Objects["Bank"] && Game.Objects["Bank"].minigame),
        canSwitchDragonAura: false
      }
    };
  }

  const WebNavigator = {
    openBuildingPanel(buildingId) {
      const target = { buildingId };
      const Game = getReadyGame();
      const building = Game && safeArray(Game.ObjectsById)[Number(buildingId)];
      let switchedViaApi = false;
      if (building && typeof building.switchMinigame === "function") {
        callValue(() => building.switchMinigame(1), null);
        switchedViaApi = true;
        if (isBuildingMinigameOpen(building)) {
          return navResult(true, "openBuildingPanel", target, "game_api", "Building minigame opened through game API", null);
        }
      }
      if (building && typeof building.l === "object" && building.l) {
        this.ensureElementVisible(building.l);
      }
      const element = building && building.l ? building.l : findDomElement([DOM_SELECTORS.buildingProduct(buildingId)]);
      const current = this.getCurrentOpenPanel().target;
      const ok = Boolean(building) && (current === String(buildingId) || current === safeString(building.name, current) || element !== null || switchedViaApi);
      return navResult(ok, "openBuildingPanel", target, switchedViaApi ? "game_api" : element ? "dom_scroll" : "not_available", ok ? "Building target focused without product click" : "Building panel target is not available", null);
    },
    openMinigame(buildingId) {
      const target = { buildingId };
      const Game = getReadyGame();
      const building = Game && safeArray(Game.ObjectsById)[Number(buildingId)];
      if (!building) return navResult(false, "openMinigame", target, "not_available", "Building is not available", "building_missing");
      if (typeof building.switchMinigame === "function") callValue(() => building.switchMinigame(1), null);
      if (!isBuildingMinigameOpen(building)) this.openBuildingPanel(buildingId);
      const ok = isBuildingMinigameOpen(building);
      return navResult(ok, "openMinigame", target, "game_api", ok ? "Minigame opened or building has minigame" : "Building minigame is locked or unavailable", ok ? null : "minigame_unavailable");
    },
    openTempleMinigame() {
      return this.openNamedMinigame("Temple", "openTempleMinigame");
    },
    openWizardTowerMinigame() {
      return this.openNamedMinigame("Wizard tower", "openWizardTowerMinigame");
    },
    openFarmMinigame() {
      return this.openNamedMinigame("Farm", "openFarmMinigame");
    },
    openBankMinigame() {
      return this.openNamedMinigame("Bank", "openBankMinigame");
    },
    openNamedMinigame(buildingName, action) {
      const Game = getReadyGame();
      const building = Game && Game.Objects && Game.Objects[buildingName];
      if (!building) return navResult(false, action, { buildingName }, "not_available", `${buildingName} is not available`, "building_missing");
      if (typeof building.switchMinigame === "function") callValue(() => building.switchMinigame(1), null);
      if (!isBuildingMinigameOpen(building)) this.openBuildingPanel(building.id);
      const ok = isBuildingMinigameOpen(building);
      return navResult(ok, action, { buildingName, buildingId: building.id }, "game_api", ok ? `${buildingName} minigame opened` : `${buildingName} minigame is locked`, ok ? null : "minigame_locked");
    },
    openSpecialMenu() {
      const Game = getReadyGame();
      if (Game && typeof Game.ShowSpecialMenu === "function") {
        callValue(() => Game.ShowSpecialMenu(), null);
        return navResult(true, "openSpecialMenu", null, "game_api", "Special menu requested through Game API", null);
      }
      const element = findDomElement([DOM_SELECTORS.specialPopup, DOM_SELECTORS.seasonSpecialButton]);
      if (!element) return navResult(false, "openSpecialMenu", null, "not_available", "Special menu element is not available", "special_menu_missing");
      return this.clickElement(element, "special menu");
    },
    openDragonMenu() {
      const special = this.openSpecialMenu();
      const element = findDomElement([DOM_SELECTORS.dragonMenu]);
      if (element) {
        const clicked = this.clickElement(element, "dragon menu");
        return navResult(clicked.ok, "openDragonMenu", null, clicked.method, clicked.ok ? "Dragon menu opened" : clicked.message, clicked.error);
      }
      return navResult(false, "openDragonMenu", null, special.method, "Dragon menu is not available", "dragon_menu_missing");
    },
    closePopup() {
      const Game = getReadyGame();
      if (Game && typeof Game.ClosePrompt === "function") {
        callValue(() => Game.ClosePrompt(), null);
        return navResult(true, "closePopup", null, "game_api", "Popup close requested through Game API", null);
      }
      const element = findDomElement([DOM_SELECTORS.closePopup]);
      if (!element) return navResult(false, "closePopup", null, "not_available", "Popup close control is not available", "close_missing");
      return this.clickElement(element, "close popup");
    },
    ensureElementVisible(element) {
      if (!element) return navResult(false, "ensureElementVisible", null, "not_available", "Element missing", "element_missing");
      if (typeof element.scrollIntoView === "function") element.scrollIntoView({ block: "center", inline: "center" });
      return navResult(true, "ensureElementVisible", null, "dom_click", "Element made visible", null);
    },
    findClickableBySelectors(selectors) {
      const element = findDomElement(selectors);
      return navResult(Boolean(element), "findClickableBySelectors", element, element ? "dom_click" : "not_available", element ? "Clickable element found" : "Clickable element not found", element ? null : "element_missing");
    },
    clickElement(element, label) {
      if (!element) return navResult(false, "clickElement", label || null, "not_available", `${label || "element"} is not available`, "element_missing");
      try {
        if (typeof element.click === "function") {
          element.click();
        } else if (typeof root.MouseEvent === "function" && typeof element.dispatchEvent === "function") {
          element.dispatchEvent(new root.MouseEvent("click", { bubbles: true, cancelable: true, view: root }));
        } else {
          return navResult(false, "clickElement", label || null, "not_available", `${label || "element"} cannot be clicked`, "click_not_available");
        }
        return navResult(true, "clickElement", label || null, "dom_click", `${label || "element"} clicked`, null);
      } catch (error) {
        return navResult(false, "clickElement", label || null, "dom_click", `${label || "element"} click failed`, error && error.message ? error.message : String(error));
      }
    },
    getCurrentOpenPanel() {
      const Game = getGame();
      if (Game && Game.ObjectsById) {
        const active = safeArray(Game.ObjectsById).find((building) => building && (building.onMinigame || building.minigameLoaded || building.selected));
        if (active) return navResult(true, "getCurrentOpenPanel", safeString(active.id, safeString(active.name, null)), "game_api", "Current open panel detected", null);
      }
      const documentRef = root.document;
      const activeElement = documentRef && typeof documentRef.querySelector === "function"
        ? documentRef.querySelector(".product.selected, .product.on, .minigame")
        : null;
      return navResult(Boolean(activeElement), "getCurrentOpenPanel", activeElement ? safeString(activeElement.id, "dom_panel") : null, activeElement ? "dom_click" : "not_available", activeElement ? "Current DOM panel detected" : "No open panel detected", activeElement ? null : "panel_missing");
    }
  };

  function isBuildingMinigameOpen(building) {
    return Boolean(building && (building.minigame || building.onMinigame || building.minigameLoaded));
  }

  function findDomElement(selectors) {
    const documentRef = root.document;
    if (!documentRef || typeof documentRef.querySelector !== "function") return null;
    for (const selector of safeArray(selectors)) {
      const element = documentRef.querySelector(selector);
      if (element) return element;
    }
    return null;
  }

  function navResult(ok, action, target, method, message, error) {
    return { ok: Boolean(ok), action, target, method, message, error: error || null };
  }

  function buildDecisionAudit(gameState, modelResult) {
    const candidateState = safeObject(modelResult && modelResult.candidateState);
    const diagnostics = safeObject(modelResult && modelResult.diagnostics);
    const allCandidates = extractAllCandidatesForAudit(modelResult);
    const topCandidates = extractTopCandidatesForAudit(modelResult, 10);
    const blockedCount = allCandidates.filter((candidate) => candidate && (candidate.blockedReason || candidate.executable === false)).length;
    const comboCandidates = safeArray(candidateState.comboCandidates);
    const audit = {
      generatedAt: nowSeconds(),
      source: "math_model",
      bestCandidateId: safeString(modelResult && modelResult.bestCandidate && modelResult.bestCandidate.id, null),
      bestCandidateAction: safeString(modelResult && modelResult.bestCandidate && modelResult.bestCandidate.action, null),
      candidateCounts: {
        all: allCandidates.length,
        building: safeArray(candidateState.buildingCandidates).length,
        upgrade: safeArray(candidateState.upgradeCandidates).length,
        chain: safeArray(candidateState.chainCandidates).length,
        combo: comboCandidates.length,
        wait: safeArray(candidateState.waitCandidates).length,
        blocked: blockedCount,
        comboCandidateCount: comboCandidates.length,
        fthofCandidateCount: comboCandidates.filter((candidate) => candidate.action === "cast_spell").length,
        godzamokCandidateCount: comboCandidates.filter((candidate) => candidate.action === "sell_buildings_for_godzamok").length,
        highFrequencyClickCandidateCount: comboCandidates.filter((candidate) => candidate.action === "high_frequency_click_burst").length,
        recoveryCandidateCount: comboCandidates.filter((candidate) => candidate.action === "combo_recovery").length
      },
      topCandidates,
      topByType: extractTopCandidatesByTypeForAudit(modelResult, 5),
      diagnostics: {
        whyThisCandidate: safeString(diagnostics.whyThisCandidate, ""),
        whyNotBuyNow: safeString(diagnostics.whyNotBuyNow, ""),
        whyWait: safeString(diagnostics.whyWait, ""),
        whyReserve: safeString(diagnostics.whyReserve, ""),
        modelWarnings: safeArray(diagnostics.modelWarnings),
        riskSummary: safeObject(diagnostics.riskSummary),
        confidenceSummary: safeObject(diagnostics.confidenceSummary)
      },
      captureWarnings: safeArray(gameState && gameState.environmentState && gameState.environmentState.captureWarnings),
      reserveSummary: {
        hardReserve: safeNumber(gameState && gameState.bankReserveState && gameState.bankReserveState.hardReserve, null),
        softReserve: safeNumber(gameState && gameState.bankReserveState && gameState.bankReserveState.softReserve, null),
        reserveSatisfied: gameState && gameState.bankReserveState ? gameState.bankReserveState.reserveSatisfied : null
      },
      economySummary: summarizeState(gameState)
    };
    return audit;
  }

  function extractAllCandidatesForAudit(modelResult) {
    const candidateState = safeObject(modelResult && modelResult.candidateState);
    const diagnostics = safeObject(modelResult && modelResult.diagnostics);
    const fromScoreAudit = safeArray(diagnostics.scoreAudit).map((entry) => entry && entry.candidate ? entry.candidate : entry);
    const fromTopByType = Object.values(safeObject(diagnostics.topCandidatesByType)).flatMap((value) => safeArray(value));
    const candidates = []
      .concat(safeArray(candidateState.allCandidates))
      .concat(safeArray(candidateState.buildingCandidates))
      .concat(safeArray(candidateState.upgradeCandidates))
      .concat(safeArray(candidateState.chainCandidates))
      .concat(safeArray(candidateState.comboCandidates))
      .concat(safeArray(candidateState.waitCandidates))
      .concat(fromScoreAudit)
      .concat(fromTopByType);
    if (modelResult && modelResult.bestCandidate) candidates.push(modelResult.bestCandidate);
    return uniqueById(candidates.filter(Boolean));
  }

  function summarizeCandidateForAudit(candidate, rank, sourceType) {
    const target = candidate && candidate.target ? candidate.target : null;
    const riskFlags = safeArray(candidate && candidate.riskFlags);
    const breaksHardReserve = riskFlags.includes("breaks_hard_reserve") || riskFlags.includes("breaksHardReserve") || Boolean(candidate && candidate.breaksHardReserve);
    const breaksSoftReserve = riskFlags.includes("breaks_soft_reserve") || riskFlags.includes("breaksSoftReserve") || Boolean(candidate && candidate.breaksSoftReserve);
    const isBuildingBuy = candidate && candidate.action === "buy_building";
    const isBulkBuildingBuy = isBulkBuildingBuyCandidate(candidate);
    const realExecutionBlockedReason = isBuildingBuy && isBulkBuildingBuy ? "bulk_buy_not_enabled" : null;
    return {
      rank,
      sourceType,
      id: safeString(candidate && candidate.id, null),
      action: safeString(candidate && candidate.action, null),
      type: safeString(candidate && candidate.type, null),
      candidateKind: safeString(getBuildingCandidateKind(candidate), null),
      buyAmount: isBuildingBuy ? getBuildingBuyAmount(candidate) : null,
      isBulkBuildingBuy,
      realExecutionBlockedReason,
      target: clonePlain(target),
      targetLabel: buildTargetLabel(candidate),
      cost: extractCandidateCost(candidate),
      timeToAfford: safeNumber(candidate && candidate.timeToAfford, null),
      paybackTime: safeNumber(candidate && candidate.paybackTime, null),
      score: safeNumber(candidate && candidate.score, null),
      normalizedScore: safeNumber(candidate && candidate.normalizedScore, null),
      executionPriority: safeNumber(candidate && candidate.executionPriority, null),
      comboTier: safeString(candidate && candidate.comboTier, null),
      comboScore: safeNumber(candidate && candidate.comboScore, null),
      predictionConfidence: safeString(candidate && (candidate.predictionConfidence || candidate.target && candidate.target.predictionConfidence), null),
      predictedOutcome: safeString(candidate && (candidate.predictedOutcome || candidate.target && candidate.target.predictedOutcome), null),
      comboBlockedReason: safeString(candidate && candidate.comboBlockedReason, null),
      confidence: safeString(candidate && candidate.confidence, null),
      executable: candidate && candidate.executable === undefined ? null : Boolean(candidate && candidate.executable),
      blockedReason: safeString(candidate && candidate.blockedReason, null),
      breaksHardReserve,
      breaksSoftReserve,
      reservePenalty: safeNumber(candidate && candidate.reservePenalty, null),
      bankAfterPurchase: safeNumber(candidate && candidate.bankAfterPurchase, null),
      directCpsGain: safeNumber(candidate && candidate.directCpsGain, null),
      effectiveCpsGain: safeNumber(candidate && candidate.effectiveCpsGain, null),
      shimmerEVGain: safeNumber(candidate && candidate.shimmerEVGain, null),
      comboEVGain: safeNumber(candidate && candidate.comboEVGain, null),
      achievementGain: safeNumber(candidate && candidate.achievementGain, null),
      milkGain: safeNumber(candidate && candidate.milkGain, null),
      kittenGain: safeNumber(candidate && candidate.kittenGain, null),
      reason: safeString(candidate && candidate.reason, ""),
      riskFlags,
      topPositiveScoreComponents: extractTopScoreComponents(candidate && candidate.scoreBreakdown, "positive", 5),
      topNegativeScoreComponents: extractTopScoreComponents(candidate && candidate.scoreBreakdown, "negative", 5)
    };
  }

  function extractTopCandidatesForAudit(modelResult, limit) {
    return sortCandidatesForAudit(extractAllCandidatesForAudit(modelResult))
      .slice(0, limit)
      .map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "allCandidates"));
  }

  function extractTopCandidatesByTypeForAudit(modelResult, perTypeLimit) {
    const candidateState = safeObject(modelResult && modelResult.candidateState);
    return {
      buildingCandidates: sortCandidatesForAudit(safeArray(candidateState.buildingCandidates)).slice(0, perTypeLimit).map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "buildingCandidates")),
      upgradeCandidates: sortCandidatesForAudit(safeArray(candidateState.upgradeCandidates)).slice(0, perTypeLimit).map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "upgradeCandidates")),
      chainCandidates: sortCandidatesForAudit(safeArray(candidateState.chainCandidates)).slice(0, perTypeLimit).map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "chainCandidates")),
      comboCandidates: sortCandidatesForAudit(safeArray(candidateState.comboCandidates)).slice(0, perTypeLimit).map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "comboCandidates")),
      waitCandidates: sortCandidatesForAudit(safeArray(candidateState.waitCandidates)).slice(0, perTypeLimit).map((candidate, index) => summarizeCandidateForAudit(candidate, index + 1, "waitCandidates"))
    };
  }

  function extractTopScoreComponents(scoreBreakdown, side, limit) {
    const branch = safeObject(scoreBreakdown && scoreBreakdown[side]);
    return Object.entries(branch)
      .filter(([, value]) => Number.isFinite(Number(value)))
      .map(([name, value]) => ({ name, value: Number(value) }))
      .sort((left, right) => Math.abs(right.value) - Math.abs(left.value))
      .slice(0, limit);
  }

  function buildTargetLabel(candidate) {
    const action = candidate && candidate.action;
    const target = candidate && candidate.target ? candidate.target : {};
    if (action === "buy_building") return `Building #${safeString(target.buildingId, "?")} x${formatBuyAmountLabel(getBuildingBuyAmount(candidate))}`;
    if (action === "buy_upgrade") return `Upgrade ${safeString(target.name || target.id, "unknown")}`;
    if (action === "click_shimmer") return `Shimmer ${safeString(target.type || target.id, "unknown")}`;
    if (action === "wait" || action === "reserve") return `Wait ${safeString(candidate.timeToComplete || target.name || target.id || "", "")}`.trim();
    return safeString(action, "unknown");
  }

  function formatBuyAmountLabel(buyAmount) {
    return buyAmount === Infinity ? "buyMax" : safeString(buyAmount, "1");
  }

  function appendActionLedgerEntry(entry) {
    try {
      const output = Object.assign({}, entry || {});
      output.id = runtimeState.nextLedgerId;
      runtimeState.nextLedgerId += 1;
      output.timestamp = new Date().toISOString();
      if (!VALID_LEDGER_SOURCES.has(output.source)) output.source = "direct_executor";
      runtimeState.actionLedger.push(output);
      while (runtimeState.actionLedger.length > 100) runtimeState.actionLedger.shift();
      if (isComboAction(output.action)) appendComboLedgerEntry(output);
      renderPanel();
      return output;
    } catch (_error) {
      return null;
    }
  }

  function buildActionLedgerEntry(source, candidate, gameState, modelResult, executionResult, decisionAudit) {
    const auditCandidate = summarizeCandidateForAudit(candidate || {}, 1, "ledger");
    const afterSummary = executionResult && executionResult.afterSnapshotSummary ? executionResult.afterSnapshotSummary : null;
    const action = safeString(executionResult && executionResult.action || candidate && candidate.action, "observe");
    const entry = {
      source: VALID_LEDGER_SOURCES.has(source) ? source : "direct_executor",
      dryRun: Boolean(executionResult && executionResult.dryRun),
      action,
      candidateId: safeString(executionResult && executionResult.candidateId || candidate && candidate.id, null),
      candidateSummary: auditCandidate,
      expected: {
        cost: auditCandidate.cost,
        directCpsGain: auditCandidate.directCpsGain,
        effectiveCpsGain: auditCandidate.effectiveCpsGain,
        paybackTime: auditCandidate.paybackTime,
        bankAfterPurchase: auditCandidate.bankAfterPurchase,
        reservePenalty: auditCandidate.reservePenalty,
        breaksHardReserve: auditCandidate.breaksHardReserve,
        breaksSoftReserve: auditCandidate.breaksSoftReserve
      },
      before: executionResult && executionResult.beforeSnapshotSummary ? executionResult.beforeSnapshotSummary : summarizeState(gameState),
      after: afterSummary,
      execution: {
        ok: Boolean(executionResult && executionResult.ok),
        method: safeString(executionResult && executionResult.method, null),
        message: safeString(executionResult && executionResult.message, ""),
        blockedReason: safeString(executionResult && executionResult.blockedReason, null),
        error: safeString(executionResult && executionResult.error, null)
      },
      diagnostics: {
        whyThisCandidate: safeString(decisionAudit && decisionAudit.diagnostics && decisionAudit.diagnostics.whyThisCandidate || modelResult && modelResult.diagnostics && modelResult.diagnostics.whyThisCandidate, ""),
        whyNotBuyNow: safeString(decisionAudit && decisionAudit.diagnostics && decisionAudit.diagnostics.whyNotBuyNow || modelResult && modelResult.diagnostics && modelResult.diagnostics.whyNotBuyNow, ""),
        modelWarnings: safeArray(modelResult && modelResult.diagnostics && modelResult.diagnostics.modelWarnings),
        captureWarnings: safeArray(gameState && gameState.environmentState && gameState.environmentState.captureWarnings)
      }
    };
    if (executionResult && executionResult.wizardTowerCountTrace) entry.execution.wizardTowerCountTrace = clonePlain(executionResult.wizardTowerCountTrace);
    if (isComboAction(action)) entry.comboSummary = buildComboLedgerSummary(candidate, modelResult, executionResult);
    return entry;
  }

  function buildComboLedgerSummary(candidate, modelResult, executionResult) {
    const combo = safeObject(modelResult && modelResult.comboOrchestrationState || modelResult && modelResult.comboOrchestrationModel || runtimeState.lastComboOrchestrationState);
    return {
      phaseBefore: safeString(executionResult && executionResult.phaseBefore || runtimeState.comboStateMachine.phase, null),
      phaseAfter: safeString(executionResult && executionResult.phaseAfter || runtimeState.comboStateMachine.phase, null),
      comboScore: safeNumber(combo.comboScore, null),
      comboTier: safeString(combo.comboTier, null),
      activeBuffs: safeArray(combo.activeBuffSummary).map((buff) => buff.name || buff),
      fthofPrediction: safeObject(combo.fthofPlan),
      towerPlan: safeObject(combo.towerDualCastPlan),
      godzamokPlan: safeObject(combo.godzamokPlan),
      clickBurstPlan: safeObject(combo.highFrequencyClickPlan),
      recoveryPlan: safeObject(combo.recoveryPlan),
      abortReason: safeString(combo.abortReason || runtimeState.comboStateMachine.abortReason, null),
      candidateBlockedReason: safeString(candidate && candidate.blockedReason, null)
    };
  }

  function appendComboLedgerEntry(actionLedgerEntry) {
    const comboEntry = Object.assign({}, actionLedgerEntry, {
      id: runtimeState.nextComboLedgerId,
      actionLedgerId: actionLedgerEntry.id,
      comboSummary: actionLedgerEntry.comboSummary || buildComboLedgerSummary(null, runtimeState.lastModelResult, actionLedgerEntry.execution)
    });
    runtimeState.nextComboLedgerId += 1;
    runtimeState.comboLedger.push(comboEntry);
    while (runtimeState.comboLedger.length > 100) runtimeState.comboLedger.shift();
    return comboEntry;
  }

  function getActionLedger() {
    return clonePlain(runtimeState.actionLedger) || [];
  }

  function clearActionLedger() {
    runtimeState.actionLedger = [];
    renderPanel();
    return [];
  }

  function exportActionLedgerJSON() {
    return JSON.stringify(getActionLedger(), null, 2);
  }

  function getComboLedger() {
    return clonePlain(runtimeState.comboLedger) || [];
  }

  function clearComboLedger() {
    runtimeState.comboLedger = [];
    runtimeState.nextComboLedgerId = 1;
    renderPanel();
    return [];
  }

  function exportComboLedgerJSON() {
    return JSON.stringify(getComboLedger(), null, 2);
  }

  const ActionExecutor = {
    async execute(candidate, gameState, modelResult, config) {
      const runtimeConfig = Object.assign({}, runtimeConfigDefaults(), config || {});
      const source = runtimeConfig.__runtimeSource || "direct_executor";
      const action = candidate && candidate.action ? candidate.action : "observe";
      const candidateId = safeString(candidate && candidate.id, null);
      const beforeSnapshotSummary = summarizeState(gameState || runtimeState.lastGameState || captureGameStateV2());
      const base = {
        ok: false,
        dryRun: Boolean(runtimeConfig.dryRun),
        action,
        candidateId,
        target: candidate && candidate.target ? candidate.target : null,
        method: "blocked",
        beforeSnapshotSummary,
        afterSnapshotSummary: null,
        message: "",
        blockedReason: null,
        error: null
      };

      try {
        let result;
        if (isWaitAction(action)) result = executeWaitAction(base, candidate);
        else if (action === "buy_building") result = executeBuyBuilding(base, candidate, gameState, runtimeConfig);
        else if (action === "buy_upgrade") result = executeBuyUpgrade(base, candidate, gameState, runtimeConfig);
        else if (action === "click_shimmer") result = executeClickShimmer(base, candidate, gameState, runtimeConfig);
        else if (action === "cast_spell") result = executeCastSpell(base, candidate, runtimeConfig);
        else if (action === "sell_wizard_towers_for_dualcast") result = executeWizardTowerDualCastSell(base, candidate, runtimeConfig);
        else if (action === "sell_buildings_for_godzamok") result = executeGodzamok(base, candidate, runtimeConfig);
        else if (action === "high_frequency_click_burst") result = startHighFrequencyClickBurst(candidate && candidate.target ? candidate.target : candidate, runtimeConfig, base);
        else if (action === "combo_recovery") result = executeComboRecoveryPlan(candidate && candidate.target ? candidate.target : runtimeState.comboRecoveryPlan, runtimeConfig, base);
        else if (action === "harvest_garden_target") result = executeGardenHarvest(base, candidate, runtimeConfig);
        else if (action === "take_stock_market_loan") result = executeStockLoan(base, candidate, runtimeConfig);
        else if (action === "switch_dragon_aura") result = executeDragonAura(base, candidate, runtimeConfig);
        else result = Object.assign(base, { method: "not_supported", message: `Action ${action} is not supported`, blockedReason: "not_supported" });

        result = await result;
        runtimeState.lastExecutionResult = result;
        if (!runtimeConfig.__skipLedger) {
          appendActionLedgerEntry(buildActionLedgerEntry(source, candidate, gameState, modelResult, result, runtimeState.lastDecisionAudit));
        }
        if (result.error) RuntimeLogger.error("executor", result);
        else if (result.blockedReason) RuntimeLogger.warn("executor", result);
        else RuntimeLogger.info("executor", result);
        return result;
      } catch (error) {
        const result = Object.assign(base, {
          method: "blocked",
          message: "Executor failed",
          blockedReason: "executor_exception",
          error: error && error.message ? error.message : String(error)
        });
        runtimeState.lastExecutionResult = result;
        if (!runtimeConfig.__skipLedger) {
          appendActionLedgerEntry(buildActionLedgerEntry(source, candidate, gameState, modelResult, result, runtimeState.lastDecisionAudit));
        }
        RuntimeLogger.error("executor", result);
        return result;
      }
    }
  };

  function runtimeConfigDefaults() {
    return Object.assign({}, runtimeConfig);
  }

  function executeWaitAction(base, candidate) {
    return Object.assign(base, {
      ok: true,
      method: "blocked",
      message: (candidate && candidate.reason) || `No webpage action for ${base.action}`,
      blockedReason: null
    });
  }

  function executeBuyBuilding(base, candidate, gameState, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned building purchase only");
    if (isBulkBuildingBuyCandidate(candidate)) return bulkBuildingBuyBlockedResult(base);
    if (config.autoPurchaseEnabled !== true) return blocked(base, "autoPurchaseEnabled=false", "Auto purchase is disabled");
    const Game = getReadyGame();
    if (!Game) return blocked(base, "game_not_ready", "Game is not ready");
    const target = candidate && candidate.target ? candidate.target : {};
    const buildingId = Number(target.buildingId);
    const buyAmount = getBuildingBuyAmount(candidate);
    if (!Number.isFinite(buildingId)) return blocked(base, "invalid_building_id", "Building id is invalid");
    if (!isExecutableSingleBuildingBuy(candidate) || buyAmount !== 1) return bulkBuildingBuyBlockedResult(base);
    const building = safeArray(Game.ObjectsById)[buildingId];
    if (!building) return blocked(base, "building_missing", "Building does not exist");
    const cost = extractCandidateCost(candidate);
    if (cost > safeNumber(Game.cookies, 0)) return blocked(base, "insufficient_cookies", "Candidate cost exceeds cookie bank");
    if (violatesHardReserve(candidate, gameState, cost, config)) return blocked(base, "breaks_hard_reserve", "Candidate would break hard reserve");
    const beforeAmount = safeNumber(building.amount, 0);
    const beforeCookies = safeNumber(Game.cookies, 0);
    const previousBuyMode = Game.buyMode;
    const result = callValue(() => {
      Game.buyMode = 1;
      if (typeof building.buy === "function") return building.buy(1);
      return false;
    }, false);
    Game.buyMode = previousBuyMode;
    const amountAfterApi = safeNumber(building.amount, beforeAmount);
    const cookiesAfterApi = safeNumber(Game.cookies, beforeCookies);
    const apiVerified = amountAfterApi > beforeAmount || cookiesAfterApi < beforeCookies;
    if (result === false && !apiVerified) {
      const element = findDomElement([DOM_SELECTORS.buildingProduct(buildingId)]);
      const clickResult = WebNavigator.clickElement(element, "building product");
      if (!clickResult.ok) return blocked(base, "building_purchase_failed", clickResult.message, clickResult.error);
      base.method = "dom_click";
    } else {
      base.method = "game_api";
    }
    const after = captureGameStateV2();
    const afterAmount = safeNumber(safeArray(Game.ObjectsById)[buildingId] && safeArray(Game.ObjectsById)[buildingId].amount, beforeAmount);
    const afterCookies = safeNumber(Game.cookies, beforeCookies);
    return Object.assign(base, {
      ok: afterAmount > beforeAmount || afterCookies < beforeCookies,
      afterSnapshotSummary: summarizeState(after),
      message: afterAmount > beforeAmount || afterCookies < beforeCookies ? "Building purchase verified" : "Building purchase did not verify",
      blockedReason: afterAmount > beforeAmount || afterCookies < beforeCookies ? null : "verification_failed"
    });
  }

  function bulkBuildingBuyBlockedResult(base) {
    return Object.assign(base, {
      ok: false,
      dryRun: false,
      action: "buy_building",
      method: "blocked",
      afterSnapshotSummary: null,
      message: "Bulk building buy execution is disabled",
      blockedReason: "bulk_buy_not_enabled",
      error: null
    });
  }

  function executeBuyUpgrade(base, candidate, _gameState, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned upgrade purchase only");
    if (config.autoPurchaseEnabled !== true) return blocked(base, "autoPurchaseEnabled=false", "Auto purchase is disabled");
    if (isUnknownUpgradeCandidate(candidate)) return blocked(base, "unknown_upgrade_blocked", "Unknown upgrade is blocked");
    if (isUnsafeToggleCandidate(candidate)) return blocked(base, "unsafe_toggle_blocked", "Unsafe toggle upgrade is blocked");
    const Game = getReadyGame();
    if (!Game) return blocked(base, "game_not_ready", "Game is not ready");
    const upgradeId = Number(candidate && candidate.target && candidate.target.id);
    const upgradeName = safeString(candidate && candidate.target && candidate.target.name, null);
    const upgrade = findUpgradeByIdOrName(Game, upgradeId, upgradeName);
    if (!upgrade) return blocked(base, "upgrade_missing", "Upgrade does not exist");
    if (!safeArray(Game.UpgradesInStore).includes(upgrade)) return blocked(base, "upgrade_not_visible", "Upgrade is not visible in store");
    if (typeof upgrade.canBuy === "function" && !upgrade.canBuy()) return blocked(base, "upgrade_cannot_buy", "Upgrade cannot be bought now");
    const beforeOwned = Boolean(upgrade.bought);
    const result = callValue(() => typeof upgrade.buy === "function" ? upgrade.buy(1) : false, false);
    const ownedAfterApi = Boolean(upgrade.bought) || !safeArray(Game.UpgradesInStore).includes(upgrade);
    if (result === false && !ownedAfterApi) {
      const element = findDomElement([DOM_SELECTORS.upgradeCrate(upgrade.id != null ? upgrade.id : upgradeId)]);
      const clickResult = WebNavigator.clickElement(element, "upgrade crate");
      if (!clickResult.ok) return blocked(base, "upgrade_purchase_failed", clickResult.message, clickResult.error);
      base.method = "dom_click";
    } else {
      base.method = "game_api";
    }
    const after = captureGameStateV2();
    const ownedNow = Boolean(upgrade.bought) || !safeArray(Game.UpgradesInStore).includes(upgrade);
    return Object.assign(base, {
      ok: !beforeOwned && ownedNow,
      afterSnapshotSummary: summarizeState(after),
      message: ownedNow ? "Upgrade purchase verified" : "Upgrade purchase did not verify",
      blockedReason: ownedNow ? null : "verification_failed"
    });
  }

  function findUpgradeByIdOrName(Game, upgradeId, upgradeName) {
    const byId = safeArray(Game && Game.UpgradesById).find((upgrade) => {
      return upgrade && (Number(upgrade.id) === Number(upgradeId) || Number(upgrade.order) === Number(upgradeId));
    });
    if (byId) return byId;
    const inStore = safeArray(Game && Game.UpgradesInStore).find((upgrade) => {
      return upgrade && (Number(upgrade.id) === Number(upgradeId) || Number(upgrade.order) === Number(upgradeId));
    });
    if (inStore) return inStore;
    const name = safeString(upgradeName, "");
    if (name && Game && Game.Upgrades && Game.Upgrades[name]) return Game.Upgrades[name];
    return null;
  }

  function executeClickShimmer(base, candidate, gameState, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned shimmer click only");
    if (config.autoGoldenCookieEnabled !== true) return blocked(base, "autoGoldenCookieEnabled=false", "Auto golden cookie is disabled");
    const Game = getReadyGame();
    if (!Game) return blocked(base, "game_not_ready", "Game is not ready");
    const target = candidate && candidate.target ? candidate.target : {};
    const shimmers = safeArray(Game.shimmers);
    const shimmer = shimmers.find((item, index) => String(index) === String(target.id) || String(item.id) === String(target.id) || mapShimmerType(item.type) === target.type) || shimmers[0];
    if (!shimmer) return blocked(base, "shimmer_missing", "Shimmer target is missing");
    const shimmerType = shimmer.wrath === 1 || shimmer.wrath === true ? "wrath_cookie" : mapShimmerType(shimmer.type || target.type);
    if (shimmerType === "wrath_cookie" && config.allowWrathCookieClick !== true) return blocked(base, "wrath_cookie_blocked", "Wrath cookie click blocked by safety");
    const beforeCount = safeArray(gameState && gameState.shimmerState && gameState.shimmerState.shimmersOnScreen).length || shimmers.length;
    const beforeCookies = safeNumber(Game.cookies, 0);
    const beforeBuffCount = Object.keys(safeObject(Game.buffs)).length;
    let method = "game_api";
    let popResult = callValue(() => typeof shimmer.pop === "function" ? shimmer.pop() : typeof shimmer.click === "function" ? shimmer.click() : false, false);
    if (popResult === false) {
      const element = shimmer.l || findDomElement([DOM_SELECTORS.shimmer]);
      const clickResult = WebNavigator.clickElement(element, "shimmer");
      if (!clickResult.ok) return blocked(base, "shimmer_click_failed", clickResult.message, clickResult.error);
      method = "dom_click";
    }
    const after = captureGameStateV2();
    const afterCount = safeArray(after.shimmerState.shimmersOnScreen).length;
    const afterCookies = safeNumber(Game.cookies, 0);
    const afterBuffCount = Object.keys(safeObject(Game.buffs)).length;
    const verified = afterCount < beforeCount || afterCookies !== beforeCookies || afterBuffCount !== beforeBuffCount;
    return Object.assign(base, {
      ok: verified,
      method,
      afterSnapshotSummary: summarizeState(after),
      message: verified ? "Shimmer click verified" : "Shimmer click did not verify",
      blockedReason: verified ? null : "verification_failed"
    });
  }

  function executeSellBuildingQuantity(buildingId, amount, reason, config) {
    const Game = getReadyGame();
    const buildingIdNumber = Number(buildingId);
    const sellAmount = Number(amount);
    if (config.allowComboBuildingQuantityActions !== true) return quantityResult(false, "blocked", "allowComboBuildingQuantityActions=false", reason);
    if (config.dryRun !== false) return quantityResult(false, "blocked", "dryRun=true", reason);
    if (!Number.isFinite(buildingIdNumber) || buildingIdNumber < 0) return quantityResult(false, "blocked", "invalid_building_id", reason);
    if (!Number.isFinite(sellAmount) || sellAmount <= 0 || Math.floor(sellAmount) !== sellAmount) return quantityResult(false, "blocked", "invalid_building_amount", reason);
    if (!Game) return quantityResult(false, "blocked", "game_not_ready", reason);
    const building = safeArray(Game.ObjectsById)[buildingIdNumber];
    if (!building) return quantityResult(false, "blocked", "building_missing", reason);
    const beforeAmount = safeNumber(building.amount, 0);
    if (beforeAmount - sellAmount < 0) return quantityResult(false, "blocked", "insufficient_building_count", reason, { beforeAmount });
    const previousBuyMode = Game.buyMode;
    let apiResult = false;
    try {
      if (typeof building.sell === "function") apiResult = building.sell(sellAmount);
    } finally {
      Game.buyMode = previousBuyMode;
    }
    if (apiResult === false && safeNumber(building.amount, beforeAmount) === beforeAmount) return quantityResult(false, "blocked", "building_sell_failed", reason, { beforeAmount });
    const verified = verifyBuildingAmountChange(buildingIdNumber, beforeAmount, -sellAmount);
    if (!verified.ok) return quantityResult(false, "game_api", "verification_failed", reason, Object.assign({ beforeAmount }, verified));
    return quantityResult(true, "game_api", null, reason, { beforeAmount, afterAmount: verified.afterAmount, amount: sellAmount });
  }

  function executeBuyBuildingQuantity(buildingId, amount, reason, config) {
    const Game = getReadyGame();
    const buildingIdNumber = Number(buildingId);
    const buyAmount = Number(amount);
    if (config.allowComboBuildingQuantityActions !== true) return quantityResult(false, "blocked", "allowComboBuildingQuantityActions=false", reason);
    if (config.dryRun !== false) return quantityResult(false, "blocked", "dryRun=true", reason);
    if (!Number.isFinite(buildingIdNumber) || buildingIdNumber < 0) return quantityResult(false, "blocked", "invalid_building_id", reason);
    if (!Number.isFinite(buyAmount) || buyAmount <= 0 || Math.floor(buyAmount) !== buyAmount) return quantityResult(false, "blocked", "invalid_building_amount", reason);
    if (!Game) return quantityResult(false, "blocked", "game_not_ready", reason);
    const building = safeArray(Game.ObjectsById)[buildingIdNumber];
    if (!building) return quantityResult(false, "blocked", "building_missing", reason);
    const requiredCookies = callNumber(() => typeof building.getSumPrice === "function" ? building.getSumPrice(buyAmount) : estimateRepeatedBuyCost(building, buyAmount), estimateRepeatedBuyCost(building, buyAmount));
    if (safeNumber(Game.cookies, 0) < requiredCookies) return quantityResult(false, "blocked", "insufficient_cookies_for_rebuild", reason, { requiredCookies, cookies: safeNumber(Game.cookies, 0) });
    const beforeAmount = safeNumber(building.amount, 0);
    const previousBuyMode = Game.buyMode;
    try {
      Game.buyMode = 1;
      for (let index = 0; index < buyAmount; index += 1) {
        const bought = typeof building.buy === "function" ? building.buy(1) : false;
        if (bought === false) {
          Game.buyMode = previousBuyMode;
          return quantityResult(false, "blocked", "building_buy_failed", reason, { beforeAmount, bought: index });
        }
      }
    } finally {
      Game.buyMode = previousBuyMode;
    }
    const verified = verifyBuildingAmountChange(buildingIdNumber, beforeAmount, buyAmount);
    if (!verified.ok) return quantityResult(false, "game_api", "verification_failed", reason, Object.assign({ beforeAmount }, verified));
    return quantityResult(true, "game_api", null, reason, { beforeAmount, afterAmount: verified.afterAmount, amount: buyAmount });
  }

  function verifyBuildingAmountChange(buildingId, beforeAmount, expectedDelta) {
    const Game = getReadyGame();
    const building = Game && safeArray(Game.ObjectsById)[Number(buildingId)];
    if (!building) return { ok: false, blockedReason: "building_missing", afterAmount: null };
    const afterAmount = safeNumber(building.amount, beforeAmount);
    return {
      ok: afterAmount === beforeAmount + expectedDelta,
      beforeAmount,
      afterAmount,
      expectedDelta
    };
  }

  function estimateRepeatedBuyCost(building, amount) {
    let total = 0;
    let price = callNumber(() => building.getPrice(), safeNumber(building.price, 0));
    for (let index = 0; index < amount; index += 1) {
      total += price;
      price *= 1.15;
    }
    return total;
  }

  function quantityResult(ok, method, blockedReason, reason, extra) {
    return Object.assign({
      ok: Boolean(ok),
      method,
      blockedReason: blockedReason || null,
      reason: reason || null
    }, extra || {});
  }

  function getWizardTowerCount(Game) {
    const game = Game || getReadyGame();
    const wizardTower = game && game.Objects && game.Objects["Wizard tower"];
    return safeNumber(wizardTower && wizardTower.amount, null);
  }

  async function executeCastSpell(base, candidate, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned FtHoF cast only");
    if (config.autoSpellEnabled !== true) return blocked(base, "autoSpellEnabled=false", "Spell casting blocked by autoSpellEnabled=false");
    if (config.allowFtHoFCast !== true) return blocked(base, "allowFtHoFCast=false", "FtHoF casting is disabled");
    const target = candidate && candidate.target ? candidate.target : {};
    if (target.spellKey !== "forceTheHandOfFate" || target.spellGameKey !== "hand of fate") return blocked(base, "unsupported_spell_target", "Only Force the Hand of Fate is supported");
    const confidence = safeString(target.predictionConfidence || candidate && candidate.predictionConfidence, "unknown");
    if (confidence !== "exact") return blocked(base, "spell_prediction_not_trusted", "FtHoF prediction is not exact");
    if (target.predictedBackfire === true) return blocked(base, "spell_backfire_blocked", "Predicted FtHoF backfire blocked");
    const wizardTowerCountTrace = {
      beforeCandidateExecution: getWizardTowerCount(),
      afterNavigation: null,
      beforeCast: null,
      afterSpellCast: null,
      afterSpawnedShimmerClick: null,
      finalAfterSnapshot: null
    };
    base.wizardTowerCountTrace = wizardTowerCountTrace;
    const nav = WebNavigator.openWizardTowerMinigame();
    const Game = getReadyGame();
    wizardTowerCountTrace.afterNavigation = getWizardTowerCount(Game);
    if (!Game) return blocked(base, "game_not_ready", `Game is not ready; navigation ${nav.ok ? "ok" : "failed"}`);
    const minigame = Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].minigame;
    if (!minigame) return blocked(base, "grimoire_missing", "Wizard Tower minigame is missing");
    const spell = minigame.spells && minigame.spells["hand of fate"];
    if (!spell) return blocked(base, "spell_missing", "Force the Hand of Fate spell object is missing");
    if (typeof minigame.castSpell !== "function") return blocked(base, "castSpell_api_missing", "Grimoire castSpell API is missing");
    const spellCost = typeof minigame.getSpellCost === "function" ? callNumber(() => minigame.getSpellCost(spell), safeNumber(target.magicCost, null)) : safeNumber(target.magicCost, null);
    if (spellCost == null) return blocked(base, "spell_cost_missing", "FtHoF cost is missing");
    if (safeNumber(minigame.magic, 0) < spellCost) return blocked(base, "insufficient_magic", "Current magic is below FtHoF cost");
    const beforeMagic = safeNumber(minigame.magic, 0);
    const beforeShimmerIds = captureShimmerIds(Game);
    const beforeShimmerCount = safeArray(Game.shimmers).length;
    const beforeTotalSpells = safeNumber(minigame.spellsCastTotal, safeNumber(minigame.spellsCast, null));
    const expectedSpellCount = safeNumber(
      target.expectedSpellCountBeforeCast != null ? target.expectedSpellCountBeforeCast : candidate && candidate.expectedSpellCountBeforeCast,
      null
    );
    if (expectedSpellCount != null && beforeTotalSpells !== expectedSpellCount) {
      return blocked(Object.assign(base, {
        liveSpellsCastTotal: beforeTotalSpells,
        expectedSpellCountBeforeCast: expectedSpellCount
      }), "fthof_prediction_stale", "FtHoF cast blocked because prediction state is stale");
    }
    wizardTowerCountTrace.beforeCast = getWizardTowerCount(Game);
    const castResult = callValue(() => minigame.castSpell(spell), false);
    if (castResult === false) return blocked(base, "castSpell_failed", "FtHoF cast API returned false");
    wizardTowerCountTrace.afterSpellCast = getWizardTowerCount(Game);
    const after = captureGameStateV2();
    const afterMagic = safeNumber(minigame.magic, beforeMagic);
    const afterShimmerCount = safeArray(Game.shimmers).length;
    const afterTotalSpells = safeNumber(minigame.spellsCastTotal, safeNumber(minigame.spellsCast, beforeTotalSpells));
    const spellCountChanged = beforeTotalSpells == null ? false : afterTotalSpells > beforeTotalSpells;
    const verified = afterMagic < beforeMagic || afterShimmerCount > beforeShimmerCount || spellCountChanged;
    const castOutput = Object.assign(base, {
      ok: verified,
      method: "game_api",
      afterSnapshotSummary: summarizeState(after),
      message: verified ? "FtHoF cast verified" : "FtHoF cast did not verify",
      blockedReason: verified ? null : "verification_failed"
    });
    if (!verified || target.clickSpawnedShimmerAfterCast !== true) {
      wizardTowerCountTrace.finalAfterSnapshot = getWizardTowerCount(Game);
      return castOutput;
    }
    const shimmerResult = await waitForNewShimmerAfterSpell(beforeShimmerIds, safeNumber(target.shimmerTimeoutMs, 5000), config, target);
    wizardTowerCountTrace.afterSpawnedShimmerClick = getWizardTowerCount(Game);
    if (!shimmerResult.ok) {
      wizardTowerCountTrace.finalAfterSnapshot = getWizardTowerCount(Game);
      return blocked(castOutput, shimmerResult.blockedReason || "fthof_shimmer_not_found", shimmerResult.message || "FtHoF shimmer was not clicked");
    }
    const finalAfter = captureGameStateV2();
    wizardTowerCountTrace.finalAfterSnapshot = getWizardTowerCount(Game);
    return Object.assign(castOutput, {
      message: "FtHoF cast and spawned shimmer click verified",
      clickedShimmer: shimmerResult.clickedShimmer,
      afterSnapshotSummary: summarizeState(finalAfter),
      finalAfterSnapshotSummary: summarizeState(finalAfter)
    });
  }

  function captureShimmerIds(Game) {
    return new Set(safeArray(Game && Game.shimmers).map((shimmer, index) => safeString(shimmer && shimmer.id != null ? shimmer.id : index, String(index))));
  }

  async function waitForNewShimmerAfterSpell(beforeShimmerIds, timeoutMs, config, predictionTarget) {
    const deadline = Date.now() + Math.max(0, safeNumber(timeoutMs, 5000));
    const intervalMs = Math.max(10, safeNumber(config.comboClickPollIntervalMs, 25));
    const beforeIds = beforeShimmerIds instanceof Set ? beforeShimmerIds : new Set(beforeShimmerIds || []);
    while (Date.now() <= deadline) {
      const Game = getReadyGame();
      const candidates = safeArray(Game && Game.shimmers)
        .map((shimmer, index) => ({ shimmer, index, id: safeString(shimmer && shimmer.id != null ? shimmer.id : index, String(index)), type: mapShimmerType(shimmer && (shimmer.type || shimmer.force || shimmer.wrath && "wrath")) }))
        .filter((entry) => !beforeIds.has(entry.id));
      const preferred = candidates.find((entry) => entry.type === "golden_cookie" || entry.type === "wrath_cookie") || candidates[0];
      if (preferred) {
        const isWrath = preferred.type === "wrath_cookie" || preferred.shimmer && preferred.shimmer.wrath === 1;
        const plannedWrath = predictionTarget && predictionTarget.predictedBackfire === true && config.goldenCookieAllowWrathDuringCombo === true;
        if (isWrath && plannedWrath !== true) {
          return { ok: false, blockedReason: "wrath_fthof_shimmer_blocked", message: "Wrath FtHoF shimmer blocked by policy", clickedShimmer: { id: preferred.id, type: preferred.type } };
        }
        const candidate = { id: `combo:fthof-shimmer:${preferred.id}`, action: "click_shimmer", target: { id: preferred.id, type: isWrath ? "wrath_cookie" : preferred.type, plannedFtHoF: true } };
        const state = captureGameStateV2();
        const result = executeClickShimmer({
          ok: false,
          dryRun: false,
          action: "click_shimmer",
          candidateId: candidate.id,
          target: candidate.target,
          method: "blocked",
          beforeSnapshotSummary: summarizeState(state),
          afterSnapshotSummary: null,
          message: "",
          blockedReason: null,
          error: null
        }, candidate, state, Object.assign({}, config, { autoGoldenCookieEnabled: true, allowWrathCookieClick: plannedWrath }));
        return Object.assign({ clickedShimmer: { id: preferred.id, type: preferred.type } }, result);
      }
      if (typeof root.setTimeout !== "function" || timeoutMs <= 0) break;
      await new Promise((resolve) => root.setTimeout(resolve, intervalMs));
    }
    return { ok: false, blockedReason: "fthof_shimmer_not_found", message: "No new FtHoF shimmer appeared before timeout" };
  }

  function executeWizardTowerDualCastSell(base, candidate, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned Wizard Tower dual-cast sale only");
    if (config.allowWizardTowerSellForDualCast !== true) return blocked(base, "allowWizardTowerSellForDualCast=false", "Wizard Tower dual-cast selling is disabled");
    if (config.allowFtHoFDualCast !== true) return blocked(base, "allowFtHoFDualCast=false", "FtHoF dual-cast is disabled");
    const target = candidate && candidate.target ? candidate.target : {};
    const sellAmount = safeNumber(target.sellAmount, 0);
    const Game = getReadyGame();
    const wizardTower = Game && Game.Objects && Game.Objects["Wizard tower"];
    const beforeAmount = safeNumber(wizardTower && wizardTower.amount, null);
    const minKeep = Math.max(0, safeNumber(config.wizardTowerMinKeep, 1));
    if (beforeAmount != null && beforeAmount - sellAmount < minKeep) return blocked(base, "wizardTowerMinKeep", "Wizard Tower dual-cast sale would go below minimum keep count");
    if (target.targetCountAfterSell != null && safeNumber(target.targetCountAfterSell, 0) < minKeep) return blocked(base, "wizardTowerMinKeep", "Wizard Tower dual-cast target count is below minimum keep count");
    const result = executeSellBuildingQuantity(7, sellAmount, "lower max magic for second FtHoF", config);
    if (!result.ok) return blocked(base, result.blockedReason || "wizard_tower_sell_failed", "Wizard Tower dual-cast sale failed");
    if (target.restoreAfter === true) {
      runtimeState.comboRecoveryPlan = mergeRecoveryPlans(runtimeState.comboRecoveryPlan, {
        rebuildBuildings: [],
        restoreWizardTowers: { buildingId: 7, buildingName: "Wizard tower", amount: sellAmount, reason: "restore_after_dual_cast" },
        stopClicker: false,
        verifyStateAfter: true
      });
    }
    const after = captureGameStateV2();
    return Object.assign(base, {
      ok: true,
      method: "game_api",
      afterSnapshotSummary: summarizeState(after),
      message: "Wizard Tower dual-cast sale verified",
      blockedReason: null,
      sold: result
    });
  }

  function executeGodzamok(base, candidate, config) {
    if (config.dryRun) return dryRunResult(base, "Dry run: planned Godzamok sell only");
    const nav = WebNavigator.openTempleMinigame();
    if (config.allowGodzamokSell !== true) return blocked(base, "allowGodzamokSell=false", `Godzamok selling blocked; navigation ${nav.ok ? "ok" : "failed"}`);
    if (config.allowComboBuildingQuantityActions !== true) return blocked(base, "allowComboBuildingQuantityActions=false", "Combo building quantity actions are disabled");
    const target = candidate && candidate.target ? candidate.target : {};
    const sellPlan = safeArray(target.sellPlan);
    const detailPlan = safeArray(target.sellPlanDetails);
    if (!sellPlan.length) return blocked(base, "empty_sell_plan", "Godzamok sell plan is empty");
    for (const entry of sellPlan) {
      const buildingId = Number(entry && entry.buildingId);
      const amount = Number(entry && entry.amount);
      const details = detailPlan.find((item) => Number(item.buildingId) === buildingId);
      if (!Number.isFinite(buildingId) || buildingId < 0 || !Number.isFinite(amount) || amount <= 0 || Math.floor(amount) !== amount) {
        return blocked(base, "invalid_sell_plan", "Godzamok sell plan contains invalid building id or amount");
      }
      if (entry.protected === true || details && details.protected === true) return blocked(base, "protected_building_in_sell_plan", "Godzamok sell plan includes a protected building");
    }
    const Game = getReadyGame();
    if (!Game) return blocked(base, "game_not_ready", "Game is not ready");
    const beforeCounts = captureBuildingCounts(Game);
    const sold = [];
    for (const entry of sellPlan) {
      const result = executeSellBuildingQuantity(entry.buildingId, entry.amount, "godzamok_combo_sell", config);
      if (!result.ok) {
        return Object.assign(blocked(base, result.blockedReason || "godzamok_sell_failed", `Godzamok sale failed for building ${entry.buildingId}`), {
          failedBuildingId: entry.buildingId,
          beforeCounts,
          sold
        });
      }
      sold.push(Object.assign({}, entry, result));
    }
    const afterCounts = captureBuildingCounts(Game);
    const failedVerification = sellPlan.find((entry) => afterCounts[entry.buildingId] !== beforeCounts[entry.buildingId] - entry.amount);
    if (failedVerification) return blocked(base, "verification_failed", `Godzamok sale verification failed for building ${failedVerification.buildingId}`);
    if (target.rebuildAfter === true) {
      runtimeState.comboRecoveryPlan = mergeRecoveryPlans(runtimeState.comboRecoveryPlan, {
        rebuildBuildings: sellPlan.map((entry) => ({
          buildingId: entry.buildingId,
          buildingName: entry.buildingName,
          amount: entry.amount,
          reason: "rebuild_after_godzamok"
        })),
        restoreWizardTowers: null,
        stopClicker: false,
        verifyStateAfter: true
      });
    }
    let burstResult = null;
    if (config.allowHighFrequencyClickBurst === true && target.startClickBurst === true) {
      burstResult = startHighFrequencyClickBurst({
        durationSeconds: target.clickBurstDurationSeconds,
        clicksPerSecond: config.comboMaxClicksPerSecond,
        triggerReason: "godzamok_sell"
      }, config);
    }
    const after = captureGameStateV2();
    return Object.assign(base, {
      ok: true,
      method: "game_api",
      afterSnapshotSummary: summarizeState(after),
      message: "Godzamok sell plan verified",
      blockedReason: null,
      beforeCounts,
      afterCounts,
      sold,
      expectedClickBurstSeconds: safeNumber(target.clickBurstDurationSeconds, 0),
      rebuildScheduled: target.rebuildAfter === true,
      burstResult
    });
  }

  function executeComboRecoveryPlan(recoveryPlan, config, base) {
    const resultBase = base || {
      ok: false,
      dryRun: Boolean(config.dryRun),
      action: "combo_recovery",
      candidateId: null,
      target: recoveryPlan || null,
      method: "blocked",
      beforeSnapshotSummary: summarizeState(runtimeState.lastGameState || captureGameStateV2()),
      afterSnapshotSummary: null,
      message: "",
      blockedReason: null,
      error: null
    };
    const plan = recoveryPlan || runtimeState.comboRecoveryPlan;
    if (!plan) return blocked(resultBase, "missing_recovery_plan", "Combo recovery plan is missing");
    if (config.dryRun) return dryRunResult(resultBase, "Dry run: planned combo recovery only");
    if (plan.stopClicker === true) stopHighFrequencyClickBurst("combo_recovery");
    const buyEntries = safeArray(plan.rebuildBuildings).slice();
    if (plan.restoreWizardTowers) buyEntries.push(plan.restoreWizardTowers);
    const Game = getReadyGame();
    if (!Game) return blocked(resultBase, "game_not_ready", "Game is not ready");
    const totalRequiredCookies = estimateRecoveryCost(Game, buyEntries);
    if (config.comboAllowPartialRecovery !== true && safeNumber(Game.cookies, 0) < totalRequiredCookies) {
      const blockedResult = Object.assign(blocked(resultBase, "insufficient_cookies_for_rebuild", "Combo recovery cannot fully rebuild with current cookies"), {
        restoredBuildings: [],
        failedBuildings: buyEntries.map((entry) => Object.assign({}, entry, { blockedReason: "insufficient_cookies_for_rebuild" })),
        restoredWizardTowers: 0,
        finalCounts: captureBuildingCounts(Game)
      });
      runtimeState.comboStateMachine.phase = "ABORTED";
      runtimeState.comboStateMachine.abortReason = "recovery_failed";
      return blockedResult;
    }
    const restoredBuildings = [];
    const failedBuildings = [];
    let restoredWizardTowers = 0;
    for (const entry of buyEntries) {
      const requestedAmount = Math.max(0, Math.floor(safeNumber(entry.amount, 0)));
      let restoredAmount = 0;
      for (let index = 0; index < requestedAmount; index += 1) {
        const result = executeBuyBuildingQuantity(entry.buildingId, 1, entry.reason || "combo_recovery", config);
        if (!result.ok) {
          failedBuildings.push(Object.assign({}, entry, { amount: requestedAmount - restoredAmount, restoredAmount, blockedReason: result.blockedReason || "combo_recovery_failed" }));
          if (config.comboAllowPartialRecovery !== true) {
            const failedResult = Object.assign(blocked(resultBase, result.blockedReason || "combo_recovery_failed", `Combo recovery failed for building ${entry.buildingId}`), {
              restoredBuildings,
              failedBuildings,
              restoredWizardTowers,
              finalCounts: captureBuildingCounts(Game)
            });
            runtimeState.comboStateMachine.phase = "ABORTED";
            runtimeState.comboStateMachine.abortReason = "recovery_failed";
            return failedResult;
          }
          break;
        }
        restoredAmount += 1;
      }
      if (restoredAmount > 0) {
        const restoredEntry = Object.assign({}, entry, { amount: restoredAmount });
        if (Number(entry.buildingId) === 7) restoredWizardTowers += restoredAmount;
        else restoredBuildings.push(restoredEntry);
      }
    }
    const finalCounts = captureBuildingCounts(Game);
    const ok = failedBuildings.length === 0 || config.comboAllowPartialRecovery === true && (restoredBuildings.length > 0 || restoredWizardTowers > 0);
    if (failedBuildings.length === 0) runtimeState.comboRecoveryPlan = null;
    else {
      runtimeState.comboStateMachine.phase = "ABORTED";
      runtimeState.comboStateMachine.abortReason = "recovery_failed";
    }
    const after = captureGameStateV2();
    return Object.assign(resultBase, {
      ok,
      method: "game_api",
      afterSnapshotSummary: summarizeState(after),
      message: failedBuildings.length ? "Combo recovery partially completed" : "Combo recovery verified",
      blockedReason: failedBuildings.length && config.comboAllowPartialRecovery !== true ? "combo_recovery_failed" : null,
      restoredBuildings,
      failedBuildings,
      restoredWizardTowers,
      finalCounts
    });
  }

  function clickerBlockedResult(reason, message) {
    const result = { ok: false, enabled: false, blockedReason: reason, message };
    RuntimeLogger.warn("clicker", { message, blockedReason: reason, result });
    renderPanel();
    return result;
  }

  function startClicker(clicksPerSecond) {
    if (runtimeConfig.dryRun) return clickerBlockedResult("dry_run_enabled", "Clicker is blocked while dryRun is true");
    const configured = clicksPerSecond == null || Number(clicksPerSecond) <= 0
      ? (safeNumber(runtimeConfig.clicksPerSecond, 0) > 0 ? runtimeConfig.clicksPerSecond : runtimeConfig.clickerDefaultClicksPerSecond)
      : clicksPerSecond;
    const activeCps = normalizeClickerCps(configured);
    if (activeCps <= 0) return clickerBlockedResult("invalid_clicker_cps", "Clicker CPS is invalid");
    const clickCheck = clickBigCookieOnce(true);
    if (!clickCheck.ok) return clickerBlockedResult(clickCheck.blockedReason, "Big cookie click API is missing");
    if (runtimeState.clickerTimerId) root.clearInterval(runtimeState.clickerTimerId);
    runtimeConfig.clickerEnabled = true;
    runtimeConfig.clicksPerSecond = activeCps;
    runtimeState.clickerLastStartedAt = Date.now();
    const intervalMs = Math.max(16, Math.ceil(1000 / activeCps));
    runtimeState.clickerTimerId = root.setInterval(() => {
      const click = clickBigCookieOnce();
      if (click.ok) runtimeState.clickerClickCount += 1;
    }, intervalMs);
    const firstClick = clickBigCookieOnce();
    if (firstClick.ok) runtimeState.clickerClickCount += 1;
    const status = getClickerStatus();
    RuntimeLogger.info("clicker", { message: "Clicker started", result: status });
    renderPanel();
    return status;
  }

  function stopClicker(reason) {
    const wasActive = runtimeConfig.clickerEnabled === true || Boolean(runtimeState.clickerTimerId);
    if (runtimeState.clickerTimerId) {
      root.clearInterval(runtimeState.clickerTimerId);
      runtimeState.clickerTimerId = null;
    }
    runtimeConfig.clickerEnabled = false;
    runtimeState.clickerLastStartedAt = null;
    const status = getClickerStatus();
    status.reason = reason || "stopped";
    if (wasActive) {
      RuntimeLogger.info("clicker", { message: `Clicker stopped: ${status.reason}`, result: status });
      renderPanel();
    }
    return status;
  }

  function toggleClicker() {
    if (runtimeConfig.clickerEnabled === true || runtimeState.clickerTimerId) return stopClicker("toggle");
    return startClicker();
  }

  function getClickerStatus() {
    return {
      ok: true,
      enabled: runtimeConfig.clickerEnabled === true && Boolean(runtimeState.clickerTimerId),
      timerActive: Boolean(runtimeState.clickerTimerId),
      clicksPerSecond: getActiveClickerCps(),
      clickCount: runtimeState.clickerClickCount,
      startedAt: runtimeState.clickerLastStartedAt
    };
  }

  function estimateRecoveryCost(Game, buyEntries) {
    return safeArray(buyEntries).reduce((total, entry) => {
      const building = safeArray(Game.ObjectsById)[Number(entry && entry.buildingId)];
      const amount = Math.max(0, Math.floor(safeNumber(entry && entry.amount, 0)));
      if (!building || amount <= 0) return total;
      return total + callNumber(() => typeof building.getSumPrice === "function" ? building.getSumPrice(amount) : estimateRepeatedBuyCost(building, amount), estimateRepeatedBuyCost(building, amount));
    }, 0);
  }

  function startHighFrequencyClickBurst(plan, config, base) {
    const resultBase = base || {
      ok: false,
      dryRun: Boolean(config.dryRun),
      action: "high_frequency_click_burst",
      candidateId: null,
      target: plan || null,
      method: "blocked",
      beforeSnapshotSummary: summarizeState(runtimeState.lastGameState || captureGameStateV2()),
      afterSnapshotSummary: null,
      message: "",
      blockedReason: null,
      error: null
    };
    const safePlan = safeObject(plan);
    if (config.dryRun) return dryRunResult(resultBase, "Dry run: planned high-frequency click burst only");
    if (config.allowHighFrequencyClickBurst !== true) return blocked(resultBase, "allowHighFrequencyClickBurst=false", "High-frequency click burst is disabled");
    const durationSeconds = Math.min(Math.max(0, safeNumber(safePlan.durationSeconds, 0)), safeNumber(config.comboMaxBurstSeconds, 15));
    const configuredCps = Math.max(0, safeNumber(safePlan.clicksPerSecond, 0));
    const maxClickBurstCps = safeNumber(config.comboMaxClicksPerSecond, 80);
    const clicksPerSecond = configuredCps > 0 ? Math.min(maxClickBurstCps, configuredCps) : maxClickBurstCps;
    if (durationSeconds <= 0) return blocked(resultBase, "invalid_click_burst_duration", "Click burst duration is invalid");
    const clickCheck = clickBigCookieOnce(true);
    if (!clickCheck.ok) return blocked(resultBase, clickCheck.blockedReason, "Big cookie click API is missing");
    stopHighFrequencyClickBurst("restart");
    runtimeState.comboClickBurstClickCount = 0;
    runtimeState.comboClickBurstReason = safeString(safePlan.triggerReason, "combo_click_burst");
    runtimeState.comboClickBurstEndsAt = Date.now() + durationSeconds * 1000;
    runtimeState.comboClickBurstBuffSignature = captureActiveBuffSignature();
    const intervalMs = Math.max(1, Math.ceil(1000 / clicksPerSecond));
    runtimeState.comboClickBurstTimerId = root.setInterval(() => {
      if (Date.now() >= runtimeState.comboClickBurstEndsAt) {
        stopHighFrequencyClickBurst("duration_complete");
        return;
      }
      if (config.comboAbortOnUnexpectedBuffChange === true && runtimeState.comboClickBurstBuffSignature !== captureActiveBuffSignature()) {
        stopHighFrequencyClickBurst("unexpected_buff_change");
        return;
      }
      const click = clickBigCookieOnce();
      if (click.ok) runtimeState.comboClickBurstClickCount += 1;
    }, intervalMs);
    const firstClick = clickBigCookieOnce();
    if (firstClick.ok) runtimeState.comboClickBurstClickCount += 1;
    return Object.assign(resultBase, {
      ok: true,
      method: "game_api",
      message: "High-frequency click burst started",
      blockedReason: null,
      clickBurst: {
        durationSeconds,
        clicksPerSecond,
        endsAt: runtimeState.comboClickBurstEndsAt,
        timerId: runtimeState.comboClickBurstTimerId
      }
    });
  }

  function stopHighFrequencyClickBurst(reason) {
    if (runtimeState.comboClickBurstTimerId) {
      root.clearInterval(runtimeState.comboClickBurstTimerId);
      runtimeState.comboClickBurstTimerId = null;
    }
    const result = {
      ok: true,
      reason: reason || "stopped",
      clickCount: runtimeState.comboClickBurstClickCount,
      burstReason: runtimeState.comboClickBurstReason
    };
    RuntimeLogger.info("combo_click_burst", { message: `Click burst stopped: ${result.reason}`, result });
    runtimeState.comboClickBurstEndsAt = null;
    runtimeState.comboClickBurstReason = null;
    runtimeState.comboClickBurstBuffSignature = null;
    return result;
  }

  function captureActiveBuffSignature() {
    const Game = getGame();
    return Object.values(safeObject(Game && Game.buffs))
      .map((buff) => `${safeString(buff && buff.name, "")}:${safeNumber(buff && buff.time, 0) > 0}`)
      .sort()
      .join("|");
  }

  function clickBigCookieOnce(probeOnly) {
    const Game = getReadyGame();
    if (Game && typeof Game.ClickCookie === "function") {
      if (probeOnly !== true) Game.ClickCookie();
      return { ok: true, method: "game_api" };
    }
    const element = findDomElement(["#bigCookie"]);
    if (element && typeof element.click === "function") {
      if (probeOnly !== true) element.click();
      return { ok: true, method: "dom_click" };
    }
    return { ok: false, method: "blocked", blockedReason: "big_cookie_click_api_missing" };
  }

  function captureBuildingCounts(Game) {
    return safeArray(Game && Game.ObjectsById).map((building) => safeNumber(building && building.amount, 0));
  }

  function mergeRecoveryPlans(left, right) {
    const base = left || { rebuildBuildings: [], restoreWizardTowers: null, stopClicker: false, verifyStateAfter: true };
    const incoming = right || {};
    return {
      rebuildBuildings: safeArray(base.rebuildBuildings).concat(safeArray(incoming.rebuildBuildings)),
      restoreWizardTowers: incoming.restoreWizardTowers || base.restoreWizardTowers || null,
      stopClicker: Boolean(base.stopClicker || incoming.stopClicker),
      verifyStateAfter: base.verifyStateAfter !== false && incoming.verifyStateAfter !== false
    };
  }

  function executeGardenHarvest(base, _candidate, config) {
    const nav = WebNavigator.openFarmMinigame();
    if (config.autoGardenEnabled !== true) return blocked(base, "autoGardenEnabled=false", `Garden harvest blocked; navigation ${nav.ok ? "ok" : "failed"}`);
    return Object.assign(base, { method: "not_supported", message: "Garden navigation is implemented, harvest is not supported", blockedReason: "not_supported" });
  }

  function executeStockLoan(base, _candidate, config) {
    const nav = WebNavigator.openBankMinigame();
    if (config.autoStockMarketEnabled !== true) return blocked(base, "autoStockMarketEnabled=false", `Stock loan blocked; navigation ${nav.ok ? "ok" : "failed"}`);
    return Object.assign(base, { method: "not_supported", message: "Stock Market navigation is implemented, loans are not supported", blockedReason: "not_supported" });
  }

  function executeDragonAura(base, _candidate, config) {
    const nav = WebNavigator.openDragonMenu();
    if (config.autoDragonEnabled !== true) return blocked(base, "autoDragonEnabled=false", `Dragon aura switching blocked; navigation ${nav.ok ? "ok" : "failed"}`);
    return Object.assign(base, { method: "not_supported", message: "Dragon menu navigation is implemented, aura switching is not supported", blockedReason: "not_supported" });
  }

  function dryRunResult(base, message) {
    return Object.assign(base, {
      ok: true,
      dryRun: true,
      method: "blocked",
      message,
      blockedReason: null
    });
  }

  function blocked(base, reason, message, error) {
    return Object.assign(base, {
      ok: false,
      method: reason === "not_supported" ? "not_supported" : "blocked",
      message,
      blockedReason: reason,
      error: error || null
    });
  }

  function summarizeState(gameState) {
    const economy = gameState && gameState.economyState ? gameState.economyState : {};
    const buildings = gameState && gameState.buildingState ? gameState.buildingState : {};
    const upgrades = gameState && gameState.upgradeState ? gameState.upgradeState : {};
    const shimmers = gameState && gameState.shimmerState ? gameState.shimmerState : {};
    return {
      cookies: safeNumber(economy.cookies, null),
      bank: safeNumber(economy.bank, null),
      baseCps: safeNumber(economy.baseCps, null),
      liveCps: safeNumber(economy.liveCps, null),
      buildingCounts: safeArray(buildings.buildingCounts).slice(0, BUILDING_SLOT_COUNT),
      ownedUpgradeCount: safeArray(upgrades.ownedUpgrades).length,
      storeUpgradeCount: safeArray(upgrades.storeUpgrades).length,
      shimmerCount: safeArray(shimmers.shimmersOnScreen).length
    };
  }

  function extractCandidateCost(candidate) {
    if (!candidate) return 0;
    if (candidate.cost && typeof candidate.cost === "object") return safeNumber(candidate.cost.cost, 0);
    return safeNumber(candidate.cost, 0);
  }

  function violatesHardReserve(candidate, gameState, cost, config) {
    if (config.neverSpendBelowHardReserve !== true) return false;
    const flags = safeArray(candidate && candidate.riskFlags);
    if (flags.includes("breaks_hard_reserve")) return true;
    const hardReserve = safeNumber(gameState && gameState.bankReserveState && gameState.bankReserveState.hardReserve, 0);
    const bank = safeNumber(gameState && gameState.economyState && gameState.economyState.bank, 0);
    return hardReserve > 0 && bank >= hardReserve && bank - cost < hardReserve;
  }

  function isUnknownUpgradeCandidate(candidate) {
    return candidate && (candidate.confidence === "unknown" || safeArray(candidate.riskFlags).includes("unknown_upgrade_effect") || candidate.effectType === "unknown");
  }

  function isUnsafeToggleCandidate(candidate) {
    if (!candidate) return false;
    if (safeArray(candidate.riskFlags).some((flag) => UNSAFE_UPGRADE_RISK_FLAGS.has(flag))) return true;
    const target = candidate.target || {};
    return /switch|veil/i.test(target.name || "") || target.type === "toggle";
  }

  function buildCandidateSignature(candidate) {
    if (!candidate) return "";
    return stableStringify({
      id: candidate.id,
      action: candidate.action,
      target: candidate.target || null,
      candidateKind: candidate.candidateKind || null,
      buyAmount: candidate.buyAmount || candidate.target && candidate.target.buyAmount || null,
      cost: extractCandidateCost(candidate)
    });
  }

  function updateCandidateStability(candidate) {
    const signature = buildCandidateSignature(candidate);
    const required = Math.max(1, safeNumber(runtimeConfig.stableCandidateRequiredCount, 2));
    if (signature && signature === runtimeState.candidateStability.lastSignature) {
      runtimeState.candidateStability.count += 1;
    } else {
      runtimeState.candidateStability.lastSignature = signature;
      runtimeState.candidateStability.count = signature ? 1 : 0;
    }
    return {
      signature,
      count: runtimeState.candidateStability.count,
      required,
      stable: runtimeState.candidateStability.count >= required
    };
  }

  function confidenceMeetsMinimum(candidateConfidence, minimumConfidence) {
    const confidence = safeString(candidateConfidence || "heuristic", "heuristic");
    const minimum = safeString(minimumConfidence || "parsed", "parsed");
    const confidenceIndex = CONFIDENCE_ORDER.indexOf(confidence);
    const minimumIndex = CONFIDENCE_ORDER.indexOf(minimum);
    return (confidenceIndex < 0 ? CONFIDENCE_ORDER.indexOf("heuristic") : confidenceIndex) >=
      (minimumIndex < 0 ? CONFIDENCE_ORDER.indexOf("parsed") : minimumIndex);
  }

  function shouldApplyConservativeGuard(source, config) {
    return source === "auto_loop" && config.dryRun === false && config.conservativeAutoEnabled === true;
  }

  function runConservativePreflight(candidate, firstGameState, firstModelResult, config, source) {
    if (!shouldApplyConservativeGuard(source, config)) return null;
    if (!candidate) return buildGuardedExecutionResult("candidate_missing", "Conservative auto blocked missing candidate", candidate, firstGameState, firstModelResult);
    if (isWaitAction(candidate.action)) return null;
    if (!safeArray(config.allowedRealActions).includes(candidate.action)) return buildGuardedExecutionResult("action_not_allowed_by_conservative_auto", "Conservative auto blocked action outside allowlist", candidate, firstGameState, firstModelResult);
    if (isBulkBuildingBuyCandidate(candidate)) return buildGuardedExecutionResult("bulk_buy_not_enabled", "Bulk building buy execution is disabled", candidate, firstGameState, firstModelResult);
    if (candidate.blockedReason) return buildGuardedExecutionResult("candidate_blocked", "Conservative auto blocked candidate with blockedReason", candidate, firstGameState, firstModelResult);
    if (candidate.executable === false) return buildGuardedExecutionResult("candidate_not_executable", "Conservative auto blocked non-executable candidate", candidate, firstGameState, firstModelResult);
    if (safeArray(candidate.riskFlags).some((riskFlag) => CONSERVATIVE_RISK_BLOCKLIST.has(riskFlag))) return buildGuardedExecutionResult("candidate_risk_blocked", "Conservative auto blocked risky candidate", candidate, firstGameState, firstModelResult);
    if (!confidenceMeetsMinimum(candidate.confidence, config.minCandidateConfidenceForRealAction)) return buildGuardedExecutionResult("candidate_confidence_too_low", "Conservative auto blocked low confidence candidate", candidate, firstGameState, firstModelResult);

    const stability = updateCandidateStability(candidate);
    if (candidate.action !== "click_shimmer" && config.requireStableCandidateCaptures === true && !stability.stable) {
      return buildGuardedExecutionResult("candidate_not_stable", "Conservative auto requires stable candidate across captures", candidate, firstGameState, firstModelResult);
    }

    const originalSignature = buildCandidateSignature(candidate);
    const originalCost = extractCandidateCost(candidate);
    if (config.recaptureBeforeExecute === true) {
      const secondGameState = captureGameStateV2();
      const mathModel = getMathModel();
      if (!mathModel || typeof mathModel.buildMathModel !== "function") return buildGuardedExecutionResult("preflight_recapture_failed", "Conservative auto recapture failed because math model is missing", candidate, secondGameState, firstModelResult);
      const secondModelResult = mathModel.buildMathModel(secondGameState, buildMathModelOptions(secondGameState));
      const secondCandidate = secondModelResult && secondModelResult.bestCandidate;
      if (buildCandidateSignature(secondCandidate) !== originalSignature) {
        return buildGuardedExecutionResult("preflight_candidate_changed", "Conservative auto blocked changed candidate after recapture", candidate, secondGameState, secondModelResult);
      }
      if (config.verifyCandidatePriceBeforeExecute === true && originalCost > 0) {
        const secondCost = extractCandidateCost(secondCandidate);
        const ratio = Math.abs(secondCost - originalCost) / Math.max(1, Math.abs(originalCost));
        if (ratio > safeNumber(config.candidatePriceToleranceRatio, 0.02)) return buildGuardedExecutionResult("preflight_price_changed", "Conservative auto blocked changed candidate price", candidate, secondGameState, secondModelResult);
        if (safeNumber(secondGameState.economyState && secondGameState.economyState.cookies, 0) < secondCost) return buildGuardedExecutionResult("preflight_insufficient_cookies", "Conservative auto blocked insufficient cookies after recapture", candidate, secondGameState, secondModelResult);
        if (violatesHardReserve(secondCandidate, secondGameState, secondCost, config)) return buildGuardedExecutionResult("preflight_breaks_hard_reserve", "Conservative auto blocked hard reserve break after recapture", candidate, secondGameState, secondModelResult);
      }
    }

    if (violatesHardReserve(candidate, firstGameState, originalCost, config)) {
      return buildGuardedExecutionResult("preflight_breaks_hard_reserve", "Conservative auto blocked hard reserve break", candidate, firstGameState, firstModelResult);
    }
    return null;
  }

  function buildGuardedExecutionResult(reason, message, candidate, gameState, modelResult) {
    return {
      ok: false,
      dryRun: false,
      action: safeString(candidate && candidate.action, "observe"),
      candidateId: safeString(candidate && candidate.id, null),
      target: candidate && candidate.target ? clonePlain(candidate.target) : null,
      method: "blocked",
      beforeSnapshotSummary: summarizeState(gameState),
      afterSnapshotSummary: null,
      message,
      blockedReason: reason,
      error: null,
      modelVersion: modelResult && modelResult.modelVersion ? modelResult.modelVersion : null
    };
  }

  async function runOnce(options) {
    const runOptions = Object.assign({ source: "manual_run_once" }, options || {});
    runtimeState.status = "running_once";
    const gameState = captureGameStateV2();
    const mathModel = getMathModel();
    let modelResult = null;
    if (!mathModel || typeof mathModel.buildMathModel !== "function") {
      RuntimeLogger.error("model", { message: "CookieClickerMathModelV2 is not available", error: "math_model_missing" });
      renderPanel(gameState, null);
      const executionResult = Object.assign(await ActionExecutor.execute({ action: "observe", id: "math-model-missing" }, gameState, null, Object.assign({}, runtimeConfig, { __runtimeSource: runOptions.source })), {
        ok: false,
        blockedReason: "math_model_missing",
        error: "CookieClickerMathModelV2 is not available"
      });
      runtimeState.status = "error";
      renderExecutionResult(executionResult);
      return { gameState, modelResult, executionResult };
    }

    try {
      modelResult = mathModel.buildMathModel(gameState, buildMathModelOptions(gameState));
      runtimeState.lastModelResult = modelResult;
      runtimeState.lastComboOrchestrationState = modelResult.comboOrchestrationState || null;
      runtimeState.lastDecisionAudit = buildDecisionAudit(gameState, modelResult);
      renderPanel(gameState, modelResult);
      if (runtimeConfig.comboAutoExecuteEnabled === true && runtimeState.comboStateMachine.armed === true) {
        const activePlan = buildActiveComboPlan(modelResult, gameState);
        setComboPhase("ARMED", { armed: true, activePlan });
        const comboExecutionResult = await executeArmedComboPlan(modelResult, gameState, activePlan);
        if (comboExecutionResult) {
          runtimeState.lastExecutionResult = comboExecutionResult;
          runtimeState.status = "idle";
          renderExecutionResult(comboExecutionResult);
          return { gameState, modelResult, executionResult: comboExecutionResult };
        }
      }
      let candidate = modelResult.bestCandidate || { action: "observe", id: "no-best-candidate" };
      if (shouldSkipPurchaseCandidateBecauseBulkBuyOff(candidate, runtimeConfig, runOptions.source)) {
        const fallbackCandidate = findBulkDisabledAutoFallbackCandidate(modelResult, candidate, runtimeConfig, runOptions.source);
        if (fallbackCandidate) {
          logBulkDisabledFallback(candidate, fallbackCandidate);
          candidate = fallbackCandidate;
        } else {
          const skippedResult = buildAutoPurchaseSkipResult(candidate, gameState, modelResult);
          runtimeState.lastExecutionResult = skippedResult;
          runtimeState.status = "idle";
          RuntimeLogger.info("auto", skippedResult);
          renderExecutionResult(skippedResult);
          return { gameState, modelResult, executionResult: skippedResult };
        }
      }
      if (shouldFallbackFromPlanningWait(candidate, runtimeConfig, runOptions.source)) {
        const fallbackCandidate = findPlanningWaitAutoFallbackCandidate(modelResult, candidate, runtimeConfig, runOptions.source);
        if (fallbackCandidate) {
          logPlanningWaitFallback(candidate, fallbackCandidate);
          candidate = fallbackCandidate;
        }
      }
      const guardedResult = runConservativePreflight(candidate, gameState, modelResult, runtimeConfig, runOptions.source);
      const manualComboBlock = runtimeConfig.comboManualArmRequired === true && isComboAction(candidate.action) && runtimeState.comboStateMachine.armed !== true
        ? buildGuardedExecutionResult("combo_manual_arm_required", "Combo action blocked because manual arm is required", candidate, gameState, modelResult)
        : null;
      let executionResult;
      if (guardedResult || manualComboBlock) {
        executionResult = guardedResult || manualComboBlock;
        runtimeState.lastExecutionResult = executionResult;
        appendActionLedgerEntry(buildActionLedgerEntry("conservative_guard", candidate, gameState, modelResult, executionResult, runtimeState.lastDecisionAudit));
        RuntimeLogger.warn("conservative_guard", executionResult);
      } else {
        executionResult = await ActionExecutor.execute(candidate, gameState, modelResult, Object.assign({}, runtimeConfig, { __runtimeSource: runOptions.source }));
      }
      runtimeState.status = "idle";
      renderExecutionResult(executionResult);
      return { gameState, modelResult, executionResult };
    } catch (error) {
      const executionResult = {
        ok: false,
        dryRun: Boolean(runtimeConfig.dryRun),
        action: "runOnce",
        candidateId: null,
        target: null,
        method: "blocked",
        beforeSnapshotSummary: summarizeState(gameState),
        afterSnapshotSummary: null,
        message: "runOnce failed",
        blockedReason: "run_once_exception",
        error: error && error.message ? error.message : String(error)
      };
      runtimeState.lastExecutionResult = executionResult;
      runtimeState.status = "error";
      RuntimeLogger.error("runOnce", executionResult);
      renderExecutionResult(executionResult);
      return { gameState, modelResult, executionResult };
    }
  }

  function getMathModel() {
    if (root.__COOKIE_CLICKER_V2_TEST__ === true && runtimeState.testMathModel) return runtimeState.testMathModel;
    return root.CookieClickerMathModelV2 || null;
  }

  function buildMathModelOptions(gameState) {
    return {
      currentTime: gameState && gameState.environmentState ? gameState.environmentState.currentTime : nowSeconds(),
      clicksPerSecondFallback: getActiveClickerCps(),
      comboAutomationEnabled: runtimeConfig.comboAutomationEnabled,
      comboPlanningEnabled: runtimeConfig.comboPlanningEnabled,
      comboManualArmRequired: runtimeConfig.comboManualArmRequired,
      comboAutoExecuteEnabled: runtimeConfig.comboAutoExecuteEnabled,
      allowFtHoFCast: runtimeConfig.allowFtHoFCast,
      allowFtHoFDualCast: runtimeConfig.allowFtHoFDualCast,
      allowWizardTowerSellForDualCast: runtimeConfig.allowWizardTowerSellForDualCast,
      allowGodzamokSell: runtimeConfig.allowGodzamokSell,
      allowComboBuildingQuantityActions: runtimeConfig.allowComboBuildingQuantityActions,
      allowHighFrequencyClickBurst: runtimeConfig.allowHighFrequencyClickBurst,
      comboMinimumScoreToArm: runtimeConfig.comboMinimumScoreToArm,
      comboMinimumScoreToExecute: runtimeConfig.comboMinimumScoreToExecute,
      comboMaxClicksPerSecond: runtimeConfig.comboMaxClicksPerSecond,
      comboMaxBurstSeconds: runtimeConfig.comboMaxBurstSeconds,
      comboAllowPartialRecovery: runtimeConfig.comboAllowPartialRecovery,
      godzamokDefaultSellAmount: runtimeConfig.godzamokDefaultSellAmount,
      godzamokMaxTotalBuildingsSold: runtimeConfig.godzamokMaxTotalBuildingsSold,
      godzamokMaxCpsContributionPerSoldBuilding: runtimeConfig.godzamokMaxCpsContributionPerSoldBuilding,
      godzamokMaxTotalCpsContributionSold: runtimeConfig.godzamokMaxTotalCpsContributionSold,
      godzamokProtectKeyBuildings: runtimeConfig.godzamokProtectKeyBuildings,
      godzamokRebuildAfterBurst: runtimeConfig.godzamokRebuildAfterBurst,
      wizardTowerMinKeep: runtimeConfig.wizardTowerMinKeep,
      wizardTowerRestoreAfterDualCast: runtimeConfig.wizardTowerRestoreAfterDualCast,
      wizardTowerMaxSellForDualCast: runtimeConfig.wizardTowerMaxSellForDualCast
    };
  }

  function debugPredictFtHoF() {
    return buildFtHoFDebugPrediction(captureGameStateV2());
  }

  function buildFtHoFDebugPrediction(gameState) {
    const mathModel = getMathModel();
    if (!mathModel || typeof mathModel.predictForceTheHandOfFate !== "function") {
      return { ok: false, blockedReason: "math_model_missing" };
    }
    const grimoire = safeObject(gameState.grimoireState);
    const shimmers = safeObject(gameState.shimmerState);
    const season = safeObject(gameState.seasonState);
    const buffs = safeArray(gameState.buffState && gameState.buffState.buffs);
    const activeBuffNames = buffs.map((buff) => safeString(buff && buff.name, "")).filter(Boolean);
    const dragon = safeObject(gameState.dragonState);
    const input = {
      seed: gameState.environmentState && (gameState.environmentState.seed || gameState.environmentState.saveSeed),
      totalSpellsCast: grimoire.castHistory && grimoire.castHistory.totalSpellsCast,
      currentSeason: season.currentSeason,
      goldenCookiesOnScreen: safeNumber(shimmers.goldenCookiesOnScreen, 0),
      wrathCookiesOnScreen: safeNumber(shimmers.wrathCookiesOnScreen, 0),
      buildingsOwned: safeNumber(grimoire.buildingsOwned, null),
      activeBuffNames,
      dragonflightActive: buffs.some((buff) => /dragonflight/i.test(buff && buff.name || "") && safeNumber(buff.remainingTime, 0) > 0),
      diminishIneptitudeActive: grimoire.diminishIneptitudeActive === true,
      magicIneptActive: grimoire.magicIneptActive === true,
      supremeIntellectActive: grimoire.supremeIntellectActive === true,
      supremeIntellectAuraMult: safeNumber(grimoire.supremeIntellectAuraMult, 0),
      currentMagic: grimoire.currentMagic,
      maxMagic: grimoire.maxMagic,
      wizardTowerCount: grimoire.wizardTowerCount,
      wizardTowerLevel: grimoire.wizardTowerLevel,
      fthofCost: grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate,
      failChance: grimoire.fthofFailChance,
      runtimeAlgorithmVerified: grimoire.fthofRuntimeCheck && grimoire.fthofRuntimeCheck.verified === true,
      runtimeAlgorithmReason: grimoire.fthofRuntimeCheck && grimoire.fthofRuntimeCheck.reason,
      runtimeAlgorithmWarnings: grimoire.fthofRuntimeCheck && grimoire.fthofRuntimeCheck.warnings,
      spellName: grimoire.fthofSpellName,
      spellId: grimoire.fthofSpellId
    };
    const prediction = mathModel.predictForceTheHandOfFate(input, {});
    return {
      ok: prediction.canPredict === true,
      blockedReason: prediction.canPredict === true ? null : prediction.reason || "fthof_prediction_unavailable",
      captureTimestamp: gameState.environmentState && gameState.environmentState.currentTime,
      seed: input.seed,
      gameVersion: gameState.environmentState && gameState.environmentState.gameVersion,
      totalSpellCount: input.totalSpellsCast,
      spellsCastTotal: input.totalSpellsCast,
      capturedSpellsCastTotal: input.totalSpellsCast,
      currentRealSpellsCastTotalAtCapture: grimoire.castHistory && grimoire.castHistory.totalSpellsCast,
      spellName: input.spellName || "Force the Hand of Fate",
      spellId: input.spellId,
      currentSeason: input.currentSeason,
      currentMagic: input.currentMagic,
      maxMagic: input.maxMagic,
      magic: input.currentMagic,
      wizardTowerCount: input.wizardTowerCount,
      wizardTowerLevel: input.wizardTowerLevel,
      buildingsOwned: input.buildingsOwned,
      fthofCost: input.fthofCost,
      spellCost: input.fthofCost,
      failChance: input.failChance,
      activeBuffNames,
      shimmerSummary: buildShimmerSummaryForDiagnostics(gameState),
      dragonState: {
        dragonAuras: clonePlain(dragon.dragonAuras || {}),
        dragonflightActive: input.dragonflightActive,
        dragonHarvestActive: activeBuffNames.some((name) => /dragon harvest/i.test(name)),
        supremeIntellectAuraMult: input.supremeIntellectAuraMult
      },
      runtimeAlgorithmCheck: clonePlain(grimoire.fthofRuntimeCheck || null),
      predictedFtHoFOutcome: prediction.next ? prediction.next.outcome : null,
      predictionConfidence: prediction.confidence || "unknown",
      predictionReason: prediction.reason || null,
      randomTrace: clonePlain(prediction.randomTrace || []),
      branchTrace: clonePlain(prediction.branchTrace || []),
      next: prediction.next,
      second: prediction.second,
      warnings: prediction.warnings,
      prediction
    };
  }

  function buildShimmerSummaryForDiagnostics(gameState) {
    const shimmerState = safeObject(gameState && gameState.shimmerState);
    return {
      goldenCookiesOnScreen: safeNumber(shimmerState.goldenCookiesOnScreen, 0),
      wrathCookiesOnScreen: safeNumber(shimmerState.wrathCookiesOnScreen, 0),
      reindeerOnScreen: safeNumber(shimmerState.reindeerOnScreen, 0),
      shimmersOnScreen: safeArray(shimmerState.shimmersOnScreen).map((shimmer) => ({
        id: safeString(shimmer && shimmer.id, null),
        type: safeString(shimmer && shimmer.type, "unknown"),
        remainingTime: safeNumber(shimmer && shimmer.remainingTime, null),
        predictedOutcome: safeString(shimmer && shimmer.predictedOutcome, null)
      }))
    };
  }

  function debugCompareFtHoFPredictionNonMutating() {
    return {
      ok: false,
      blockedReason: "no_non_mutating_cookie_clicker_fthof_comparison_api",
      prediction: debugPredictFtHoF()
    };
  }

  function setComboPhase(phase, extra) {
    runtimeState.comboStateMachine.phase = phase;
    runtimeState.comboStateMachine.updatedAt = nowSeconds();
    if (extra && Object.prototype.hasOwnProperty.call(extra, "armed")) runtimeState.comboStateMachine.armed = Boolean(extra.armed);
    if (extra && Object.prototype.hasOwnProperty.call(extra, "activePlan")) runtimeState.comboStateMachine.activePlan = extra.activePlan;
    if (extra && Object.prototype.hasOwnProperty.call(extra, "abortReason")) runtimeState.comboStateMachine.abortReason = extra.abortReason;
    if (phase !== "IDLE" && !runtimeState.comboStateMachine.startedAt) runtimeState.comboStateMachine.startedAt = runtimeState.comboStateMachine.updatedAt;
    renderPanel();
  }

  function runComboPlannerOnce() {
    const gameState = captureGameStateV2();
    const mathModel = getMathModel();
    if (!mathModel || typeof mathModel.buildMathModel !== "function") {
      RuntimeLogger.error("combo", { message: "CookieClickerMathModelV2 is not available", error: "math_model_missing" });
      return null;
    }
    const modelResult = mathModel.buildMathModel(gameState, buildMathModelOptions(gameState));
    runtimeState.lastModelResult = modelResult;
    runtimeState.lastComboOrchestrationState = modelResult.comboOrchestrationState || null;
    runtimeState.lastDecisionAudit = buildDecisionAudit(gameState, modelResult);
    const combo = modelResult.comboOrchestrationState || {};
    const activePlan = buildActiveComboPlan(modelResult, gameState);
    if (!activePlan) {
      setComboPhase("OBSERVING", { armed: false, activePlan: null, abortReason: hasRecoveryDebt() ? "recovery_debt_without_recovery_plan" : "no_combo_action_available" });
      return null;
    }
    if (!runtimeState.comboStateMachine.armed) {
      const ready = isRecoveryDebtPlan(activePlan) || safeNumber(combo.comboScore, 0) >= runtimeConfig.comboMinimumScoreToArm;
      setComboPhase(ready ? "READY_TO_ARM" : "OBSERVING", { activePlan, abortReason: null });
    } else {
      setComboPhase("ARMED", { activePlan, armed: true });
    }
    if (runtimeConfig.comboAutoExecuteEnabled === true && runtimeState.comboStateMachine.armed === true) {
      runtimeState.comboStateMachine.activeExecutionPromise = executeArmedComboPlan(modelResult, gameState, activePlan);
    }
    return activePlan;
  }

  function buildActiveComboPlan(modelResult, gameState) {
    const combo = safeObject(modelResult && modelResult.comboOrchestrationState);
    const candidates = safeArray(modelResult && modelResult.candidateState && modelResult.candidateState.comboCandidates);
    const modelRecoveryPlan = clonePlain(combo.recoveryPlan || {});
    const recoveryDebtPlan = getRecoveryDebtPlan();
    const grimoire = safeObject(gameState && gameState.grimoireState);
    const planningSpellCount = safeNumber(grimoire.castHistory && grimoire.castHistory.totalSpellsCast, null);
    const prediction = safeObject(modelResult && modelResult.grimoireModel && modelResult.grimoireModel.predictedSpellOutcomes);
    const firstPrediction = prediction.nextFtHoFPrediction || {};
    const secondPrediction = prediction.secondFtHoFPrediction || {};
    const plan = {
      id: `combo-plan-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      createdAt: nowSeconds(),
      comboScore: safeNumber(combo.comboScore, 0),
      comboTier: safeString(combo.comboTier, "none"),
      activeBuffSnapshot: {
        signature: captureActiveBuffSignature(),
        buffs: clonePlain(combo.activeBuffSummary || [])
      },
      steps: [],
      recoveryPlan: {},
      reason: null,
      abortReason: null
    };
    if (hasRecoveryDebt()) {
      if (!hasRecoveryWork(recoveryDebtPlan)) return null;
      plan.recoveryPlan = recoveryDebtPlan;
      plan.reason = "recovery_debt_pending";
      plan.steps.push(buildComboStep("recovery", "RECOVERY", "combo_recovery", withRecoveryReason(recoveryDebtPlan, "recovery_debt_pending"), true, null));
      return plan;
    }
    let sellStepIncluded = false;
    const fthofCandidate = findExecutableComboCandidate(candidates, "cast_spell", "combo:cast:fthof");
    if (fthofCandidate && combo.fthofPlan && combo.fthofPlan.shouldCastNow === true) {
      const firstTarget = Object.assign({}, fthofCandidate.target, {
        predictedOutcome: fthofCandidate.target && fthofCandidate.target.predictedOutcome || prediction.nextFtHoF || firstPrediction.outcome || null,
        predictedBackfire: fthofCandidate.target && fthofCandidate.target.predictedBackfire === true || prediction.nextFtHoFBackfire === true || firstPrediction.backfire === true,
        predictionConfidence: fthofCandidate.target && fthofCandidate.target.predictionConfidence || prediction.confidence || "unknown",
        clickSpawnedShimmerAfterCast: true,
        shimmerTimeoutMs: runtimeConfig.comboDecisionIntervalMs * 8
      });
      const firstStep = buildComboStep("first-fthof", "CASTING_FTHOF", "cast_spell", firstTarget, true, fthofCandidate);
      applyFtHoFStepExpectations(firstStep, {
        expectedSpellCountBeforeCast: planningSpellCount,
        expectedOutcome: firstTarget.predictedOutcome,
        expectedBackfire: firstTarget.predictedBackfire === true,
        expectedPredictionConfidence: firstTarget.predictionConfidence,
        plannedPredictionOffset: 0
      });
      plan.steps.push(firstStep);
      plan.steps.push(buildComboStep("click-first-fthof-shimmer", "CLICKING_FTHOF_SHIMMER", "click_fthof_shimmer", { afterStepId: "first-fthof" }, true, null));
    }
    const towerCandidate = findExecutableComboCandidate(candidates, "sell_wizard_towers_for_dualcast", "combo:sell-wizard-towers-for-dualcast");
    if (towerCandidate) {
      plan.steps.push(buildComboStep("dualcast-tower-sell", "DUALCAST_TOWER_SELL", "sell_wizard_towers_for_dualcast", towerCandidate.target, true, towerCandidate));
      sellStepIncluded = true;
      const secondTarget = {
        spellKey: "forceTheHandOfFate",
        spellGameKey: "hand of fate",
        spellDisplayName: "Force the Hand of Fate",
        predictedOutcome: prediction.secondFtHoF || secondPrediction.outcome || null,
        predictedBackfire: prediction.secondFtHoFBackfire === true || secondPrediction.backfire === true,
        predictionConfidence: prediction.confidence || "unknown",
        magicCost: safeNumber(combo.towerDualCastPlan && combo.towerDualCastPlan.secondCastCostAfterSell, null),
        clickSpawnedShimmerAfterCast: true,
        shimmerTimeoutMs: runtimeConfig.comboDecisionIntervalMs * 8
      };
      const secondStep = buildComboStep("second-fthof", "CASTING_SECOND_FTHOF", "cast_spell", secondTarget, true, null);
      applyFtHoFStepExpectations(secondStep, {
        expectedSpellCountBeforeCast: planningSpellCount == null ? null : planningSpellCount + 1,
        expectedOutcome: secondTarget.predictedOutcome,
        expectedBackfire: secondTarget.predictedBackfire === true,
        expectedPredictionConfidence: secondTarget.predictionConfidence,
        plannedPredictionOffset: 1
      });
      plan.steps.push(secondStep);
      plan.steps.push(buildComboStep("click-second-fthof-shimmer", "CLICKING_SECOND_FTHOF_SHIMMER", "click_fthof_shimmer", { afterStepId: "second-fthof" }, true, null));
    }
    const clickCandidate = findExecutableComboCandidate(candidates, "high_frequency_click_burst", "combo:high-frequency-click-burst");
    const godzamokCandidate = findExecutableComboCandidate(candidates, "sell_buildings_for_godzamok", "combo:godzamok:sell-plan");
    const clickWindowExists = clickCandidate && safeNumber(clickCandidate.target && clickCandidate.target.durationSeconds, 0) > 0;
    if (godzamokCandidate && clickWindowExists) {
      plan.steps.push(buildComboStep("godzamok-sell", "GODZAMOK_SELL", "sell_buildings_for_godzamok", Object.assign({}, godzamokCandidate.target, { startClickBurst: false }), false, godzamokCandidate));
      sellStepIncluded = true;
    }
    if (clickCandidate) {
      plan.steps.push(buildComboStep("click-burst", "CLICK_BURST", "high_frequency_click_burst", clickCandidate.target, true, clickCandidate));
    }
    if (sellStepIncluded && hasRecoveryWork(modelRecoveryPlan)) {
      plan.recoveryPlan = modelRecoveryPlan;
      plan.steps.push(buildComboStep("recovery", "RECOVERY", "combo_recovery", withRecoveryReason(modelRecoveryPlan, "after_planned_sell_steps"), true, null));
    }
    if (!plan.steps.length) return null;
    plan.reason = plan.reason || "combo_actions_available";
    return plan;
  }

  function applyFtHoFStepExpectations(step, expectations) {
    Object.assign(step, expectations || {});
    step.target = Object.assign({}, step.target || {}, {
      expectedSpellCountBeforeCast: step.expectedSpellCountBeforeCast,
      expectedOutcome: step.expectedOutcome,
      expectedBackfire: step.expectedBackfire,
      expectedPredictionConfidence: step.expectedPredictionConfidence,
      plannedPredictionOffset: step.plannedPredictionOffset
    });
    return step;
  }

  function buildComboStep(id, phase, action, target, required, candidate) {
    return {
      id,
      phase,
      action,
      target: clonePlain(target || {}),
      required: required === true,
      status: "pending",
      startedAt: null,
      completedAt: null,
      result: null,
      blockedReason: null,
      candidate: candidate ? clonePlain(candidate) : null
    };
  }

  function findExecutableComboCandidate(candidates, action, id) {
    return safeArray(candidates).find((candidate) => candidate && candidate.action === action && (!id || candidate.id === id) && candidate.executable !== false && !candidate.blockedReason);
  }

  function hasRecoveryWork(plan) {
    return Boolean(plan && (safeArray(plan.rebuildBuildings).length || plan.restoreWizardTowers || plan.stopClicker === true));
  }

  function hasRecoveryDebtWork(plan) {
    return Boolean(plan && (safeArray(plan.rebuildBuildings).length || plan.restoreWizardTowers));
  }

  function hasRecoveryDebt() {
    return hasRecoveryDebtWork(runtimeState.comboRecoveryPlan) || hasUnrecoveredComboSellLedger();
  }

  function getRecoveryDebtPlan() {
    if (hasRecoveryDebtWork(runtimeState.comboRecoveryPlan)) return clonePlain(runtimeState.comboRecoveryPlan);
    if (!hasUnrecoveredComboSellLedger()) return null;
    const activeRecoveryPlan = runtimeState.comboStateMachine.activePlan && runtimeState.comboStateMachine.activePlan.recoveryPlan;
    return hasRecoveryWork(activeRecoveryPlan) ? clonePlain(activeRecoveryPlan) : null;
  }

  function hasUnrecoveredComboSellLedger() {
    for (let index = runtimeState.comboLedger.length - 1; index >= 0; index -= 1) {
      const entry = runtimeState.comboLedger[index];
      if (!entry || !entry.execution || entry.execution.ok !== true) continue;
      if (entry.action === "combo_recovery") return false;
      if (entry.action === "sell_buildings_for_godzamok" || entry.action === "sell_wizard_towers_for_dualcast") return true;
    }
    return false;
  }

  function withRecoveryReason(plan, reason) {
    return Object.assign({}, clonePlain(plan || {}), { reason });
  }

  function classifyActiveComboPlan(plan) {
    const steps = safeArray(plan && plan.steps);
    if (!plan) return "no_active_plan";
    if (!steps.length) return "observe_only_plan";
    if (safeString(plan.reason, "") === "recovery_debt_pending" || steps.every((step) => step && step.action === "combo_recovery")) return "recovery_debt_plan";
    return "executable_combo_plan";
  }

  function isRecoveryDebtPlan(plan) {
    return classifyActiveComboPlan(plan) === "recovery_debt_plan";
  }

  async function executeArmedComboPlan(modelResult, gameState, activePlan) {
    if (runtimeConfig.comboAutoExecuteEnabled !== true || runtimeState.comboStateMachine.armed !== true) return null;
    const plan = activePlan || runtimeState.comboStateMachine.activePlan || buildActiveComboPlan(modelResult, gameState);
    if (!plan || !safeArray(plan.steps).length) return null;
    runtimeState.comboStateMachine.activePlan = plan;
    for (const step of plan.steps) {
      if (step.status !== "pending") continue;
      const stepAction = safeString(step && step.action, "");
      const expectedBuffSignature = plan.activeBuffSnapshot && plan.activeBuffSnapshot.signature;
      const currentBuffSignature = captureActiveBuffSignature();
      if (runtimeConfig.comboAbortOnUnexpectedBuffChange === true && stepAction !== "click_fthof_shimmer" && plan.activeBuffSnapshot && expectedBuffSignature !== currentBuffSignature) {
        RuntimeLogger.warn("combo_guard", { message: "Unexpected buff change before combo step", blockedReason: "unexpected_buff_change", result: { stepAction, expectedBuffSignature, currentBuffSignature } });
        await abortCombo("unexpected_buff_change");
        return { ok: false, blockedReason: "unexpected_buff_change", stepAction, expectedBuffSignature, currentBuffSignature };
      }
      if (runtimeConfig.comboAbortOnPredictionMismatch === true && (step.phase === "CASTING_FTHOF" || step.phase === "CASTING_SECOND_FTHOF")) {
        const preflight = validateFtHoFStepBeforeCast(step);
        recordFtHoFPrecastValidation(step, preflight);
        if (!preflight.ok) {
          step.status = "failed";
          step.blockedReason = preflight.blockedReason;
          step.result = { ok: false, blockedReason: preflight.blockedReason, preflight: serializeFtHoFPrecastValidation(preflight) };
          await abortCombo(preflight.blockedReason);
          return { ok: false, blockedReason: preflight.blockedReason, preflight: serializeFtHoFPrecastValidation(preflight) };
        }
      }
      setComboPhase(step.phase, { armed: true, activePlan: plan });
      step.status = "running";
      step.startedAt = nowSeconds();
      const result = await executeComboPlanStep(step, gameState, modelResult);
      step.result = clonePlain(result);
      step.completedAt = nowSeconds();
      if (result && result.ok) {
        step.status = "complete";
      } else if (step.required === true) {
        step.status = "failed";
        step.blockedReason = result && result.blockedReason || "combo_step_failed";
        await abortCombo(step.blockedReason);
        return result;
      } else {
        step.status = "skipped";
        step.blockedReason = result && result.blockedReason || "optional_step_skipped";
      }
    }
    setComboPhase("COMPLETE", { armed: false, activePlan: plan, abortReason: null });
    return { ok: true, plan };
  }

  async function executeComboPlanStep(step, gameState, modelResult) {
    if (step.action === "click_fthof_shimmer") {
      const prior = safeArray(runtimeState.comboStateMachine.activePlan && runtimeState.comboStateMachine.activePlan.steps).find((item) => item.id === step.target.afterStepId);
      if (prior && prior.result && prior.result.clickedShimmer) return { ok: true, message: "FtHoF shimmer already clicked by cast step", clickedShimmer: prior.result.clickedShimmer };
      return { ok: false, blockedReason: "fthof_shimmer_not_found", message: "FtHoF shimmer click was not verified" };
    }
    const candidate = step.candidate || { id: `combo-step:${step.id}`, action: step.action, target: step.target, confidence: "exact", executable: true, riskFlags: [] };
    candidate.target = Object.assign({}, step.target || {}, {
      expectedSpellCountBeforeCast: step.expectedSpellCountBeforeCast,
      expectedOutcome: step.expectedOutcome,
      expectedBackfire: step.expectedBackfire,
      expectedPredictionConfidence: step.expectedPredictionConfidence,
      plannedPredictionOffset: step.plannedPredictionOffset
    });
    return ActionExecutor.execute(candidate, gameState, modelResult, Object.assign({}, runtimeConfig, { __runtimeSource: "auto_loop" }));
  }

  function validateFtHoFStepBeforeCast(step) {
    const recapturedGameState = captureGameStateV2();
    const debug = buildFtHoFDebugPrediction(recapturedGameState);
    const expectedSpellCount = safeNumber(step.expectedSpellCountBeforeCast, null);
    const currentSpellCount = safeNumber(debug && debug.totalSpellCount, null);
    const expectedOutcome = safeString(step.expectedOutcome || step.target && (step.target.expectedOutcome || step.target.predictedOutcome), null);
    const expectedBackfire = (Object.prototype.hasOwnProperty.call(step, "expectedBackfire") ? step.expectedBackfire : step.target && (step.target.expectedBackfire || step.target.predictedBackfire)) === true;
    const expectedPredictionConfidence = safeString(step.expectedPredictionConfidence || step.target && (step.target.expectedPredictionConfidence || step.target.predictionConfidence), "unknown");
    const recapturedPrediction = debug && debug.prediction ? debug.prediction : {};
    const recapturedNext = recapturedPrediction && recapturedPrediction.next || debug && debug.next || null;
    const recapturedConfidence = safeString(recapturedNext && recapturedNext.confidence || recapturedPrediction && recapturedPrediction.confidence, "unknown");
    const validation = {
      ok: true,
      blockedReason: null,
      stepId: safeString(step.id, null),
      phase: safeString(step.phase, null),
      planned: {
        expectedSpellCountBeforeCast: expectedSpellCount,
        expectedOutcome,
        expectedBackfire,
        expectedPredictionConfidence,
        plannedPredictionOffset: safeNumber(step.plannedPredictionOffset, null)
      },
      recaptured: {
        currentSpellCount,
        outcome: recapturedNext && recapturedNext.outcome || null,
        backfire: recapturedNext ? recapturedNext.backfire === true : null,
        predictionConfidence: recapturedConfidence,
        topLevelPredictionConfidence: safeString(recapturedPrediction && recapturedPrediction.confidence, "unknown"),
        next: clonePlain(recapturedNext),
        second: clonePlain(recapturedPrediction && recapturedPrediction.second || debug && debug.second || null),
        warnings: clonePlain(recapturedPrediction && recapturedPrediction.warnings || debug && debug.warnings || [])
      },
      recapturedSummary: summarizeState(recapturedGameState),
      recapturedGameState
    };

    if (expectedSpellCount == null || currentSpellCount == null || currentSpellCount !== expectedSpellCount) {
      validation.ok = false;
      validation.blockedReason = "fthof_prediction_stale";
    } else if (recapturedConfidence !== "exact") {
      validation.ok = false;
      validation.blockedReason = "prediction_confidence_too_low_before_cast";
    } else if (!recapturedNext || expectedOutcome && safeString(recapturedNext.outcome, "") !== expectedOutcome || (recapturedNext.backfire === true) !== expectedBackfire) {
      validation.ok = false;
      validation.blockedReason = "prediction_mismatch_before_cast";
    }
    return validation;
  }

  function serializeFtHoFPrecastValidation(validation) {
    if (!validation) return null;
    return {
      ok: validation.ok === true,
      blockedReason: validation.blockedReason || null,
      stepId: validation.stepId || null,
      phase: validation.phase || null,
      planned: clonePlain(validation.planned),
      recaptured: clonePlain(validation.recaptured)
    };
  }

  function recordFtHoFPrecastValidation(step, validation) {
    const details = serializeFtHoFPrecastValidation(validation);
    const message = validation && validation.ok
      ? "FtHoF pre-cast validation matched recaptured prediction.next"
      : validation && validation.blockedReason === "fthof_prediction_stale"
        ? "FtHoF cast blocked because prediction state is stale"
        : "FtHoF pre-cast validation blocked before casting";
    const payload = {
      action: "cast_spell",
      candidateId: `combo-step:${safeString(step && step.id, "unknown")}:preflight`,
      message,
      blockedReason: validation && validation.blockedReason || null,
      result: details
    };
    if (validation && validation.ok) RuntimeLogger.info("combo_preflight", payload);
    else RuntimeLogger.warn("combo_preflight", payload);

    const candidate = {
      id: payload.candidateId,
      action: "cast_spell",
      target: step && step.target ? step.target : {},
      confidence: details && details.planned && details.planned.expectedPredictionConfidence || "unknown",
      executable: validation && validation.ok === true,
      blockedReason: validation && validation.blockedReason || null,
      riskFlags: []
    };
    const executionResult = {
      ok: validation && validation.ok === true,
      dryRun: Boolean(runtimeConfig.dryRun),
      action: "cast_spell",
      candidateId: payload.candidateId,
      target: candidate.target,
      method: "precast_validation",
      beforeSnapshotSummary: validation && validation.recapturedSummary || null,
      afterSnapshotSummary: null,
      message,
      blockedReason: validation && validation.blockedReason || null,
      error: null
    };
    const entry = buildActionLedgerEntry("auto_loop", candidate, validation && validation.recapturedGameState || runtimeState.lastGameState, runtimeState.lastModelResult, executionResult, runtimeState.lastDecisionAudit);
    entry.ftHoFPrecastValidation = details;
    appendActionLedgerEntry(entry);
  }

  function armCombo() {
    const plan = runtimeState.comboStateMachine.activePlan && runtimeState.comboStateMachine.activePlan.steps ? runtimeState.comboStateMachine.activePlan : runComboPlannerOnce();
    if (!plan) return { ok: false, blockedReason: "no_combo_action_available" };
    if (!isRecoveryDebtPlan(plan) && safeNumber(plan.comboScore, 0) < safeNumber(runtimeConfig.comboMinimumScoreToArm, 250)) {
      setComboPhase("OBSERVING", { armed: false, activePlan: plan });
      return { ok: false, blockedReason: "combo_score_below_arm_threshold", comboScore: plan.comboScore };
    }
    setComboPhase("ARMED", { armed: true, activePlan: plan, abortReason: null });
    return getComboStatus();
  }

  function disarmCombo() {
    runtimeState.comboStateMachine.armed = false;
    if (runtimeState.comboStateMachine.phase !== "RECOVERY") setComboPhase("OBSERVING", { armed: false });
    else renderPanel();
    return getComboStatus();
  }

  async function abortCombo(reason) {
    const abortReason = safeString(reason, "manual abort");
    stopHighFrequencyClickBurst("combo_abort");
    setComboPhase("ABORTED", { armed: false, abortReason });
    if (hasRecoveryWork(runtimeState.comboRecoveryPlan)) {
      setComboPhase("RECOVERY", { armed: false, abortReason });
      await executeComboRecoveryPlan(runtimeState.comboRecoveryPlan, runtimeConfig);
    } else if (hasRecoveryDebt() && hasRecoveryWork(runtimeState.comboStateMachine.activePlan && runtimeState.comboStateMachine.activePlan.recoveryPlan)) {
      setComboPhase("RECOVERY", { armed: false, abortReason });
      await executeComboRecoveryPlan(runtimeState.comboStateMachine.activePlan.recoveryPlan, runtimeConfig);
    }
    return getComboStatus();
  }

  function getActiveComboPlan() {
    return clonePlain(runtimeState.comboStateMachine.activePlan);
  }

  function exportActiveComboPlanJSON() {
    return JSON.stringify(getActiveComboPlan(), null, 2);
  }

  function getComboStatus() {
    const activePlan = runtimeState.comboStateMachine.activePlan || null;
    const currentStep = safeArray(activePlan && activePlan.steps).find((step) => step.status === "running") || null;
    const nextStep = safeArray(activePlan && activePlan.steps).find((step) => step.status === "pending") || null;
    const recoveryDebtPending = hasRecoveryDebt();
    const activeBuffDiagnostics = buildActiveBuffDiagnostics(runtimeState.lastGameState);
    const safeFtHoFReadiness = runtimeState.lastSafeFtHoFReadiness || buildSafeFtHoFReadinessFromSnapshot(buildPanelSnapshot(runtimeState.lastGameState, runtimeState.lastModelResult));
    const fthofPredictionDiagnostics = buildFtHoFStatusDiagnostics(runtimeState.lastGameState, runtimeState.lastFtHoFCheck);
    return {
      phase: runtimeState.comboStateMachine.phase,
      armed: runtimeState.comboStateMachine.armed,
      activePlan: clonePlain(activePlan),
      activePlanId: activePlan && activePlan.id || null,
      activePlanType: classifyActiveComboPlan(activePlan),
      currentStep: currentStep ? clonePlain(currentStep) : null,
      nextStep: nextStep ? clonePlain(nextStep) : null,
      abortReason: runtimeState.comboStateMachine.abortReason,
      startedAt: runtimeState.comboStateMachine.startedAt,
      updatedAt: runtimeState.comboStateMachine.updatedAt,
      clickBurst: {
        timerActive: Boolean(runtimeState.comboClickBurstTimerId),
        endsAt: runtimeState.comboClickBurstEndsAt,
        clickCount: runtimeState.comboClickBurstClickCount,
        reason: runtimeState.comboClickBurstReason
      },
      recoveryPending: recoveryDebtPending,
      recoveryDebtPending,
      activeBuffDiagnostics: {
        rawActiveBuffNames: clonePlain(activeBuffDiagnostics.rawActiveBuffNames),
        usefulCpsBuff: activeBuffDiagnostics.usefulCpsBuff,
        usefulCpsBuffNames: clonePlain(activeBuffDiagnostics.usefulCpsBuffNames)
      },
      safeFtHoFReadiness: clonePlain(safeFtHoFReadiness),
      safeFtHoFBlockedReason: safeFtHoFReadiness && safeFtHoFReadiness.ready ? null : safeFtHoFReadiness && safeFtHoFReadiness.reason || null,
      predictedFtHoFOutcome: fthofPredictionDiagnostics.predictedFtHoFOutcome,
      predictionConfidence: fthofPredictionDiagnostics.predictionConfidence,
      predictionReason: fthofPredictionDiagnostics.predictionReason,
      fthofPredictionDiagnostics
    };
  }

  function buildFtHoFStatusDiagnostics(gameState, prediction) {
    const safePrediction = prediction || {};
    const grimoire = safeObject(gameState && gameState.grimoireState);
    const season = safeObject(gameState && gameState.seasonState);
    const buffs = safeArray(gameState && gameState.buffState && gameState.buffState.buffs);
    const activeBuffNames = safePrediction.activeBuffNames || buffs.map((buff) => safeString(buff && buff.name, "")).filter(Boolean);
    const freshness = getFtHoFPredictionFreshness(safePrediction, gameState);
    return {
      predictedFtHoFOutcome: safePrediction.predictedFtHoFOutcome || safePrediction.next && safePrediction.next.outcome || null,
      predictionConfidence: safeString(safePrediction.predictionConfidence || safePrediction.prediction && safePrediction.prediction.confidence, "unknown"),
      predictionReason: safeString(safePrediction.predictionReason || safePrediction.prediction && safePrediction.prediction.reason, null),
      seedUsedByPredictor: safePrediction.seed || null,
      gameSeedAtCapture: gameState && gameState.environmentState && (gameState.environmentState.seed || gameState.environmentState.saveSeed) || null,
      spellsCastTotalUsedByPredictor: safeNumber(safePrediction.spellsCastTotal != null ? safePrediction.spellsCastTotal : safePrediction.totalSpellCount, null),
      currentRealSpellsCastTotalAtCapture: safeNumber(safePrediction.currentRealSpellsCastTotalAtCapture != null ? safePrediction.currentRealSpellsCastTotalAtCapture : grimoire.castHistory && grimoire.castHistory.totalSpellsCast, null),
      liveSpellsCastTotalNow: getLiveFtHoFSpellCount(),
      spellName: safeString(safePrediction.spellName || grimoire.fthofSpellName, null),
      spellId: safeNumber(safePrediction.spellId != null ? safePrediction.spellId : grimoire.fthofSpellId, null),
      magic: safeNumber(safePrediction.magic != null ? safePrediction.magic : safePrediction.currentMagic != null ? safePrediction.currentMagic : grimoire.currentMagic, null),
      maxMagic: safeNumber(safePrediction.maxMagic != null ? safePrediction.maxMagic : grimoire.maxMagic, null),
      spellCost: safeNumber(safePrediction.spellCost != null ? safePrediction.spellCost : safePrediction.fthofCost != null ? safePrediction.fthofCost : grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null),
      failChance: safeNumber(safePrediction.failChance != null ? safePrediction.failChance : grimoire.fthofFailChance, null),
      season: safeString(safePrediction.currentSeason || season.currentSeason, null),
      buildingsOwned: safeNumber(safePrediction.buildingsOwned != null ? safePrediction.buildingsOwned : grimoire.buildingsOwned, null),
      buildingSpecialEligible: safeNumber(safePrediction.buildingsOwned != null ? safePrediction.buildingsOwned : grimoire.buildingsOwned, 0) >= 10,
      wizardTowerCount: safeNumber(safePrediction.wizardTowerCount != null ? safePrediction.wizardTowerCount : grimoire.wizardTowerCount, null),
      wizardTowerLevel: safeNumber(safePrediction.wizardTowerLevel != null ? safePrediction.wizardTowerLevel : grimoire.wizardTowerLevel, null),
      activeBuffNames: clonePlain(activeBuffNames),
      shimmerSummary: clonePlain(safePrediction.shimmerSummary || buildShimmerSummaryForDiagnostics(gameState)),
      dragonState: clonePlain(safePrediction.dragonState || gameState && gameState.dragonState || {}),
      randomTrace: clonePlain(safePrediction.randomTrace || safePrediction.prediction && safePrediction.prediction.randomTrace || []),
      branchTrace: clonePlain(safePrediction.branchTrace || safePrediction.prediction && safePrediction.prediction.branchTrace || []),
      captureTimestamp: safePrediction.captureTimestamp || gameState && gameState.environmentState && gameState.environmentState.currentTime || null,
      predictionFresh: freshness.fresh,
      staleReason: freshness.reason,
      runtimeAlgorithmCheck: clonePlain(safePrediction.runtimeAlgorithmCheck || grimoire.fthofRuntimeCheck || null)
    };
  }

  function getLiveFtHoFSpellCount() {
    const Game = getReadyGame();
    const minigame = Game && Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].minigame;
    if (!minigame) return null;
    return safeNumber(minigame.spellsCastTotal, safeNumber(minigame.spellsCast, null));
  }

  function getFtHoFPredictionFreshness(prediction, gameState) {
    if (!prediction || !gameState) return { fresh: false, reason: "missing_prediction_or_state" };
    const grimoire = safeObject(gameState.grimoireState);
    const environment = safeObject(gameState.environmentState);
    const season = safeObject(gameState.seasonState);
    const checks = [
      ["seed", prediction.seed, environment.seed || environment.saveSeed],
      ["spellsCastTotal", prediction.spellsCastTotal != null ? prediction.spellsCastTotal : prediction.totalSpellCount, grimoire.castHistory && grimoire.castHistory.totalSpellsCast],
      ["magic", prediction.magic != null ? prediction.magic : prediction.currentMagic, grimoire.currentMagic],
      ["maxMagic", prediction.maxMagic, grimoire.maxMagic],
      ["spellCost", prediction.spellCost != null ? prediction.spellCost : prediction.fthofCost, grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate],
      ["failChance", prediction.failChance, grimoire.fthofFailChance],
      ["season", prediction.currentSeason, season.currentSeason]
    ];
    const mismatch = checks.find(([field, predictedValue, stateValue]) => {
      if (predictedValue === null || predictedValue === undefined || stateValue === null || stateValue === undefined) return true;
      if (typeof predictedValue === "number" || typeof stateValue === "number") return Number(predictedValue) !== Number(stateValue);
      return String(predictedValue) !== String(stateValue);
    });
    if (mismatch) return { fresh: false, reason: `stale_${mismatch[0]}` };
    return { fresh: true, reason: "fresh" };
  }

  function startAutoLoop() {
    if (runtimeState.autoTimerId) return;
    runtimeConfig.autoEnabled = true;
    runtimeState.autoRunning = true;
    runtimeState.status = "auto";
    runtimeState.lastFullAutoTickAt = 0;
    runtimeState.autoTimerId = root.setInterval(autoLoopTick, getAutoLoopIntervalMs());
    renderPanel();
  }

  async function autoTick() {
    if (!runtimeConfig.autoEnabled || runtimeState.actionInFlight) return;
    runtimeState.actionInFlight = true;
    try {
      await executeFullAutoDecision();
    } finally {
      runtimeState.actionInFlight = false;
    }
  }

  async function autoLoopTick() {
    if (!runtimeConfig.autoEnabled || runtimeState.actionInFlight) return;
    pruneActionTimes();
    if (runtimeState.recentActionTimes.length >= runtimeConfig.maxActionsPerMinute) {
      RuntimeLogger.error("auto", { message: "Auto stopped because maxActionsPerMinute was exceeded", blockedReason: "rate_limit" });
      stopAutoLoop("rate_limit");
      return;
    }
    const now = Date.now();
    const fullModelDue = shouldRunFullAutoDecision(now);
    const canRunFastPurchase = !fullModelDue && runtimeConfig.fastPurchaseEnabled === true &&
      runtimeState.autoFastPurchaseQueue.length > 0 &&
      now - runtimeState.lastFastPurchaseAt >= getPurchaseCooldownMs();
    if (!fullModelDue && !canRunFastPurchase) return;
    runtimeState.actionInFlight = true;
    try {
      if (canRunFastPurchase) {
        const fastResult = await runFastPurchaseOnce();
        if (fastResult) processAutoExecutionResult(fastResult);
      } else {
        await executeFullAutoDecision();
      }
    } finally {
      runtimeState.actionInFlight = false;
    }
  }

  function getAutoLoopIntervalMs() {
    return Math.max(100, Math.min(safeNumber(runtimeConfig.actionCooldownMs, 300), safeNumber(runtimeConfig.decisionIntervalMs, 15000)));
  }

  function getPurchaseCooldownMs() {
    return Math.max(0, safeNumber(runtimeConfig.actionCooldownMs, 300));
  }

  function shouldRunFullAutoDecision(now) {
    if (!runtimeState.lastModelResult) return true;
    if (runtimeState.consecutiveExecutorErrors > 0) return true;
    return now - safeNumber(runtimeState.lastFullAutoTickAt, 0) >= Math.max(1000, safeNumber(runtimeConfig.decisionIntervalMs, 15000));
  }

  async function executeFullAutoDecision() {
    pruneActionTimes();
    if (runtimeState.recentActionTimes.length >= runtimeConfig.maxActionsPerMinute) {
      RuntimeLogger.error("auto", { message: "Auto stopped because maxActionsPerMinute was exceeded", blockedReason: "rate_limit" });
      stopAutoLoop("rate_limit");
      return null;
    }
    const result = await runOnce({ source: "auto_loop" });
    runtimeState.lastFullAutoTickAt = Date.now();
    updateFastPurchaseQueueFromFullResult(result);
    processAutoExecutionResult(result);
    return result;
  }

  async function runFastPurchaseOnce() {
    while (runtimeState.autoFastPurchaseQueue.length) {
      const queued = runtimeState.autoFastPurchaseQueue.shift();
      const candidate = refreshFastPurchaseCandidateForExecution(queued);
      if (!candidate) continue;
      const gameState = captureGameStateV2();
      const skipReason = getFastPurchaseSkipReason(candidate, gameState);
      if (skipReason) {
        logFastPurchaseSkip(candidate, skipReason);
        continue;
      }
      const executionResult = await ActionExecutor.execute(candidate, gameState, runtimeState.lastModelResult, Object.assign({}, runtimeConfig, { __runtimeSource: "auto_fast_purchase" }));
      runtimeState.lastExecutionResult = executionResult;
      runtimeState.lastFastPurchaseAt = Date.now();
      runtimeState.lastActionAt = runtimeState.lastFastPurchaseAt;
      renderPanelThrottled(gameState, runtimeState.lastModelResult);
      if (isNonFatalAutoBlockReason(executionResult && executionResult.blockedReason)) continue;
      return { gameState, modelResult: runtimeState.lastModelResult, executionResult };
    }
    return null;
  }

  function processAutoExecutionResult(result) {
    const executionResult = result && result.executionResult;
    if (shouldCountAutoAction(executionResult)) runtimeState.recentActionTimes.push(Date.now());
    if (isAutoActionFailure(executionResult)) runtimeState.consecutiveExecutorErrors += 1;
    else runtimeState.consecutiveExecutorErrors = 0;
    const maxFailures = Math.max(1, safeNumber(runtimeConfig.maxConsecutiveActionFailures, 3));
    if (runtimeState.consecutiveExecutorErrors >= maxFailures) {
      RuntimeLogger.error("auto", { message: `Auto stopped after ${maxFailures} consecutive action failures`, blockedReason: "executor_error_limit" });
      stopAutoLoop("executor_error_limit");
    }
  }

  function pruneActionTimes() {
    const cutoff = Date.now() - 60000;
    runtimeState.recentActionTimes = runtimeState.recentActionTimes.filter((time) => time >= cutoff);
  }

  function isAutoActionFailure(executionResult) {
    if (!executionResult) return false;
    if (executionResult.skipped === true) return false;
    if (isWaitAction(executionResult.action)) return false;
    if (executionResult.dryRun && executionResult.ok) return false;
    if (executionResult.error) return true;
    if (isNonFatalAutoBlockReason(executionResult.blockedReason)) return false;
    if (isPreflightBlockedReason(executionResult.blockedReason)) return true;
    return Boolean(executionResult.blockedReason);
  }

  function shouldCountAutoAction(executionResult) {
    if (!executionResult) return false;
    if (executionResult.skipped === true) return false;
    if (isWaitAction(executionResult.action)) return false;
    if (isNonFatalAutoBlockReason(executionResult.blockedReason)) return false;
    return true;
  }

  function isNonFatalAutoBlockReason(reason) {
    const normalizedReason = safeString(reason, "");
    return AUTO_NON_FATAL_BLOCK_REASONS.has(normalizedReason) ||
      AUTO_RECOVERABLE_PREFLIGHT_BLOCK_REASONS.has(normalizedReason);
  }

  function stopAutoLoop(reason) {
    if (runtimeState.autoTimerId) {
      root.clearInterval(runtimeState.autoTimerId);
      runtimeState.autoTimerId = null;
    }
    runtimeConfig.autoEnabled = false;
    runtimeState.autoRunning = false;
    runtimeState.actionInFlight = false;
    runtimeState.autoFastPurchaseQueue = [];
    runtimeState.status = "stopped";
    RuntimeLogger.info("auto", { message: `Auto loop stopped: ${reason || "stopped"}`, blockedReason: reason || null });
    renderPanel();
    return { ok: true, autoEnabled: false, reason: reason || "stopped" };
  }

  function stop() {
    const result = stopAutoLoop("runtime_stop");
    stopClicker("runtime_stop");
    stopHighFrequencyClickBurst("runtime_stop");
    renderPanel();
    return result;
  }

  function startGoldenCookieChannel() {
    runtimeConfig.goldenCookieChannelEnabled = true;
    if (runtimeState.goldenCookieTimerId) return;
    runtimeState.goldenCookieTimerId = root.setInterval(goldenCookieTick, runtimeConfig.goldenCookiePollIntervalMs);
    renderPanel();
  }

  function stopGoldenCookieChannel() {
    if (runtimeState.goldenCookieTimerId) {
      root.clearInterval(runtimeState.goldenCookieTimerId);
      runtimeState.goldenCookieTimerId = null;
    }
    runtimeConfig.goldenCookieChannelEnabled = false;
    renderPanel();
  }

  function toggleGoldenCookieChannel() {
    if (runtimeConfig.goldenCookieChannelEnabled) {
      stopGoldenCookieChannel();
      return false;
    }
    startGoldenCookieChannel();
    return true;
  }

  async function goldenCookieTick() {
    if (runtimeConfig.goldenCookieChannelEnabled === false) return null;
    const Game = getReadyGame();
    if (!Game) return null;
    if (!safeArray(Game.shimmers).length) return null;
    pruneGoldenCookieClickTimes();
    if (runtimeState.goldenCookieRecentClicks.length >= runtimeConfig.maxGoldenCookieClicksPerMinute) return null;
    const policyGameState = captureGameStateV2();
    const shimmers = findClickableShimmersForGoldenChannel(Game, runtimeConfig, policyGameState, runtimeState.lastModelResult);
    let lastResult = null;
    for (const shimmerEntry of shimmers) {
      if (runtimeState.goldenCookieRecentClicks.length >= runtimeConfig.maxGoldenCookieClicksPerMinute) break;
      const gameState = captureGameStateV2();
      const candidate = buildShimmerCandidateForGoldenChannel(shimmerEntry.shimmer, shimmerEntry.index);
      lastResult = await ActionExecutor.execute(candidate, gameState, null, Object.assign({}, runtimeConfig, { __runtimeSource: "golden_cookie_channel" }));
      if (lastResult && lastResult.ok && runtimeConfig.dryRun === false) runtimeState.goldenCookieRecentClicks.push(Date.now());
    }
    if (lastResult) renderPanelThrottled();
    return lastResult;
  }

  function findClickableShimmersForGoldenChannel(Game, config, gameState, modelResult) {
    return safeArray(Game.shimmers)
      .map((shimmer, index) => ({ shimmer, index, type: mapShimmerType(shimmer && shimmer.type) }))
      .filter((entry) => {
        const decision = evaluateShimmerPolicy(entry, gameState, modelResult, config);
        if (!decision.shouldClick && decision.reason === "held_for_combo_timing") {
          RuntimeLogger.info("golden_cookie_channel", { message: "held_for_combo_timing", result: { shimmerType: entry.type, reason: decision.reason } });
        }
        return decision.shouldClick;
      });
  }

  function shouldClickShimmerUnderPolicy(shimmerEntry, gameState, modelResult, config) {
    return evaluateShimmerPolicy(shimmerEntry, gameState, modelResult, config).shouldClick;
  }

  function evaluateShimmerPolicy(shimmerEntry, gameState, modelResult, config) {
    const type = shimmerEntry && shimmerEntry.type ? shimmerEntry.type : mapShimmerType(shimmerEntry && shimmerEntry.shimmer && shimmerEntry.shimmer.type);
    if (type === "reindeer") return { shouldClick: config.clickReindeer === true, reason: "reindeer_policy" };
    const comboArmed = runtimeState.comboStateMachine.armed === true || getPathSafe(gameState, ["comboOrchestrationState", "armed"]) === true;
    const comboPhase = runtimeState.comboStateMachine.phase || getPathSafe(gameState, ["comboOrchestrationState", "phase"]);
    const inComboSetup = comboArmed || ["READY_TO_ARM", "ARMED", "CASTING_FTHOF", "DUALCAST_TOWER_SELL", "CASTING_SECOND_FTHOF"].includes(comboPhase);
    if (!inComboSetup || config.goldenCookieHoldDuringComboSetup === false || config.goldenCookieComboPolicy !== "smart_combo_timing") {
      if (type === "golden_cookie") return { shouldClick: config.clickGoldenCookies === true, reason: "normal_policy" };
      if (type === "wrath_cookie") return { shouldClick: config.allowWrathCookieClick === true, reason: config.allowWrathCookieClick === true ? "wrath_allowed" : "wrath_cookie_blocked" };
      return { shouldClick: false, reason: "unsupported_shimmer_type" };
    }
    if (type === "wrath_cookie" && config.goldenCookieAllowWrathDuringCombo !== true) return { shouldClick: false, reason: "wrath_cookie_blocked" };
    const flags = getPathSafe(modelResult, ["comboOrchestrationState", "activeBuffFlags"]) || getPathSafe(gameState, ["comboOrchestrationState", "activeBuffFlags"]) || {};
    const activeBuffNames = safeArray(gameState && gameState.buffState && gameState.buffState.buffs).map((buff) => safeString(buff.name, ""));
    const keyBuffActive = flags.clickFrenzy === true || flags.dragonflight === true || flags.elderFrenzy === true || flags.godzamok === true ||
      activeBuffNames.some((name) => /click frenzy|dragonflight|elder frenzy|devastation|godzamok/i.test(name));
    if (keyBuffActive && type === "golden_cookie") return { shouldClick: config.clickGoldenCookies === true, reason: "key_combo_buff_active" };
    if (comboArmed && type === "golden_cookie") return { shouldClick: false, reason: "held_for_combo_timing" };
    if (type === "golden_cookie") return { shouldClick: config.clickGoldenCookies === true, reason: "combo_policy_no_hold" };
    return { shouldClick: false, reason: "unsupported_shimmer_type" };
  }

  function buildShimmerCandidateForGoldenChannel(shimmer, index) {
    const mappedType = mapShimmerType(shimmer && shimmer.type);
    return {
      id: `golden_channel:shimmer:${index}`,
      action: "click_shimmer",
      target: {
        id: shimmer && shimmer.id != null ? shimmer.id : String(index),
        type: mappedType
      },
      confidence: "high",
      riskFlags: []
    };
  }

  function pruneGoldenCookieClickTimes() {
    const cutoff = Date.now() - 60000;
    runtimeState.goldenCookieRecentClicks = runtimeState.goldenCookieRecentClicks.filter((time) => time >= cutoff);
  }

  function buildCaptureCalibrationReport(gameState) {
    const warnings = safeArray(gameState && gameState.environmentState && gameState.environmentState.captureWarnings);
    const economy = safeObject(gameState && gameState.economyState);
    const buildingState = safeObject(gameState && gameState.buildingState);
    const upgradeState = safeObject(gameState && gameState.upgradeState);
    const shimmerState = safeObject(gameState && gameState.shimmerState);
    const buffState = safeObject(gameState && gameState.buffState);
    const activeBuffNames = safeArray(buffState.buffs).map((buff) => buff.name).filter(Boolean);
    let possibleBuffPollution = "none";
    if (activeBuffNames.length && economy.baseCps === economy.liveCps && !warnings.includes("baseCps_fallback_to_Game.cookiesPs")) possibleBuffPollution = "check_needed";
    if (safeNumber(economy.baseCps, 0) > 0 && safeNumber(economy.liveCps, 0) > safeNumber(economy.baseCps, 0) * 20) possibleBuffPollution = "large_live_base_gap";
    const problems = [];
    if (safeArray(buildingState.buildingCounts).length !== BUILDING_SLOT_COUNT) problems.push("building count array length is not 20");
    if (!Number.isFinite(Number(economy.cookies)) || !Number.isFinite(Number(economy.bank))) problems.push("cookies or bank is not numeric");
    const report = {
      generatedAt: nowSeconds(),
      captureError: gameState && gameState.environmentState ? gameState.environmentState.captureError : "missing_environment_state",
      captureWarnings: warnings,
      economy: {
        cookies: safeNumber(economy.cookies, null),
        bank: safeNumber(economy.bank, null),
        baseCps: safeNumber(economy.baseCps, null),
        liveCps: safeNumber(economy.liveCps, null),
        rawCps: safeNumber(economy.rawCps, null),
        liveToBaseRatio: safeNumber(economy.baseCps, 0) > 0 ? safeNumber(economy.liveCps, 0) / safeNumber(economy.baseCps, 1) : null,
        rawToBaseRatio: safeNumber(economy.baseCps, 0) > 0 ? safeNumber(economy.rawCps, 0) / safeNumber(economy.baseCps, 1) : null,
        possibleBuffPollution,
        activeBuffNames
      },
      buildings: {
        countLength: safeArray(buildingState.buildingCounts).length,
        priceLength: safeArray(buildingState.buildingPrices).length,
        levelLength: safeArray(buildingState.buildingLevels).length,
        nonzeroBuildings: safeArray(buildingState.buildingCounts).filter((count) => safeNumber(count, 0) > 0).length,
        topOwnedBuildings: safeArray(buildingState.buildingCounts)
          .map((count, buildingId) => ({ buildingId, count }))
          .filter((entry) => safeNumber(entry.count, 0) > 0)
          .sort((left, right) => right.count - left.count)
          .slice(0, 5)
      },
      upgrades: {
        ownedCount: safeArray(upgradeState.ownedUpgrades).length,
        storeCount: safeArray(upgradeState.storeUpgrades).length,
        affordableCount: safeArray(upgradeState.affordableStoreUpgrades).length,
        visibleButUnaffordableCount: safeArray(upgradeState.visibleButUnaffordableUpgrades).length,
        lockedKnownCount: safeArray(upgradeState.lockedKnownUpgrades).length,
        hasLockedKnownWarning: warnings.some((warning) => /lockedKnownUpgrades/.test(warning))
      },
      shimmers: {
        goldenCookiesOnScreen: safeNumber(shimmerState.goldenCookiesOnScreen, 0),
        wrathCookiesOnScreen: safeNumber(shimmerState.wrathCookiesOnScreen, 0),
        reindeerOnScreen: safeNumber(shimmerState.reindeerOnScreen, 0),
        shimmerCount: safeArray(shimmerState.shimmersOnScreen).length
      },
      minigames: {
        gardenUnlocked: Boolean(gameState && gameState.gardenState && gameState.gardenState.unlocked),
        stockMarketUnlocked: Boolean(gameState && gameState.stockMarketState && gameState.stockMarketState.unlocked),
        pantheonUnlocked: Boolean(gameState && gameState.pantheonState && gameState.pantheonState.unlocked),
        grimoireUnlocked: Boolean(gameState && gameState.grimoireState && gameState.grimoireState.unlocked)
      },
      safety: {
        dryRun: runtimeConfig.dryRun,
        autoEnabled: runtimeConfig.autoEnabled,
        autoPurchaseEnabled: runtimeConfig.autoPurchaseEnabled,
        autoGoldenCookieEnabled: runtimeConfig.autoGoldenCookieEnabled,
        autoSpellEnabled: runtimeConfig.autoSpellEnabled,
        autoGardenEnabled: runtimeConfig.autoGardenEnabled,
        autoStockMarketEnabled: runtimeConfig.autoStockMarketEnabled,
        autoDragonEnabled: runtimeConfig.autoDragonEnabled,
        allowGodzamokSell: runtimeConfig.allowGodzamokSell,
        allowBulkBuildingBuyExecution: runtimeConfig.allowBulkBuildingBuyExecution,
        allowSugarLumpSpend: runtimeConfig.allowSugarLumpSpend,
        allowAscension: runtimeConfig.allowAscension
      },
      verdict: "usable",
      problems
    };
    if (report.captureError) report.verdict = "capture_failed";
    else if (report.buildings.countLength !== BUILDING_SLOT_COUNT) report.verdict = "bad_building_capture";
    else if (!Number.isFinite(Number(economy.cookies)) || !Number.isFinite(Number(economy.bank))) report.verdict = "bad_economy_capture";
    else if (warnings.some((warning) => /baseCps_fallback|rawCps_/.test(warning))) report.verdict = "usable_with_warnings";
    return report;
  }

  function runCaptureCalibration() {
    const gameState = captureGameStateV2();
    const report = buildCaptureCalibrationReport(gameState);
    runtimeState.lastCaptureCalibrationReport = report;
    renderPanel(gameState, runtimeState.lastModelResult);
    return report;
  }

  function waitForGameReady() {
    const startedAt = Date.now();
    const intervalId = root.setInterval(() => {
      if (getReadyGame()) {
        root.clearInterval(intervalId);
        runtimeState.lastError = null;
        RuntimeLogger.info("readiness", { message: "Game.ready detected" });
        captureAndRender();
        if (runtimeConfig.goldenCookieChannelEnabled === true) startGoldenCookieChannel();
        return;
      }

      if (Date.now() - startedAt >= 30000) {
        root.clearInterval(intervalId);
        runtimeState.status = "error";
        runtimeConfig.autoEnabled = false;
        runtimeState.autoRunning = false;
        RuntimeLogger.error("readiness", {
          message: "Cookie Clicker Game object not ready after 30 seconds",
          error: "game_ready_timeout"
        });
        renderPanel();
      }
    }, 500);
  }

  function captureAndRender() {
    const gameState = captureGameStateV2();
    renderPanel(gameState, runtimeState.lastModelResult);
    return gameState;
  }

  function runModelOnly() {
    const gameState = captureGameStateV2();
    const mathModel = getMathModel();
    if (!mathModel || typeof mathModel.buildMathModel !== "function") {
      RuntimeLogger.error("model", { message: "CookieClickerMathModelV2 is not available", error: "math_model_missing" });
      renderPanel(gameState, null);
      return null;
    }
    const modelResult = mathModel.buildMathModel(gameState, buildMathModelOptions(gameState));
    runtimeState.lastModelResult = modelResult;
    runtimeState.lastComboOrchestrationState = modelResult.comboOrchestrationState || null;
    runtimeState.lastDecisionAudit = buildDecisionAudit(gameState, modelResult);
    renderPanel(gameState, modelResult);
    return modelResult;
  }

  function openTarget() {
    const candidate = runtimeState.lastModelResult && runtimeState.lastModelResult.bestCandidate;
    if (!candidate) {
      runtimeState.lastOpenResult = navResult(false, "openTarget", null, "not_available", "No bestCandidate target is available", "missing_candidate");
      renderPanel();
      return runtimeState.lastOpenResult;
    }
    if (candidate.action === "buy_building" && candidate.target && candidate.target.buildingId != null) {
      runtimeState.lastOpenResult = WebNavigator.openBuildingPanel(candidate.target.buildingId);
    } else if (candidate.action === "cast_spell") {
      runtimeState.lastOpenResult = WebNavigator.openWizardTowerMinigame();
    } else if (candidate.action === "sell_buildings_for_godzamok") {
      runtimeState.lastOpenResult = WebNavigator.openTempleMinigame();
    } else if (candidate.action === "harvest_garden_target") {
      runtimeState.lastOpenResult = WebNavigator.openFarmMinigame();
    } else if (candidate.action === "take_stock_market_loan") {
      runtimeState.lastOpenResult = WebNavigator.openBankMinigame();
    } else if (candidate.action === "switch_dragon_aura") {
      runtimeState.lastOpenResult = WebNavigator.openDragonMenu();
    } else {
      runtimeState.lastOpenResult = navResult(false, "openTarget", candidate.target || null, "not_available", "Target has no navigable panel", "unsupported_target");
    }
    RuntimeLogger.info("navigator", { message: runtimeState.lastOpenResult.message, result: runtimeState.lastOpenResult, error: runtimeState.lastOpenResult.error });
    renderPanel();
    return runtimeState.lastOpenResult;
  }

  function applySafeMode() {
    if (runtimeState.autoTimerId) {
      root.clearInterval(runtimeState.autoTimerId);
      runtimeState.autoTimerId = null;
    }
    runtimeConfig.dryRun = true;
    runtimeConfig.autoEnabled = false;
    runtimeConfig.autoSpellEnabled = false;
    runtimeConfig.comboAutomationEnabled = false;
    runtimeConfig.comboAutoExecuteEnabled = false;
    runtimeConfig.allowFtHoFCast = false;
    runtimeConfig.allowFtHoFDualCast = false;
    runtimeConfig.allowWizardTowerSellForDualCast = false;
    runtimeConfig.allowGodzamokSell = false;
    runtimeConfig.allowComboBuildingQuantityActions = false;
    runtimeConfig.allowHighFrequencyClickBurst = false;
    runtimeConfig.allowBulkBuildingBuyExecution = false;
    runtimeConfig.allowSugarLumpSpend = false;
    runtimeConfig.allowAscension = false;
    runtimeState.autoRunning = false;
    runtimeState.actionInFlight = false;
    runtimeState.status = "stopped";
    stopClicker("safe_mode");
    stopHighFrequencyClickBurst("safe_mode");
    RuntimeLogger.warn("safe_mode", { message: "Safe Mode enabled: dryRun=true and risky runtime flags disabled" });
    renderPanel();
    return { ok: true, dryRun: runtimeConfig.dryRun, message: "Safe Mode enabled" };
  }

  function setupFtHoFOnlyMode() {
    runtimeConfig.dryRun = true;
    runtimeConfig.comboAutomationEnabled = true;
    runtimeConfig.comboPlanningEnabled = true;
    runtimeConfig.comboManualArmRequired = true;
    runtimeConfig.comboAutoExecuteEnabled = false;
    runtimeConfig.autoSpellEnabled = true;
    runtimeConfig.allowFtHoFCast = true;
    runtimeConfig.allowFtHoFDualCast = false;
    runtimeConfig.allowWizardTowerSellForDualCast = false;
    runtimeConfig.allowGodzamokSell = false;
    runtimeConfig.allowComboBuildingQuantityActions = false;
    runtimeConfig.allowHighFrequencyClickBurst = false;
    runtimeConfig.comboAllowPartialRecovery = false;
    runtimeConfig.goldenCookieHoldDuringComboSetup = true;
    runtimeConfig.goldenCookieAllowWrathDuringCombo = false;
    runtimeConfig.allowWrathCookieClick = false;
    RuntimeLogger.info("safe_fthof", { message: "FtHoF-only mode configured; dryRun remains true until explicitly toggled off" });
    renderPanel();
    return { ok: true, dryRun: runtimeConfig.dryRun, allowFtHoFCast: runtimeConfig.allowFtHoFCast };
  }

  function checkFtHoFForPanel() {
    const gameState = captureGameStateV2();
    const result = buildFtHoFDebugPrediction(gameState);
    runtimeState.lastFtHoFCheck = result;
    runtimeState.lastSafeFtHoFReadiness = buildSafeFtHoFReadiness(gameState, result, runtimeState.comboStateMachine.activePlan);
    RuntimeLogger.info("safe_fthof", buildFtHoFCheckLogPayload(result, gameState));
    renderPanel(gameState, runtimeState.lastModelResult);
    return result;
  }

  function buildFtHoFCheckLogPayload(result, gameState) {
    const confidence = safeString(result && (result.predictionConfidence || result.prediction && result.prediction.confidence), "unknown");
    return {
      message: result && result.ok ? "FtHoF prediction refreshed" : "FtHoF prediction blocked",
      blockedReason: result && result.blockedReason || null,
      seed: result && result.seed || null,
      spellsCastTotal: result && result.spellsCastTotal,
      predictedNextOutcome: result && result.next && result.next.outcome || null,
      predictedSecondOutcome: result && result.second && result.second.outcome || null,
      confidence,
      reason: result && (result.predictionReason || result.prediction && result.prediction.reason) || null,
      keyContextFlags: {
        season: result && result.currentSeason || null,
        magic: result && result.currentMagic,
        maxMagic: result && result.maxMagic,
        spellCost: result && result.spellCost,
        failChance: result && result.failChance,
        buildingsOwned: result && result.buildingsOwned,
        buildingSpecialEligible: safeNumber(result && result.buildingsOwned, 0) >= 10,
        activeBuffNames: clonePlain(result && result.activeBuffNames || []),
        shimmers: clonePlain(result && result.shimmerSummary || buildShimmerSummaryForDiagnostics(gameState)),
        runtimeAlgorithmVerified: Boolean(result && result.runtimeAlgorithmCheck && result.runtimeAlgorithmCheck.verified)
      },
      branchTrace: clonePlain(result && result.branchTrace || []),
      result
    };
  }

  function checkBuffsForPanel() {
    const gameState = captureGameStateV2();
    const diagnostics = buildActiveBuffDiagnostics(gameState);
    const result = {
      ok: true,
      usefulCpsBuffActive: diagnostics.usefulCpsBuff,
      usefulCpsBuff: diagnostics.usefulCpsBuff,
      usefulCpsBuffNames: diagnostics.usefulCpsBuffNames,
      rawActiveBuffNames: diagnostics.rawActiveBuffNames,
      usefulBuffs: diagnostics.usefulCpsBuffNames,
      buffs: diagnostics.rawActiveBuffs.map((buff) => ({
        name: safeString(buff && buff.name, "unknown"),
        remainingTime: safeNumber(buff && buff.remainingTime, null),
        type: safeString(buff && buff.type, null)
      }))
    };
    runtimeState.lastBuffCheck = result;
    runtimeState.lastSafeFtHoFReadiness = buildSafeFtHoFReadiness(gameState, runtimeState.lastFtHoFCheck, runtimeState.comboStateMachine.activePlan);
    logUsefulCpsBuffDiagnostics("check_buffs", diagnostics);
    renderPanel(gameState, runtimeState.lastModelResult);
    return result;
  }

  async function clickGoldenCookiesOnceAndRefresh() {
    const Game = getReadyGame();
    if (!Game) return recordPanelBlocked("golden_cookie_channel", "game_not_ready", "Game is not ready");
    pruneGoldenCookieClickTimes();
    const policyGameState = captureGameStateV2();
    const shimmers = findClickableShimmersForGoldenChannel(Game, runtimeConfig, policyGameState, runtimeState.lastModelResult);
    let clicked = 0;
    let lastResult = null;
    for (const shimmerEntry of shimmers) {
      const type = mapShimmerType(shimmerEntry && shimmerEntry.shimmer && shimmerEntry.shimmer.type);
      if (type === "wrath_cookie" && runtimeConfig.allowWrathCookieClick !== true && runtimeConfig.goldenCookieAllowWrathDuringCombo !== true) continue;
      const gameState = captureGameStateV2();
      const candidate = buildShimmerCandidateForGoldenChannel(shimmerEntry.shimmer, shimmerEntry.index);
      lastResult = await ActionExecutor.execute(candidate, gameState, null, Object.assign({}, runtimeConfig, { __runtimeSource: "golden_cookie_channel" }));
      if (lastResult && lastResult.ok) clicked += 1;
      if (lastResult && lastResult.ok && runtimeConfig.dryRun === false) runtimeState.goldenCookieRecentClicks.push(Date.now());
    }
    const refreshed = captureGameStateV2();
    const result = { ok: true, clicked, considered: shimmers.length, lastResult };
    RuntimeLogger.info("golden_cookie_channel", { message: "Click GC + Refresh completed", result });
    renderPanel(refreshed, runtimeState.lastModelResult);
    return result;
  }

  function planSafeFtHoF() {
    const gameState = captureGameStateV2();
    const prediction = buildFtHoFDebugPrediction(gameState);
    runtimeState.lastFtHoFCheck = prediction;
    const readiness = buildSafeFtHoFReadiness(gameState, prediction, null);
    runtimeState.lastSafeFtHoFReadiness = readiness;
    if (!readiness.ready) {
      setComboPhase("OBSERVING", { armed: false, activePlan: null, abortReason: readiness.reason });
      RuntimeLogger.warn("safe_fthof", { message: "Safe FtHoF plan blocked", blockedReason: readiness.reason, result: readiness });
      return { ok: false, blockedReason: readiness.reason, readiness };
    }
    const grimoire = safeObject(gameState && gameState.grimoireState);
    const next = prediction.next || {};
    const confidence = safeString(next.confidence || prediction.prediction && prediction.prediction.confidence, "unknown");
    const target = {
      spellKey: "forceTheHandOfFate",
      spellGameKey: "hand of fate",
      spellDisplayName: "Force the Hand of Fate",
      predictedOutcome: safeString(next.outcome, null),
      predictedBackfire: next.backfire === true,
      predictionConfidence: confidence,
      magicCost: safeNumber(grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null),
      clickSpawnedShimmerAfterCast: true,
      shimmerTimeoutMs: runtimeConfig.comboDecisionIntervalMs * 8
    };
    const castStep = buildComboStep("safe-fthof", "CASTING_FTHOF", "cast_spell", target, true, null);
    applyFtHoFStepExpectations(castStep, {
      expectedSpellCountBeforeCast: safeNumber(prediction.totalSpellCount, null),
      expectedOutcome: target.predictedOutcome,
      expectedBackfire: target.predictedBackfire === true,
      expectedPredictionConfidence: confidence,
      plannedPredictionOffset: 0
    });
    const plan = {
      id: `safe-fthof-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      createdAt: nowSeconds(),
      comboScore: 0,
      comboTier: "safe_fthof",
      activeBuffSnapshot: {
        signature: captureActiveBuffSignature(),
        buffs: clonePlain(readiness.usefulBuffs || [])
      },
      steps: [
        castStep,
        buildComboStep("click-safe-fthof-shimmer", "CLICKING_FTHOF_SHIMMER", "click_fthof_shimmer", { afterStepId: "safe-fthof" }, true, null)
      ],
      recoveryPlan: {},
      reason: "safe_fthof_only",
      abortReason: null
    };
    const validation = validateSafeFtHoFOnlyPlan(plan, gameState, { requireUsefulBuff: true, requirePrediction: true });
    if (!validation.ok) {
      setComboPhase("OBSERVING", { armed: false, activePlan: null, abortReason: validation.blockedReason });
      RuntimeLogger.warn("safe_fthof", { message: "Safe FtHoF plan validation blocked", blockedReason: validation.blockedReason, result: validation });
      return validation;
    }
    setComboPhase("READY_TO_ARM", { armed: false, activePlan: plan, abortReason: null });
    runtimeState.lastSafeFtHoFReadiness = buildSafeFtHoFReadiness(gameState, prediction, plan);
    RuntimeLogger.info("safe_fthof", { message: "Safe FtHoF-only plan created", result: { planId: plan.id } });
    return { ok: true, plan, readiness: runtimeState.lastSafeFtHoFReadiness };
  }

  function armSafeFtHoF() {
    let plan = runtimeState.comboStateMachine.activePlan;
    if (!isSafeFtHoFOnlyPlanShape(plan)) {
      const planned = planSafeFtHoF();
      if (!planned || planned.ok !== true) return planned;
      plan = planned.plan;
    }
    const gameState = captureGameStateV2();
    const validation = validateSafeFtHoFOnlyPlan(plan, gameState, { requireUsefulBuff: true, requirePrediction: true });
    runtimeState.lastSafeFtHoFReadiness = buildSafeFtHoFReadiness(gameState, runtimeState.lastFtHoFCheck, plan);
    if (!validation.ok) {
      setComboPhase("OBSERVING", { armed: false, activePlan: plan, abortReason: validation.blockedReason });
      RuntimeLogger.warn("safe_fthof", { message: "Safe FtHoF arm blocked", blockedReason: validation.blockedReason, result: validation });
      return validation;
    }
    setComboPhase("ARMED", { armed: true, activePlan: plan, abortReason: null });
    RuntimeLogger.info("safe_fthof", { message: "Safe FtHoF-only plan armed", result: { planId: plan.id } });
    return { ok: true, status: getComboStatus() };
  }

  async function castArmedSafeFtHoF() {
    const plan = runtimeState.comboStateMachine.activePlan;
    if (runtimeState.comboStateMachine.armed !== true || !plan) {
      return recordPanelBlocked("safe_fthof", "no_armed_safe_fthof_plan", "Cast Armed FtHoF requires an armed safe FtHoF plan");
    }
    const recapturedGameState = captureGameStateV2();
    const validation = validateSafeFtHoFOnlyPlan(plan, recapturedGameState, { requireUsefulBuff: true, requirePrediction: true });
    runtimeState.lastSafeFtHoFReadiness = buildSafeFtHoFReadiness(recapturedGameState, runtimeState.lastFtHoFCheck, plan);
    if (!validation.ok) return recordPanelBlocked("safe_fthof", validation.blockedReason, "Cast Armed FtHoF blocked", validation);
    const castStep = safeArray(plan.steps).find((step) => step && step.action === "cast_spell");
    const preflight = validateFtHoFStepBeforeCast(castStep);
    if (!preflight.ok) {
      recordFtHoFPrecastValidation(castStep, preflight);
      return recordPanelBlocked("safe_fthof", preflight.blockedReason, "Cast Armed FtHoF prediction revalidation blocked", serializeFtHoFPrecastValidation(preflight));
    }
    const wizardTowerCountBefore = getWizardTowerCount(recapturedGameState);
    const previousComboAutoExecute = runtimeConfig.comboAutoExecuteEnabled;
    const previousComboAbortOnUnexpectedBuffChange = runtimeConfig.comboAbortOnUnexpectedBuffChange;
    runtimeConfig.comboAutoExecuteEnabled = true;
    runtimeConfig.comboAbortOnUnexpectedBuffChange = false;
    let result;
    try {
      result = await executeArmedComboPlan(runtimeState.lastModelResult, recapturedGameState, plan);
    } finally {
      runtimeConfig.comboAutoExecuteEnabled = previousComboAutoExecute;
      runtimeConfig.comboAbortOnUnexpectedBuffChange = previousComboAbortOnUnexpectedBuffChange;
    }
    const afterGameState = captureGameStateV2();
    const wizardTowerCountAfter = getWizardTowerCount(afterGameState);
    if (wizardTowerCountBefore !== null && wizardTowerCountAfter !== null && wizardTowerCountAfter !== wizardTowerCountBefore) {
      RuntimeLogger.error("safe_fthof", { message: "Wizard Tower count changed during safe FtHoF cast", blockedReason: "wizard_tower_count_changed", result: { before: wizardTowerCountBefore, after: wizardTowerCountAfter } });
      result = Object.assign({}, result || {}, { ok: false, blockedReason: "wizard_tower_count_changed" });
    }
    RuntimeLogger.info("safe_fthof", { message: "Cast Armed FtHoF completed", result });
    renderPanel(afterGameState, runtimeState.lastModelResult);
    return result;
  }

  function validateSafeFtHoFOnlyPlan(plan, gameState, options) {
    const opts = options || {};
    if (!plan || !safeArray(plan.steps).length) return { ok: false, blockedReason: "no_armed_safe_fthof_plan" };
    if (hasRecoveryWork(plan.recoveryPlan)) return { ok: false, blockedReason: "recovery_plan_not_allowed", planId: plan.id };
    const steps = safeArray(plan.steps);
    const forbidden = steps.find((step) => ["sell_wizard_towers_for_dualcast", "sell_buildings_for_godzamok", "high_frequency_click_burst", "combo_recovery", "buy_building", "buy_upgrade"].includes(step && step.action));
    if (forbidden) {
      const blockedByAction = {
        sell_wizard_towers_for_dualcast: "wizard_tower_sell_not_allowed",
        sell_buildings_for_godzamok: "godzamok_sell_not_allowed",
        high_frequency_click_burst: "click_burst_not_allowed",
        combo_recovery: "recovery_step_not_allowed",
        buy_building: "building_buy_not_allowed",
        buy_upgrade: "upgrade_buy_not_allowed"
      };
      return { ok: false, blockedReason: blockedByAction[forbidden.action] || "unsafe_step_not_allowed", step: clonePlain(forbidden) };
    }
    const invalid = steps.find((step) => step && step.action !== "cast_spell" && step.action !== "click_fthof_shimmer");
    if (invalid) return { ok: false, blockedReason: "unsafe_step_not_allowed", step: clonePlain(invalid) };
    const castSteps = steps.filter((step) => step && step.action === "cast_spell");
    if (castSteps.length !== 1) return { ok: false, blockedReason: "safe_fthof_requires_single_cast_step", castStepCount: castSteps.length };
    const target = castSteps[0].target || {};
    const spellKey = safeString(target.spellKey || target.spellGameKey || target.spellDisplayName, "");
    if (!/forceTheHandOfFate|hand of fate|Force the Hand of Fate/i.test(spellKey)) return { ok: false, blockedReason: "only_fthof_cast_allowed" };
    if (opts.requireUsefulBuff !== false && !hasUsefulCpsBuff(gameState && gameState.buffState && gameState.buffState.buffs)) {
      return { ok: false, blockedReason: "useful_cps_buff_required" };
    }
    const grimoire = safeObject(gameState && gameState.grimoireState);
    const cost = safeNumber(target.magicCost != null ? target.magicCost : grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null);
    if (cost != null && safeNumber(grimoire.currentMagic, 0) < cost) return { ok: false, blockedReason: "insufficient_magic" };
    if (opts.requirePrediction !== false) {
      const prediction = buildFtHoFDebugPrediction(gameState);
      runtimeState.lastFtHoFCheck = prediction;
      const next = prediction && prediction.next || {};
      const confidence = safeString(next.confidence || prediction && prediction.prediction && prediction.prediction.confidence, "unknown");
      if (!prediction || prediction.ok !== true) return { ok: false, blockedReason: prediction && prediction.blockedReason || "fthof_prediction_unavailable" };
      const freshness = getFtHoFPredictionFreshness(prediction, gameState);
      if (!freshness.fresh) return { ok: false, blockedReason: "fthof_prediction_stale", staleReason: freshness.reason };
      if (confidence !== "exact") return { ok: false, blockedReason: "prediction_confidence_too_low_before_cast" };
      if (next.backfire === true) return { ok: false, blockedReason: "spell_backfire_blocked" };
      if (!isClickFrenzyOutcome(next.outcome)) return { ok: false, blockedReason: "next_fthof_not_click_frenzy", outcome: next.outcome };
      const expectedOutcome = safeString(castSteps[0].expectedOutcome || target.expectedOutcome || target.predictedOutcome, null);
      if (expectedOutcome && safeString(next.outcome, "") !== expectedOutcome) return { ok: false, blockedReason: "prediction_mismatch_before_cast" };
    }
    return { ok: true, planId: plan.id };
  }

  function isSafeFtHoFOnlyPlanShape(plan) {
    if (!plan || !safeArray(plan.steps).length) return false;
    return validateSafeFtHoFOnlyPlan(plan, runtimeState.lastGameState || {}, { requireUsefulBuff: false, requirePrediction: false }).ok === true;
  }

  function buildSafeFtHoFReadiness(gameState, prediction, plan) {
    const grimoire = safeObject(gameState && gameState.grimoireState);
    const buffDiagnostics = buildActiveBuffDiagnostics(gameState);
    const pred = prediction && prediction.next ? prediction : runtimeState.lastFtHoFCheck || {};
    const next = pred && pred.next || {};
    const confidence = safeString(next.confidence || pred && pred.prediction && pred.prediction.confidence, "unknown");
    const cost = safeNumber(grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null);
    const magicEnough = cost == null ? false : safeNumber(grimoire.currentMagic, 0) >= cost;
    const nextFtHoFAvailable = pred && pred.ok === true && Boolean(next && next.outcome);
    const predictionExact = confidence === "exact";
    const predictionFreshness = getFtHoFPredictionFreshness(pred, gameState);
    const predictionFresh = predictionFreshness.fresh;
    const nextClickFrenzyExact = nextFtHoFAvailable && next.backfire !== true && predictionExact && predictionFresh && isClickFrenzyOutcome(next.outcome);
    const usefulCpsBuff = buffDiagnostics.usefulCpsBuff;
    const planClean = plan ? validateSafeFtHoFOnlyPlan(plan, gameState || {}, { requireUsefulBuff: false, requirePrediction: false }).ok === true : true;
    const reasons = [];
    if (!usefulCpsBuff) reasons.push("useful_cps_buff_required");
    if (!nextFtHoFAvailable) reasons.push("next_fthof_unavailable");
    if (!predictionExact) reasons.push("prediction_confidence_not_exact");
    if (!predictionFresh) reasons.push("fthof_prediction_stale");
    if (nextFtHoFAvailable && !isClickFrenzyOutcome(next.outcome)) reasons.push("next_fthof_not_click_frenzy");
    if (next.backfire === true) reasons.push("spell_backfire_blocked");
    if (!magicEnough) reasons.push("insufficient_magic");
    if (!planClean) reasons.push("plan_not_clean");
    const readiness = {
      ready: usefulCpsBuff && nextFtHoFAvailable && magicEnough && planClean && nextClickFrenzyExact,
      reason: reasons.join(", ") || "ready",
      usefulCpsBuff,
      rawActiveBuffNames: buffDiagnostics.rawActiveBuffNames,
      usefulCpsBuffNames: buffDiagnostics.usefulCpsBuffNames,
      nextFtHoFAvailable,
      nextFtHoFValuable: nextClickFrenzyExact,
      nextFtHoFClickFrenzyExact: nextClickFrenzyExact,
      predictionExact,
      predictionFresh,
      predictionFreshnessReason: predictionFreshness.reason,
      magicEnough,
      planClean,
      usefulBuffs: buffDiagnostics.usefulCpsBuffNames,
      nextOutcome: safeString(next.outcome, "unknown"),
      confidence,
      backfire: next.backfire === true
    };
    return readiness;
  }

  function recordPanelBlocked(phase, blockedReason, message, result) {
    const output = { ok: false, blockedReason: blockedReason || "blocked", message: message || "Blocked", result: result || null };
    RuntimeLogger.warn(phase || "panel", output);
    runtimeState.lastPanelActionResult = clonePlain(output);
    renderPanel();
    return output;
  }

  function isUsefulCpsBuff(buff) {
    return classifyUsefulCpsBuff(buff).useful === true;
  }

  function classifyUsefulCpsBuff(buff) {
    const rawName = safeString(buff && buff.name, "");
    const name = normalizeBuffName(rawName);
    const remaining = safeNumber(buff && (buff.remainingTime != null ? buff.remainingTime : buff.time), 1);
    if (remaining === 0 || !name) return { useful: false, name: rawName, normalizedName: name, reason: "inactive_or_missing" };
    if (/^(click frenzy|dragonflight)$/.test(name)) return { useful: false, name: rawName, normalizedName: name, reason: "click_buff_not_cps" };
    if (/^(lucky|cookie storm|cookie chain|blab|ruin|clot|cursed finger)$/.test(name)) return { useful: false, name: rawName, normalizedName: name, reason: "not_cps_setup_buff" };
    if (/^(frenzy|elder frenzy|dragon harvest)$/.test(name)) return { useful: true, name: rawName, normalizedName: name, reason: "named_cps_buff" };
    if (BUILDING_SPECIAL_BUFF_NAMES.has(name)) return { useful: true, name: rawName, normalizedName: name, reason: "building_special" };
    if (/\bbuilding special\b/.test(name)) return { useful: true, name: rawName, normalizedName: name, reason: "building_special" };
    return { useful: false, name: rawName, normalizedName: name, reason: "unmatched" };
  }

  function hasUsefulCpsBuff(buffs) {
    return buildActiveBuffDiagnostics({ buffState: { buffs } }).usefulCpsBuff;
  }

  function normalizeBuffName(name) {
    return safeString(name, "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function buildActiveBuffDiagnostics(gameState) {
    const rawActiveBuffs = safeArray(gameState && gameState.buffState && gameState.buffState.buffs)
      .filter((buff) => safeNumber(buff && (buff.remainingTime != null ? buff.remainingTime : buff.time), 1) !== 0);
    const matches = rawActiveBuffs
      .map((buff) => classifyUsefulCpsBuff(buff))
      .filter((classification) => classification.useful === true);
    return {
      rawActiveBuffs,
      rawActiveBuffNames: rawActiveBuffs.map((buff) => safeString(buff && buff.name, "unknown")),
      usefulCpsBuff: matches.length > 0,
      usefulCpsBuffNames: matches.map((match) => safeString(match.name, "unknown")),
      usefulCpsBuffMatches: matches
    };
  }

  function logUsefulCpsBuffDiagnostics(phase, diagnostics) {
    RuntimeLogger.info(phase || "safe_fthof", {
      message: "Useful CpS buff diagnostics",
      result: {
        rawActiveBuffNames: clonePlain(diagnostics && diagnostics.rawActiveBuffNames || []),
        usefulCpsBuffNames: clonePlain(diagnostics && diagnostics.usefulCpsBuffNames || []),
        usefulCpsBuff: diagnostics && diagnostics.usefulCpsBuff === true
      }
    });
  }

  function isValuableFtHoFOutcome(outcome) {
    return /click frenzy|elder frenzy|dragonflight/i.test(safeString(outcome, ""));
  }

  function isClickFrenzyOutcome(outcome) {
    return /^click frenzy$/i.test(safeString(outcome, "").trim());
  }

  function getWizardTowerCount(gameState) {
    if (gameState && gameState.grimoireState && gameState.grimoireState.wizardTowerCount != null) return safeNumber(gameState.grimoireState.wizardTowerCount, null);
    const Game = getGame();
    return safeNumber(Game && Game.Objects && Game.Objects["Wizard tower"] && Game.Objects["Wizard tower"].amount, null);
  }

  function ensurePanel() {
    const documentRef = root.document;
    if (!documentRef || !documentRef.body) return null;
    const existing = documentRef.getElementById && documentRef.getElementById(PANEL_ID);
    if (existing) {
      runtimeState.panel = existing;
      return existing;
    }
    const panel = documentRef.createElement("div");
    panel.id = PANEL_ID;
    panel.style.position = "fixed";
    panel.style.zIndex = "2147483647";
    documentRef.body.appendChild(panel);
    runtimeState.panel = panel;
    if (!runtimeState.panelResizeBound && root.addEventListener) {
      root.addEventListener("resize", () => clampPanelPosition(panel));
      runtimeState.panelResizeBound = true;
    }
    return panel;
  }

  function renderPanel(gameState, modelResult) {
    const panel = runtimeState.panel || ensurePanel();
    if (!panel) return;
    runtimeState.lastPanelRenderAt = Date.now();
    const state = gameState || runtimeState.lastGameState;
    const model = modelResult || runtimeState.lastModelResult;
    const uiState = getPanelUiState();
    const snapshot = buildPanelSnapshot(state, model);
    applyPanelFrame(panel, uiState);
    clearPanelNode(panel);
    panel.appendChild(createStyleNode(getPanelCss()));
    if (uiState.hidden) {
      panel.appendChild(buildRestorePill(snapshot));
    } else if (uiState.collapsed) {
      panel.appendChild(buildCollapsedPill(snapshot));
    } else {
      panel.appendChild(buildFullPanel(snapshot, uiState));
    }
    bindPanelEvents(panel);
    clampPanelPosition(panel);
  }

  function renderPanelThrottled(gameState, modelResult) {
    const throttleMs = Math.max(0, safeNumber(runtimeConfig.panelRenderThrottleMs, 1000));
    if (Date.now() - safeNumber(runtimeState.lastPanelRenderAt, 0) < throttleMs) return;
    renderPanel(gameState, modelResult);
  }

  function renderExecutionResult(executionResult) {
    runtimeState.lastExecutionResult = executionResult;
    renderPanel();
  }

  function buildPanelSnapshot(state, model) {
    const economy = state && state.economyState ? state.economyState : {};
    const bestCandidate = model && model.bestCandidate ? model.bestCandidate : null;
    const combo = model && model.comboOrchestrationState ? model.comboOrchestrationState : runtimeState.lastComboOrchestrationState || {};
    const activePlan = runtimeState.comboStateMachine.activePlan;
    const steps = safeArray(activePlan && activePlan.steps);
    return {
      state,
      model,
      economy,
      bestCandidate,
      combo,
      activePlan,
      steps,
      currentStep: steps.find((step) => step && step.status === "running") || null,
      nextStep: steps.find((step) => step && step.status === "pending") || null,
      buffs: safeArray(state && state.buffState && state.buffState.buffs),
      grimoire: safeObject(state && state.grimoireState),
      audit: runtimeState.lastDecisionAudit
    };
  }

  function buildFullPanel(snapshot, uiState) {
    return el("div", { className: "ccv2-shell", "data-role": "full-panel" }, [
      buildPanelHeader(),
      buildStatusSummary(snapshot),
      buildTabs(uiState),
      el("div", { className: "ccv2-tab-content", "data-role": "tab-content" }, [buildSelectedTab(snapshot, uiState.selectedTab)]),
      buildRecentLogsStrip()
    ]);
  }

  function buildPanelHeader() {
    return el("div", { className: "ccv2-header", "data-drag-handle": "true" }, [
      el("div", { className: "ccv2-title", text: "Cookie Clicker V2" }),
      el("div", { className: "ccv2-header-controls" }, [
        controlButton("−", "collapsePanel", "Collapse"),
        controlButton("▣", "toggleCompactMode", "Compact mode"),
        controlButton("×", "hidePanel", "Hide")
      ])
    ]);
  }

  function buildStatusSummary(snapshot) {
    const bestAction = snapshot.bestCandidate ? summarizeBestAction(snapshot.bestCandidate.action) : "none";
    const fthof = getFtHoFSummary(snapshot);
    const buffText = formatBuffSummary(snapshot.buffs);
    return el("div", { className: "ccv2-summary", "data-role": "status-summary" }, [
      miniStat("dryRun", String(runtimeConfig.dryRun), runtimeConfig.dryRun ? "safe" : "live"),
      miniStat("auto", String(runtimeConfig.autoEnabled), runtimeConfig.autoEnabled ? "armed" : "safe"),
      miniStat("GC", runtimeConfig.goldenCookieChannelEnabled ? "on" : "off", runtimeConfig.goldenCookieChannelEnabled ? "armed" : "safe"),
      miniStat("clicker", runtimeConfig.clickerEnabled ? `${formatNumber(getActiveClickerCps())}/s` : "off", runtimeConfig.clickerEnabled ? "armed" : "safe"),
      miniStat("combo", runtimeState.comboStateMachine.phase, comboBadgeKind(runtimeState.comboStateMachine.phase)),
      miniStat("best", bestAction, bestAction === "none" ? "blocked" : "ready"),
      miniStat("FtHoF", fthof, /unknown|none/.test(fthof) ? "blocked" : "ready"),
      miniStat("buffs", buffText, buffText === "none" ? "blocked" : "ready")
    ]);
  }

  function buildTabs(uiState) {
    return el("div", { className: "ccv2-tabs", "data-role": "tabs" }, PANEL_TABS.map((tab) => {
      return el("button", {
        type: "button",
        className: `ccv2-tab${uiState.selectedTab === tab ? " ccv2-tab-active" : ""}`,
        "data-tab": tab,
        text: tab
      });
    }));
  }

  function buildSelectedTab(snapshot, selectedTab) {
    if (selectedTab === "Combo") return buildComboTab(snapshot);
    if (selectedTab === "FtHoF") return buildFtHoFTab(snapshot);
    if (selectedTab === "Actions") return buildActionsTab(snapshot);
    if (selectedTab === "Audit") return buildAuditTab(snapshot);
    if (selectedTab === "Logs") return buildLogsTab();
    return buildMainTab(snapshot);
  }

  function buildMainTab(snapshot) {
    const economy = snapshot.economy || {};
    const best = snapshot.bestCandidate;
    return el("div", { className: "ccv2-stack", "data-role": "main-tab" }, [
      card("Runtime", [
        row("status", runtimeState.status),
        row("dryRun", String(runtimeConfig.dryRun), runtimeConfig.dryRun ? "safe" : "live"),
        row("auto", String(runtimeConfig.autoEnabled), runtimeConfig.autoEnabled ? "armed" : "safe"),
        row("golden cookie channel", runtimeConfig.goldenCookieChannelEnabled ? "on" : "off", runtimeConfig.goldenCookieChannelEnabled ? "armed" : "safe"),
        row("clicker", runtimeConfig.clickerEnabled ? `${formatNumber(getActiveClickerCps())}/s` : "off", runtimeConfig.clickerEnabled ? "armed" : "safe"),
        row("last capture", formatLastCaptureTime())
      ]),
      card("Cookies", [
        row("cookies", formatNumber(economy.cookies)),
        row("bank", formatNumber(economy.bank)),
        row("baseCpS", formatNumber(economy.baseCps)),
        row("liveCpS", formatNumber(economy.liveCps))
      ]),
      card("Best Candidate", [
        row("id", best ? safeString(best.id, "none") : "none"),
        row("action", best ? safeString(best.action, "none") : "none"),
        row("score", best ? formatNumber(best.score) : "none"),
        row("blockedReason", best ? safeString(best.blockedReason, "none") : "none")
      ]),
      card("Safety", buildSafetyRows())
    ]);
  }

  function buildComboTab(snapshot) {
    const combo = snapshot.combo || {};
    const status = getComboStatus();
    const readiness = runtimeState.lastSafeFtHoFReadiness || buildSafeFtHoFReadinessFromSnapshot(snapshot);
    return el("div", { className: "ccv2-stack", "data-role": "combo-tab" }, [
      card("Combo Status", [
        row("phase", status.phase, comboBadgeKind(status.phase)),
        row("armed", status.armed ? "yes" : "no", status.armed ? "armed" : "safe"),
        row("combo score", formatNumber(combo.comboScore)),
        row("combo tier", safeString(combo.comboTier, "none")),
        row("active plan id", safeString(status.activePlanId, "none")),
        row("current step", status.currentStep ? `${status.currentStep.phase} ${status.currentStep.id}` : "none"),
        row("next step", status.nextStep ? `${status.nextStep.phase} ${status.nextStep.id}` : "none"),
        row("abort reason", safeString(status.abortReason || combo.abortReason, "none"))
      ]),
      card("Safe FtHoF Readiness", [
        row("safe FtHoF", readiness.ready ? "ready" : "not ready", readiness.ready ? "ready" : "blocked"),
        row("reason", readiness.reason || "none"),
        row("useful CpS buff", readiness.usefulCpsBuff ? "yes" : "no", readiness.usefulCpsBuff ? "ready" : "blocked"),
        row("next FtHoF valuable", readiness.nextFtHoFValuable ? "yes" : "no", readiness.nextFtHoFValuable ? "ready" : "blocked"),
        row("prediction exact", readiness.predictionExact ? "yes" : "no", readiness.predictionExact ? "ready" : "blocked"),
        row("prediction fresh", readiness.predictionFresh ? "yes" : "no", readiness.predictionFresh ? "ready" : "blocked"),
        row("magic enough", readiness.magicEnough ? "yes" : "no", readiness.magicEnough ? "ready" : "blocked"),
        row("plan clean", readiness.planClean ? "yes" : "no", readiness.planClean ? "ready" : "blocked")
      ]),
      card("Active Plan", buildPlanStepRows(snapshot.activePlan)),
      card("Recovery", [
        row("recovery debt", hasRecoveryDebt() ? "yes" : "no", hasRecoveryDebt() ? "armed" : "safe"),
        row("recovery pending", hasRecoveryWork(snapshot.activePlan && snapshot.activePlan.recoveryPlan) ? "yes" : "no", hasRecoveryWork(snapshot.activePlan && snapshot.activePlan.recoveryPlan) ? "armed" : "safe"),
        row("sold buildings", formatNumber(countSoldBuildings(snapshot.activePlan))),
        row("sold Wizard Towers", formatNumber(countSoldWizardTowers(snapshot.activePlan)))
      ])
    ]);
  }

  function buildFtHoFTab(snapshot) {
    const prediction = getFtHoFPredictionSnapshot(snapshot);
    const grimoire = snapshot.grimoire || {};
    const cost = safeNumber(grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null);
    const magic = safeNumber(grimoire.currentMagic, null);
    const maxMagic = safeNumber(grimoire.maxMagic, null);
    const canCast = cost != null && magic != null && magic >= cost;
    const warnings = safeArray(prediction.warnings);
    return el("div", { className: "ccv2-stack", "data-role": "fthof-tab" }, [
      card("Prediction", [
        row("Next", formatPredictionOutcome(prediction.next)),
        row("Backfire", prediction.next ? String(prediction.next.backfire === true) : "unknown"),
        row("Confidence", safeString(prediction.next && prediction.next.confidence || prediction.confidence, "unknown")),
        row("Value tier", formatValueTier(prediction.next && prediction.next.outcome)),
        row("Second", formatPredictionOutcome(prediction.second)),
        row("Second backfire", prediction.second ? String(prediction.second.backfire === true) : "unknown"),
        row("Second confidence", safeString(prediction.second && prediction.second.confidence || prediction.confidence, "unknown")),
        row("Second tier", formatValueTier(prediction.second && prediction.second.outcome))
      ]),
      card("Magic", [
        row("Magic", `${formatNumber(magic)} / ${formatNumber(maxMagic)}`),
        row("Cost", formatNumber(cost)),
        row("Can cast", canCast ? "yes" : "no", canCast ? "ready" : "blocked"),
        row("Time to cast", formatTimeToCast(grimoire, cost))
      ]),
      card("Spell Count", [
        row("seed", safeString(prediction.seed, "unknown")),
        row("totalSpellCount", formatNumber(prediction.totalSpellCount))
      ]),
      card("Warnings", [textBlock(warnings.length ? warnings.slice(0, 8).join("\n") : "none")]),
      el("div", { className: "ccv2-inline-actions" }, [actionButton("Refresh FtHoF", "checkFtHoF")])
    ]);
  }

  function buildActionsTab(snapshot) {
    return el("div", { className: "ccv2-action-groups", "data-role": "actions-tab" }, [
      actionGroup("Basic", [
        ["Capture", "capture"],
        ["Run Model", "runModel"],
        ["Run Once", "runOnce"],
        ["Open Target", "openTarget"],
        ["Calibrate", "calibrate"]
      ]),
      actionGroup("Automation", [
        ["Toggle Auto", "toggleAuto"],
        ["Toggle GC", "toggleGc"],
        ["Toggle Clicker", "toggleClicker", runtimeConfig.clickerEnabled ? "warn" : null],
        ["Dry Run On/Off", "toggleDryRun", runtimeConfig.dryRun ? "safe" : "live"],
        ["Safe Mode", "safeMode", "safe"],
        ["Stop", "stop", "warn"]
      ]),
      actionGroup("Combo", [
        ["Plan Combo", "planCombo"],
        ["Arm Combo", "armCombo"],
        ["Disarm Combo", "disarmCombo"],
        ["Abort Combo", "abortCombo", "warn"]
      ]),
      actionGroup("Active Combo Controls", [
        ["Check FtHoF", "checkFtHoF"],
        ["Check Buffs", "checkBuffs"],
        ["Click GC + Refresh", "clickGcRefresh"],
        ["Setup FtHoF-only", "setupFtHoFOnly"],
        ["Plan Safe FtHoF", "planSafeFtHoF"],
        ["Arm Safe FtHoF", "armSafeFtHoF"],
        ["Cast Armed FtHoF", "castArmedFtHoF", "danger", !runtimeState.comboStateMachine.armed || !isSafeFtHoFOnlyPlanShape(snapshot.activePlan)],
        ["Copy Combo Status", "copyComboStatus"],
        ["Export Ledgers", "exportLedgers"]
      ])
    ]);
  }

  function buildAuditTab(snapshot) {
    const audit = snapshot.audit;
    const modelWarnings = safeArray(snapshot.model && snapshot.model.diagnostics && snapshot.model.diagnostics.modelWarnings).slice(0, 8);
    const captureWarnings = safeArray(snapshot.state && snapshot.state.environmentState && snapshot.state.environmentState.captureWarnings).slice(0, 8);
    return el("div", { className: "ccv2-stack", "data-role": "audit-tab" }, [
      card("Decision Audit", decisionAuditRows(audit)),
      card("Top Candidates", [textBlock(formatAuditTopCandidates(audit))]),
      card("Model Warnings", [textBlock(modelWarnings.length ? modelWarnings.join("\n") : "none")]),
      card("Capture Warnings", [textBlock(captureWarnings.length ? captureWarnings.join("\n") : "none")]),
      card("Why Selected", [textBlock(formatWhySelectedDetailed(snapshot.model, snapshot.bestCandidate, audit))])
    ]);
  }

  function buildLogsTab() {
    return el("div", { className: "ccv2-stack", "data-role": "logs-tab" }, [
      card("Recent Logs", [textBlock(formatRecentLogs(10))]),
      card("Action Ledger", [textBlock(formatActionLedgerPanel())]),
      card("Combo Ledger", [textBlock(formatComboLedgerPanel())]),
      el("div", { className: "ccv2-log-actions" }, [
        actionButton("Copy Logs", "copyLogs"),
        actionButton("Clear Logs", "clearLogs"),
        actionButton("Copy Action Ledger", "copyActionLedger"),
        actionButton("Copy Combo Ledger", "copyComboLedger")
      ])
    ]);
  }

  function buildRecentLogsStrip() {
    return el("div", { className: "ccv2-recent", "data-role": "recent-logs" }, [
      el("div", { className: "ccv2-section-title", text: "Recent Logs" }),
      textBlock(formatRecentLogs(3))
    ]);
  }

  function buildCollapsedPill(snapshot) {
    const phase = runtimeState.comboStateMachine.phase;
    const pieces = ["CC V2", runtimeConfig.dryRun ? "dry" : "live"];
    if (phase && phase !== "IDLE") pieces.push(phase);
    return el("div", { className: "ccv2-pill", "data-action": "expandPanel", "data-drag-handle": "true", "data-role": "collapsed-pill", text: pieces.join(" | ") });
  }

  function buildRestorePill() {
    return el("div", { className: "ccv2-pill", "data-action": "restorePanel", "data-drag-handle": "true", "data-role": "restore-pill", text: "CC V2 hidden" });
  }

  function controlButton(label, action, title) {
    return el("button", { type: "button", className: "ccv2-control", title, "data-action": action, "data-panel-control": "true", text: label });
  }

  function actionGroup(title, items) {
    return el("div", { className: "ccv2-card" }, [
      el("div", { className: "ccv2-section-title", text: title }),
      el("div", { className: "ccv2-button-grid" }, items.map((item) => actionButton(item[0], item[1], item[2], item[3])))
    ]);
  }

  function actionButton(label, action, kind, softDisabled) {
    const classes = ["ccv2-button"];
    if (kind === "danger") classes.push("ccv2-button-danger");
    if (kind === "safe") classes.push("ccv2-button-safe");
    if (kind === "warn") classes.push("ccv2-button-warn");
    if (kind === "live") classes.push("ccv2-button-live");
    if (softDisabled) classes.push("ccv2-soft-disabled");
    return el("button", { type: "button", className: classes.join(" "), "data-action": action, text: label });
  }

  function card(title, children) {
    return el("div", { className: "ccv2-card" }, [
      el("div", { className: "ccv2-section-title", text: title })
    ].concat(children || []));
  }

  function row(label, value, badgeKind) {
    const valueNode = badgeKind ? badge(String(value == null ? "none" : value), badgeKind) : el("span", { className: "ccv2-value", text: value == null ? "none" : String(value) });
    return el("div", { className: "ccv2-row" }, [
      el("span", { className: "ccv2-label", text: label }),
      valueNode
    ]);
  }

  function miniStat(label, value, badgeKind) {
    return el("div", { className: "ccv2-mini" }, [
      el("span", { className: "ccv2-mini-label", text: label }),
      badge(String(value == null ? "none" : value), badgeKind)
    ]);
  }

  function badge(value, kind) {
    const normalized = kind || "blocked";
    return el("span", { className: `ccv2-badge ccv2-badge-${normalized}`, text: value });
  }

  function textBlock(text) {
    return el("pre", { className: "ccv2-text", text: truncateParagraph(text, 500) });
  }

  function el(tag, attrs, children) {
    const node = root.document.createElement(tag);
    const attributes = attrs || {};
    Object.keys(attributes).forEach((key) => {
      const value = attributes[key];
      if (value == null) return;
      if (key === "text") node.textContent = String(value);
      else if (key === "className") {
        node.className = value;
        if (node.setAttribute) node.setAttribute("class", value);
      } else if (key === "style" && typeof value === "object") {
        Object.assign(node.style, value);
      } else if (key === "type" || key === "title" || key.indexOf("data-") === 0) {
        if (node.setAttribute) node.setAttribute(key, String(value));
        else node[key] = String(value);
      } else {
        node[key] = value;
      }
    });
    safeArray(children).forEach((child) => {
      if (child == null) return;
      node.appendChild(child);
    });
    return node;
  }

  function createStyleNode(css) {
    const style = root.document.createElement("style");
    style.textContent = css;
    return style;
  }

  function clearPanelNode(panel) {
    if (typeof panel.replaceChildren === "function") panel.replaceChildren();
    else {
      while (panel.firstChild && typeof panel.removeChild === "function") panel.removeChild(panel.firstChild);
      if (Array.isArray(panel.children)) panel.children.length = 0;
    }
  }

  function bindPanelEvents(panel) {
    if (typeof panel.querySelectorAll !== "function") return;
    domListToArray(panel.querySelectorAll("[data-tab]")).forEach((button) => {
      button.addEventListener("click", () => {
        updatePanelUiState({ selectedTab: button.getAttribute("data-tab") || "Main" });
        renderPanel();
      });
    });
    domListToArray(panel.querySelectorAll("[data-action]")).forEach((button) => {
      button.addEventListener("click", (event) => {
        if (runtimeState.panelDragMoved) {
          runtimeState.panelDragMoved = false;
          return;
        }
        const action = button.getAttribute("data-action");
        const handled = handlePanelAction(action);
        if (handled && typeof handled.then === "function") handled.catch((error) => {
          RuntimeLogger.error("panel", { message: "Panel action failed", error: error && error.message || String(error) });
          renderPanel();
        });
      });
    });
    domListToArray(panel.querySelectorAll("[data-drag-handle]")).forEach((handle) => attachPanelDrag(handle, panel));
  }

  function domListToArray(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
      return Array.prototype.slice.call(value);
    } catch (_error) {
      return [];
    }
  }

  async function handlePanelAction(action) {
    if (action === "collapsePanel") updatePanelUiState({ collapsed: true, hidden: false });
    else if (action === "expandPanel") updatePanelUiState({ collapsed: false, hidden: false });
    else if (action === "hidePanel") updatePanelUiState({ hidden: true, collapsed: false });
    else if (action === "restorePanel") updatePanelUiState({ hidden: false, collapsed: false });
    else if (action === "toggleCompactMode") updatePanelUiState({ compactMode: !getPanelUiState().compactMode });
    else if (action === "capture") runtimeState.lastPanelActionResult = captureAndRender();
    else if (action === "runModel") runtimeState.lastPanelActionResult = runModelOnly();
    else if (action === "runOnce") runtimeState.lastPanelActionResult = await runOnce({ source: "manual_run_once" });
    else if (action === "toggleAuto") runtimeState.lastPanelActionResult = runtimeConfig.autoEnabled ? stopAutoLoop("toggle_auto") : startAutoLoop();
    else if (action === "toggleClicker") runtimeState.lastPanelActionResult = toggleClicker();
    else if (action === "toggleDryRun") {
      runtimeConfig.dryRun = !runtimeConfig.dryRun;
      runtimeState.lastPanelActionResult = { ok: true, dryRun: runtimeConfig.dryRun };
    } else if (action === "openTarget") runtimeState.lastPanelActionResult = openTarget();
    else if (action === "toggleGc") runtimeState.lastPanelActionResult = { ok: true, enabled: toggleGoldenCookieChannel() };
    else if (action === "calibrate") runtimeState.lastPanelActionResult = runCaptureCalibration();
    else if (action === "planCombo") runtimeState.lastPanelActionResult = runComboPlannerOnce();
    else if (action === "armCombo") runtimeState.lastPanelActionResult = armCombo();
    else if (action === "disarmCombo") runtimeState.lastPanelActionResult = disarmCombo();
    else if (action === "abortCombo") runtimeState.lastPanelActionResult = await abortCombo("panel abort");
    else if (action === "safeMode") runtimeState.lastPanelActionResult = applySafeMode();
    else if (action === "stop") runtimeState.lastPanelActionResult = stop();
    else if (action === "checkFtHoF") {
      updatePanelUiState({ selectedTab: "FtHoF" });
      runtimeState.lastPanelActionResult = checkFtHoFForPanel();
    } else if (action === "checkBuffs") {
      updatePanelUiState({ selectedTab: "Combo" });
      runtimeState.lastPanelActionResult = checkBuffsForPanel();
    } else if (action === "clickGcRefresh") runtimeState.lastPanelActionResult = await clickGoldenCookiesOnceAndRefresh();
    else if (action === "setupFtHoFOnly") runtimeState.lastPanelActionResult = setupFtHoFOnlyMode();
    else if (action === "planSafeFtHoF") {
      updatePanelUiState({ selectedTab: "Combo" });
      runtimeState.lastPanelActionResult = planSafeFtHoF();
    } else if (action === "armSafeFtHoF") runtimeState.lastPanelActionResult = armSafeFtHoF();
    else if (action === "castArmedFtHoF") {
      updatePanelUiState({ selectedTab: "Actions" });
      runtimeState.lastPanelActionResult = await castArmedSafeFtHoF();
    } else if (action === "copyComboStatus") runtimeState.lastPanelActionResult = await copyTextToClipboard(JSON.stringify(getComboStatus(), null, 2), "combo status");
    else if (action === "exportLedgers") {
      updatePanelUiState({ selectedTab: "Logs" });
      runtimeState.lastPanelActionResult = await copyTextToClipboard(JSON.stringify({ actionLedger: getActionLedger(), comboLedger: getComboLedger() }, null, 2), "ledgers");
    } else if (action === "copyLogs") runtimeState.lastPanelActionResult = await copyTextToClipboard(JSON.stringify(RuntimeLogger.logs, null, 2), "logs");
    else if (action === "clearLogs") {
      RuntimeLogger.logs.length = 0;
      runtimeState.lastPanelActionResult = { ok: true, message: "Runtime logs cleared" };
    } else if (action === "copyActionLedger") runtimeState.lastPanelActionResult = await copyTextToClipboard(exportActionLedgerJSON(), "action ledger");
    else if (action === "copyComboLedger") runtimeState.lastPanelActionResult = await copyTextToClipboard(exportComboLedgerJSON(), "combo ledger");
    renderPanel();
    return runtimeState.lastPanelActionResult;
  }

  function attachPanelDrag(handle, panel) {
    if (!handle || !handle.addEventListener || handle.__ccv2DragBound) return;
    handle.__ccv2DragBound = true;
    handle.addEventListener("mousedown", (event) => {
      if (isPanelControlTarget(event && event.target)) return;
      const startX = safeNumber(event && event.clientX, 0);
      const startY = safeNumber(event && event.clientY, 0);
      const rect = getPanelRect(panel);
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;
      let moved = false;
      const move = (moveEvent) => {
        moved = true;
        runtimeState.panelDragMoved = true;
        const left = safeNumber(moveEvent && moveEvent.clientX, startX) - offsetX;
        const top = safeNumber(moveEvent && moveEvent.clientY, startY) - offsetY;
        setPanelPosition(panel, left, top, true);
      };
      const up = () => {
        const target = root.document || root;
        if (target.removeEventListener) {
          target.removeEventListener("mousemove", move);
          target.removeEventListener("mouseup", up);
        }
        if (!moved) runtimeState.panelDragMoved = false;
        savePanelUiState();
      };
      const target = root.document || root;
      if (target.addEventListener) {
        target.addEventListener("mousemove", move);
        target.addEventListener("mouseup", up);
      }
      if (event && event.preventDefault) event.preventDefault();
    });
  }

  function isPanelControlTarget(target) {
    let node = target;
    while (node) {
      if (node.getAttribute && node.getAttribute("data-panel-control") === "true") return true;
      node = node.parentNode;
    }
    return false;
  }

  function getPanelUiState() {
    if (runtimeState.panelUiState) return runtimeState.panelUiState;
    let stored = null;
    try {
      if (root.localStorage && typeof root.localStorage.getItem === "function") stored = JSON.parse(root.localStorage.getItem(PANEL_UI_STATE_KEY) || "null");
    } catch (_error) {
      stored = null;
    }
    runtimeState.panelUiState = sanitizePanelUiState(stored);
    return runtimeState.panelUiState;
  }

  function sanitizePanelUiState(value) {
    const input = value && typeof value === "object" ? value : {};
    const selectedTab = PANEL_TABS.includes(input.selectedTab) ? input.selectedTab : "Main";
    return {
      collapsed: input.collapsed === true,
      hidden: input.hidden === true,
      compactMode: input.compactMode === true,
      selectedTab,
      panelLeft: Number.isFinite(Number(input.panelLeft)) ? Number(input.panelLeft) : null,
      panelTop: Number.isFinite(Number(input.panelTop)) ? Number(input.panelTop) : null
    };
  }

  function updatePanelUiState(patch) {
    const state = getPanelUiState();
    Object.assign(state, patch || {});
    if (!PANEL_TABS.includes(state.selectedTab)) state.selectedTab = "Main";
    savePanelUiState();
    return state;
  }

  function savePanelUiState() {
    try {
      if (root.localStorage && typeof root.localStorage.setItem === "function") root.localStorage.setItem(PANEL_UI_STATE_KEY, JSON.stringify(getPanelUiState()));
    } catch (_error) {
      return false;
    }
    return true;
  }

  function applyPanelFrame(panel, uiState) {
    const classes = ["ccv2-panel"];
    if (uiState.compactMode) classes.push("ccv2-compact");
    if (uiState.collapsed) classes.push("ccv2-collapsed");
    if (uiState.hidden) classes.push("ccv2-hidden");
    panel.className = classes.join(" ");
    if (panel.setAttribute) panel.setAttribute("class", classes.join(" "));
    panel.style.position = "fixed";
    panel.style.zIndex = "2147483647";
    panel.style.left = uiState.panelLeft == null ? "" : `${uiState.panelLeft}px`;
    panel.style.top = uiState.panelTop == null ? "12px" : `${uiState.panelTop}px`;
    panel.style.right = uiState.panelLeft == null ? "12px" : "";
  }

  function getPanelRect(panel) {
    if (panel && typeof panel.getBoundingClientRect === "function") {
      const rect = panel.getBoundingClientRect();
      if (rect) return { left: safeNumber(rect.left, 12), top: safeNumber(rect.top, 12), width: safeNumber(rect.width, 360), height: safeNumber(rect.height, 80) };
    }
    const uiState = getPanelUiState();
    return {
      left: safeNumber(uiState.panelLeft, 12),
      top: safeNumber(uiState.panelTop, 12),
      width: uiState.compactMode ? 300 : 360,
      height: uiState.collapsed || uiState.hidden ? 34 : 400
    };
  }

  function setPanelPosition(panel, left, top, persist) {
    const width = getPanelRect(panel).width || (getPanelUiState().compactMode ? 300 : 360);
    const height = getPanelRect(panel).height || 80;
    const viewportWidth = safeNumber(root.innerWidth, width + 24);
    const viewportHeight = safeNumber(root.innerHeight, height + 24);
    const clampedLeft = Math.max(0, Math.min(left, Math.max(0, viewportWidth - width)));
    const clampedTop = Math.max(0, Math.min(top, Math.max(0, viewportHeight - height)));
    panel.style.left = `${clampedLeft}px`;
    panel.style.top = `${clampedTop}px`;
    panel.style.right = "";
    const state = getPanelUiState();
    state.panelLeft = clampedLeft;
    state.panelTop = clampedTop;
    if (persist) savePanelUiState();
  }

  function clampPanelPosition(panel) {
    const uiState = getPanelUiState();
    if (uiState.panelLeft == null && uiState.panelTop == null) return;
    setPanelPosition(panel || runtimeState.panel, safeNumber(uiState.panelLeft, 0), safeNumber(uiState.panelTop, 0), true);
  }

  function getPanelCss() {
    return `
#${PANEL_ID} {
  background: rgba(18, 20, 24, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
  color: #f5f7fb;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 11px;
  line-height: 1.35;
  width: 360px;
  max-height: 82vh;
  overflow: auto;
}
#${PANEL_ID}.ccv2-compact { width: 300px; max-height: 70vh; }
#${PANEL_ID}.ccv2-collapsed,
#${PANEL_ID}.ccv2-hidden { width: auto; max-height: none; overflow: visible; cursor: pointer; }
#${PANEL_ID} .ccv2-shell { padding: 8px; }
#${PANEL_ID} .ccv2-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; cursor: move; }
#${PANEL_ID} .ccv2-title { font-size: 13px; font-weight: 700; }
#${PANEL_ID} .ccv2-header-controls { display: flex; gap: 4px; }
#${PANEL_ID} button { border-radius: 7px; padding: 5px 7px; font-size: 11px; color: #f5f7fb; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.20); cursor: pointer; }
#${PANEL_ID} button:hover { background: rgba(255,255,255,0.14); }
#${PANEL_ID} .ccv2-control { width: 24px; height: 24px; padding: 0; line-height: 1; }
#${PANEL_ID} .ccv2-summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; margin-bottom: 7px; }
#${PANEL_ID} .ccv2-mini { display: flex; align-items: center; justify-content: space-between; gap: 4px; min-width: 0; background: rgba(255,255,255,0.045); border-radius: 7px; padding: 4px 5px; }
#${PANEL_ID} .ccv2-mini-label, #${PANEL_ID} .ccv2-label { color: rgba(245,247,251,0.68); }
#${PANEL_ID} .ccv2-tabs { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-bottom: 7px; }
#${PANEL_ID} .ccv2-tab { padding: 4px 2px; color: rgba(245,247,251,0.78); }
#${PANEL_ID} .ccv2-tab-active { background: rgba(90, 160, 255, 0.26); border-color: rgba(90, 160, 255, 0.70); color: #fff; }
#${PANEL_ID} .ccv2-card { background: rgba(255,255,255,0.055); border-radius: 8px; padding: 6px; margin-bottom: 6px; }
#${PANEL_ID} .ccv2-section-title { font-weight: 700; margin-bottom: 5px; color: rgba(245,247,251,0.92); }
#${PANEL_ID} .ccv2-row { display: grid; grid-template-columns: minmax(88px, 0.95fr) minmax(0, 1.45fr); gap: 6px; margin: 2px 0; align-items: start; }
#${PANEL_ID} .ccv2-value { overflow-wrap: anywhere; color: #f5f7fb; }
#${PANEL_ID} .ccv2-text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; color: #edf2ff; font-family: inherit; font-size: 11px; }
#${PANEL_ID} .ccv2-button-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
#${PANEL_ID} .ccv2-log-actions, #${PANEL_ID} .ccv2-inline-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin-bottom: 6px; }
#${PANEL_ID} .ccv2-button-danger { border-color: rgba(255, 95, 95, 0.9); color: #ffd8d8; }
#${PANEL_ID} .ccv2-button-safe { border-color: rgba(81, 207, 102, 0.9); color: #d8ffe0; }
#${PANEL_ID} .ccv2-button-warn { border-color: rgba(255, 212, 89, 0.9); color: #fff3bf; }
#${PANEL_ID} .ccv2-button-live { border-color: rgba(255, 95, 95, 0.9); background: rgba(255, 95, 95, 0.12); }
#${PANEL_ID} .ccv2-soft-disabled { opacity: 0.55; filter: grayscale(0.25); }
#${PANEL_ID} .ccv2-badge { display: inline-block; min-width: 0; max-width: 100%; border-radius: 999px; padding: 1px 6px; font-size: 10px; font-weight: 700; text-align: center; overflow-wrap: anywhere; }
#${PANEL_ID} .ccv2-badge-safe { color: #d8ffe0; background: rgba(81, 207, 102, 0.18); border: 1px solid rgba(81, 207, 102, 0.45); }
#${PANEL_ID} .ccv2-badge-live { color: #ffd8d8; background: rgba(255, 95, 95, 0.18); border: 1px solid rgba(255, 95, 95, 0.45); }
#${PANEL_ID} .ccv2-badge-armed { color: #fff3bf; background: rgba(255, 212, 89, 0.18); border: 1px solid rgba(255, 212, 89, 0.45); }
#${PANEL_ID} .ccv2-badge-blocked { color: #e9ecef; background: rgba(173, 181, 189, 0.16); border: 1px solid rgba(173, 181, 189, 0.36); }
#${PANEL_ID} .ccv2-badge-ready { color: #d0ebff; background: rgba(74, 144, 226, 0.22); border: 1px solid rgba(74, 144, 226, 0.52); }
#${PANEL_ID} .ccv2-recent { padding: 0 1px 2px; }
#${PANEL_ID} .ccv2-pill { padding: 7px 10px; min-width: 74px; user-select: none; cursor: move; font-weight: 700; white-space: nowrap; }
`;
  }

  function summarizeBestAction(action) {
    if (!action) return "none";
    if (action === "wait" || action === "reserve" || /^wait_/.test(action)) return "wait";
    if (action === "buy_building" || action === "buy_upgrade") return "buy";
    if (action === "cast_spell") return "cast";
    return safeString(action, "none");
  }

  function getFtHoFSummary(snapshot) {
    const prediction = getFtHoFPredictionSnapshot(snapshot);
    const next = prediction.next || {};
    const outcome = safeString(next.outcome, "unknown");
    const confidence = safeString(next.confidence || prediction.confidence, "unknown");
    if (outcome === "unknown") return "none";
    return `${outcome} ${confidence}`.trim();
  }

  function formatBuffSummary(buffs) {
    const names = safeArray(buffs).filter((buff) => safeNumber(buff && buff.remainingTime, 1) !== 0).map((buff) => safeString(buff && buff.name, "")).filter(Boolean);
    if (!names.length) return "none";
    const useful = names.filter((name) => /frenzy|building special|dragon harvest|elder frenzy|dragonflight|devastation|godzamok/i.test(name));
    return (useful.length ? useful : names).slice(0, 2).join(", ");
  }

  function comboBadgeKind(phase) {
    const value = safeString(phase, "IDLE");
    if (value === "ARMED" || value === "READY_TO_ARM" || value === "OBSERVING" || value === "CASTING_FTHOF" || value === "CLICKING_FTHOF_SHIMMER") return "armed";
    if (value === "COMPLETE") return "ready";
    if (value === "ABORTED" || value === "RECOVERY") return "blocked";
    return "safe";
  }

  function formatLastCaptureTime() {
    return runtimeState.lastCaptureTime ? new Date(runtimeState.lastCaptureTime * 1000).toLocaleTimeString() : "none";
  }

  function buildSafetyRows() {
    return [
      row("danger flags", runtimeConfig.dryRun ? "dryRun safety on" : "live mode", runtimeConfig.dryRun ? "safe" : "live"),
      dangerFlagRow("FtHoF", runtimeConfig.allowFtHoFCast),
      dangerFlagRow("DualCast", runtimeConfig.allowFtHoFDualCast || runtimeConfig.allowWizardTowerSellForDualCast),
      dangerFlagRow("Godzamok", runtimeConfig.allowGodzamokSell || runtimeConfig.allowComboBuildingQuantityActions),
      dangerFlagRow("ClickBurst", runtimeConfig.allowHighFrequencyClickBurst),
      dangerFlagRow("BulkBuy", runtimeConfig.allowBulkBuildingBuyExecution)
    ];
  }

  function dangerFlagRow(label, enabled) {
    const kind = !enabled || runtimeConfig.dryRun ? "safe" : "live";
    return row(label, enabled ? "on" : "off", kind);
  }

  function buildSafeFtHoFReadinessFromSnapshot(snapshot) {
    const prediction = getFtHoFPredictionSnapshot(snapshot);
    const next = prediction.next || {};
    const confidence = safeString(next.confidence || prediction.confidence, "unknown");
    const grimoire = snapshot.grimoire || {};
    const cost = safeNumber(grimoire.spellCosts && grimoire.spellCosts.forceTheHandOfFate, null);
    const buffDiagnostics = buildActiveBuffDiagnostics({ buffState: { buffs: snapshot.buffs } });
    const usefulCpsBuff = buffDiagnostics.usefulCpsBuff;
    const nextFtHoFAvailable = Boolean(next && next.outcome);
    const predictionExact = confidence === "exact";
    const predictionFreshness = getFtHoFPredictionFreshness(prediction, snapshot.state);
    const predictionFresh = predictionFreshness.fresh;
    const nextFtHoFValuable = nextFtHoFAvailable && next.backfire !== true && predictionExact && predictionFresh && isClickFrenzyOutcome(next.outcome);
    const magicEnough = cost != null && safeNumber(grimoire.currentMagic, 0) >= cost;
    const planClean = snapshot.activePlan ? isSafeFtHoFOnlyPlanShape(snapshot.activePlan) : true;
    const reasons = [];
    if (!usefulCpsBuff) reasons.push("useful_cps_buff_required");
    if (!nextFtHoFAvailable) reasons.push("next_fthof_unavailable");
    if (!predictionExact) reasons.push("prediction_confidence_not_exact");
    if (!predictionFresh) reasons.push("fthof_prediction_stale");
    if (nextFtHoFAvailable && !isClickFrenzyOutcome(next.outcome)) reasons.push("next_fthof_not_click_frenzy");
    if (next.backfire === true) reasons.push("spell_backfire_blocked");
    if (!magicEnough) reasons.push("insufficient_magic");
    if (!planClean) reasons.push("plan_not_clean");
    return {
      ready: usefulCpsBuff && nextFtHoFValuable && magicEnough && planClean,
      reason: reasons.join(", ") || "ready",
      usefulCpsBuff,
      rawActiveBuffNames: buffDiagnostics.rawActiveBuffNames,
      usefulCpsBuffNames: buffDiagnostics.usefulCpsBuffNames,
      nextFtHoFAvailable,
      nextFtHoFValuable,
      nextFtHoFClickFrenzyExact: nextFtHoFValuable,
      predictionExact,
      predictionFresh,
      predictionFreshnessReason: predictionFreshness.reason,
      magicEnough,
      planClean
    };
  }

  function buildPlanStepRows(plan) {
    const steps = safeArray(plan && plan.steps);
    if (!steps.length) return [textBlock("none")];
    const nodes = steps.slice(0, 8).map((step, index) => {
      return textBlock(`${index + 1}. ${safeString(step && step.phase, "UNKNOWN")} ${safeString(step && step.status, "pending")} ${step && step.required ? "required" : "optional"}`);
    });
    if (steps.length > 8) nodes.push(textBlock(`+${steps.length - 8} more steps`));
    return nodes;
  }

  function countSoldBuildings(plan) {
    return safeArray(plan && plan.steps).reduce((sum, step) => {
      if (!step || step.action !== "sell_buildings_for_godzamok") return sum;
      return sum + safeArray(step.target && step.target.sellPlan).reduce((inner, item) => inner + safeNumber(item && item.amount, 0), 0);
    }, 0);
  }

  function countSoldWizardTowers(plan) {
    return safeArray(plan && plan.steps).reduce((sum, step) => {
      if (!step || step.action !== "sell_wizard_towers_for_dualcast") return sum;
      return sum + safeNumber(step.target && (step.target.sellAmount || step.target.amount), 0);
    }, 0);
  }

  function getFtHoFPredictionSnapshot(snapshot) {
    const debug = runtimeState.lastFtHoFCheck || {};
    if (debug.next || debug.second) {
      return {
        seed: debug.seed,
        totalSpellCount: debug.totalSpellCount,
        spellsCastTotal: debug.spellsCastTotal,
        magic: debug.magic != null ? debug.magic : debug.currentMagic,
        currentMagic: debug.currentMagic,
        maxMagic: debug.maxMagic,
        spellCost: debug.spellCost != null ? debug.spellCost : debug.fthofCost,
        fthofCost: debug.fthofCost,
        failChance: debug.failChance,
        currentSeason: debug.currentSeason,
        confidence: safeString(debug.prediction && debug.prediction.confidence, safeString(debug.next && debug.next.confidence, "unknown")),
        next: normalizePredictionNode(debug.next),
        second: normalizePredictionNode(debug.second),
        warnings: safeArray(debug.warnings || debug.prediction && debug.prediction.warnings)
      };
    }
    const combo = snapshot.combo || {};
    const plan = combo.fthofPlan || {};
    const predicted = snapshot.grimoire && snapshot.grimoire.predictedSpellOutcomes || {};
    return {
      seed: snapshot.state && snapshot.state.environmentState && (snapshot.state.environmentState.seed || snapshot.state.environmentState.saveSeed),
      totalSpellCount: snapshot.grimoire && snapshot.grimoire.castHistory && snapshot.grimoire.castHistory.totalSpellsCast,
      spellsCastTotal: snapshot.grimoire && snapshot.grimoire.castHistory && snapshot.grimoire.castHistory.totalSpellsCast,
      magic: snapshot.grimoire && snapshot.grimoire.currentMagic,
      currentMagic: snapshot.grimoire && snapshot.grimoire.currentMagic,
      maxMagic: snapshot.grimoire && snapshot.grimoire.maxMagic,
      spellCost: snapshot.grimoire && snapshot.grimoire.spellCosts && snapshot.grimoire.spellCosts.forceTheHandOfFate,
      fthofCost: snapshot.grimoire && snapshot.grimoire.spellCosts && snapshot.grimoire.spellCosts.forceTheHandOfFate,
      failChance: snapshot.grimoire && snapshot.grimoire.fthofFailChance,
      currentSeason: snapshot.state && snapshot.state.seasonState && snapshot.state.seasonState.currentSeason,
      confidence: safeString(plan.predictionConfidence || predicted.confidence, "unknown"),
      next: normalizePredictionNode({
        outcome: plan.nextOutcome || predicted.nextFtHoF,
        backfire: plan.nextBackfire === true || predicted.nextFtHoFBackfire === true,
        confidence: plan.predictionConfidence || predicted.confidence
      }),
      second: normalizePredictionNode({
        outcome: plan.secondOutcome || predicted.secondFtHoF,
        backfire: plan.secondBackfire === true || predicted.secondFtHoFBackfire === true,
        confidence: plan.predictionConfidence || predicted.confidence
      }),
      warnings: []
    };
  }

  function normalizePredictionNode(value) {
    if (!value) return null;
    const outcome = safeString(value.outcome || value.predictedOutcome, null);
    if (!outcome) return null;
    return {
      outcome,
      backfire: value.backfire === true || value.predictedBackfire === true,
      confidence: safeString(value.confidence || value.predictionConfidence, "unknown")
    };
  }

  function formatPredictionOutcome(node) {
    if (!node) return "unknown";
    return safeString(node.outcome, "unknown");
  }

  function formatValueTier(outcome) {
    const text = safeString(outcome, "");
    if (/click frenzy|elder frenzy|dragonflight/i.test(text)) return "S";
    if (/frenzy|building special/i.test(text)) return "B";
    if (!text) return "none";
    return "C";
  }

  function formatTimeToCast(grimoire, cost) {
    const magic = safeNumber(grimoire && grimoire.currentMagic, null);
    const needed = safeNumber(cost, null);
    if (magic == null || needed == null) return "unknown";
    if (magic >= needed) return "0s";
    const regen = safeNumber(grimoire && grimoire.magicRegen, 0);
    if (regen <= 0) return "unknown";
    return `${Math.ceil((needed - magic) / regen)}s`;
  }

  function decisionAuditRows(audit) {
    const counts = audit && audit.candidateCounts || {};
    return [
      row("all", formatNumber(counts.all || 0)),
      row("building", formatNumber(counts.building || 0)),
      row("upgrade", formatNumber(counts.upgrade || 0)),
      row("combo", formatNumber(counts.combo || 0)),
      row("wait", formatNumber(counts.wait || 0)),
      row("chain", formatNumber(counts.chain || 0))
    ];
  }

  function formatWhySelectedDetailed(model, bestCandidate, audit) {
    const why = formatWhySelected(model, bestCandidate);
    const selected = safeArray(audit && audit.topCandidates).find((candidate) => candidate && candidate.id === safeString(bestCandidate && bestCandidate.id, ""));
    const positive = safeArray(selected && selected.topPositiveScoreComponents)[0];
    const negative = safeArray(selected && selected.topNegativeScoreComponents)[0];
    return [
      `why selected: ${truncateText(why, 220)}`,
      `top positive component: ${positive ? `${positive.name}=${formatNumber(positive.value)}` : "none"}`,
      `top negative component: ${negative ? `${negative.name}=${formatNumber(negative.value)}` : "none"}`
    ].join("\n");
  }

  function formatRecentLogs(limit) {
    const logs = RuntimeLogger.logs.slice(-limit);
    if (!logs.length) return "none";
    return logs.map((entry) => `${entry.level}:${entry.phase}:${entry.message || entry.blockedReason || entry.error || ""}`).join("\n");
  }

  function formatComboLedgerPanel() {
    const entries = runtimeState.comboLedger.slice(-5);
    if (!entries.length) return "none";
    return entries.map((entry) => `#${entry.id} ${entry.action} ${entry.execution && entry.execution.ok ? "ok" : "blocked"} phase=${entry.comboSummary && entry.comboSummary.phaseAfter || "none"} message=${truncateText(entry.execution && entry.execution.message, 80)}`).join("\n");
  }

  function truncateParagraph(value, maxLength) {
    const text = safeString(value, "none");
    return text.length > maxLength ? `${text.slice(0, maxLength - 13)}... truncated` : text;
  }

  async function copyTextToClipboard(text, label) {
    const output = safeString(text, "");
    try {
      if (root.navigator && root.navigator.clipboard && typeof root.navigator.clipboard.writeText === "function") {
        await root.navigator.clipboard.writeText(output);
        RuntimeLogger.info("panel", { message: `Copied ${label || "text"} to clipboard` });
        return { ok: true, method: "clipboard", label };
      }
    } catch (error) {
      RuntimeLogger.warn("panel", { message: `Clipboard copy failed for ${label || "text"}`, blockedReason: error && error.message || "clipboard_failed" });
    }
    if (root.console && typeof root.console.log === "function") root.console.log(`[CookieClickerV2Runtime ${label || "copy"}]`, output);
    return { ok: true, method: "console", label };
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return value == null ? "none" : String(value);
    if (Math.abs(number) >= 1000000 || Math.abs(number) < 0.001 && number !== 0) return number.toExponential(3);
    return number.toLocaleString(undefined, { maximumFractionDigits: 3 });
  }

  function compactJson(value) {
    const text = JSON.stringify(value);
    return text.length > 260 ? `${text.slice(0, 257)}...` : text;
  }

  function formatGoldenChannelStatus() {
    pruneGoldenCookieClickTimes();
    return `${runtimeConfig.goldenCookieChannelEnabled ? "on" : "off"}, dryRun=${runtimeConfig.dryRun}, recent=${runtimeState.goldenCookieRecentClicks.length}`;
  }

  function formatDecisionAuditSummary(audit) {
    if (!audit) return "none";
    const counts = audit.candidateCounts || {};
    return `all=${counts.all || 0} building=${counts.building || 0} upgrade=${counts.upgrade || 0} wait=${counts.wait || 0} combo=${counts.combo || 0} chain=${counts.chain || 0}`;
  }

  function formatComboCandidateCount(audit) {
    if (!audit) return "none";
    const counts = audit.candidateCounts || {};
    return `combo=${counts.comboCandidateCount || counts.combo || 0} fthof=${counts.fthofCandidateCount || 0} godzamok=${counts.godzamokCandidateCount || 0} click=${counts.highFrequencyClickCandidateCount || 0} recovery=${counts.recoveryCandidateCount || 0}`;
  }

  function formatTopComboCandidate(audit) {
    const combo = safeArray(audit && audit.topByType && audit.topByType.comboCandidates)[0];
    if (!combo) return "none";
    return `${combo.action} ${combo.id} score=${formatNumber(combo.score)} blocked=${safeString(combo.blockedReason || combo.comboBlockedReason, "none")}`;
  }

  function formatComboBlocked(audit, action) {
    const combo = safeArray(audit && audit.topByType && audit.topByType.comboCandidates).find((candidate) => candidate.action === action);
    return combo ? safeString(combo.blockedReason || combo.comboBlockedReason, "none") : "none";
  }

  function formatFtHoFPanel(combo, which) {
    const plan = combo && combo.fthofPlan;
    if (!plan) return "none";
    if (which === "second") return `${safeString(plan.secondOutcome, "unknown")} backfire=${String(plan.secondBackfire === true)} confidence=${safeString(plan.predictionConfidence, "unknown")}`;
    return `${safeString(plan.nextOutcome, "unknown")} backfire=${String(plan.nextBackfire === true)} confidence=${safeString(plan.predictionConfidence, "unknown")}`;
  }

  function formatAuditTopCandidates(audit) {
    const candidates = safeArray(audit && audit.topCandidates).slice(0, 5);
    if (!candidates.length) return "none";
    return candidates.map((candidate) => {
      const reserve = candidate.breaksHardReserve ? "hard_break" : candidate.breaksSoftReserve ? "soft_break" : "ok";
      const real = candidate.realExecutionBlockedReason === "bulk_buy_not_enabled" ? " real=blocked_bulk" : "";
      return `#${candidate.rank} ${candidate.action} ${candidate.id} score=${formatNumber(candidate.score)} cost=${formatNumber(candidate.cost)} payback=${formatNumber(candidate.paybackTime)}s reserve=${reserve}${real} reason=${truncateText(candidate.reason, 80)}`;
    }).join("\n");
  }

  function formatWhySelected(model, bestCandidate) {
    return safeString(model && model.diagnostics && model.diagnostics.whyThisCandidate || bestCandidate && bestCandidate.reason, "none");
  }

  function formatList(value) {
    const list = safeArray(value);
    return list.length ? list.join("\n") : "none";
  }

  function formatActionLedgerPanel() {
    const entries = runtimeState.actionLedger.slice(-5);
    if (!entries.length) return "none";
    return entries.map((entry) => `#${entry.id} ${entry.source} ${entry.action} ${entry.execution && entry.execution.ok ? "ok" : "blocked"} cost=${formatNumber(entry.expected && entry.expected.cost)} message=${truncateText(entry.execution && entry.execution.message, 80)}`).join("\n");
  }

  function formatCalibrationPanel() {
    const report = runtimeState.lastCaptureCalibrationReport;
    if (!report) return "none";
    return `verdict=${report.verdict} warnings=${safeArray(report.captureWarnings).length} problems=${safeArray(report.problems).length}`;
  }

  function truncateText(value, maxLength) {
    const text = safeString(value, "");
    return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
  }

  function exposeApi() {
    root.CookieClickerV2Runtime = {
      config: runtimeConfig,
      captureGameStateV2,
      runOnce,
      stop,
      stopAutoLoop,
      getLastGameState: () => runtimeState.lastGameState,
      getLastModelResult: () => runtimeState.lastModelResult,
      getLastExecutionResult: () => runtimeState.lastExecutionResult,
      getLastDecisionAudit: () => clonePlain(runtimeState.lastDecisionAudit),
      getActionLedger,
      clearActionLedger,
      exportActionLedgerJSON,
      getComboLedger,
      clearComboLedger,
      exportComboLedgerJSON,
      getRuntimeStatus: () => ({
        status: runtimeState.status,
        autoEnabled: runtimeConfig.autoEnabled,
        dryRun: runtimeConfig.dryRun,
        clicker: getClickerStatus(),
        lastCaptureTime: runtimeState.lastCaptureTime,
        lastError: runtimeState.lastError
      }),
      startClicker,
      stopClicker,
      toggleClicker,
      getClickerStatus,
      startGoldenCookieChannel,
      stopGoldenCookieChannel,
      toggleGoldenCookieChannel,
      goldenCookieTick,
      armCombo,
      disarmCombo,
      abortCombo,
      getComboStatus,
      getActiveComboPlan,
      exportActiveComboPlanJSON,
      runComboPlannerOnce,
      debugPredictFtHoF,
      debugCompareFtHoFPredictionNonMutating,
      runCaptureCalibration,
      getLastCaptureCalibrationReport: () => clonePlain(runtimeState.lastCaptureCalibrationReport),
      applySafeMode,
      setupFtHoFOnlyMode,
      checkFtHoFForPanel,
      checkBuffsForPanel,
      clickGoldenCookiesOnceAndRefresh,
      planSafeFtHoF,
      armSafeFtHoF,
      castArmedSafeFtHoF,
      WebNavigator,
      ActionExecutor,
      logs: RuntimeLogger.logs,
      RuntimeLogger
    };
    if (root.__COOKIE_CLICKER_V2_TEST__ === true) {
      root.CookieClickerV2Runtime.__testOnly = {
        buildDecisionAudit,
        summarizeCandidateForAudit,
        buildCaptureCalibrationReport,
        appendActionLedgerEntry,
        buildCandidateSignature,
        updateCandidateStability,
        runConservativePreflight,
        shouldClickShimmerUnderPolicy,
        startHighFrequencyClickBurst,
        stopHighFrequencyClickBurst,
        clickBigCookieOnce,
        startClicker,
        stopClicker,
        toggleClicker,
        getClickerStatus,
        executeComboRecoveryPlan,
        waitForNewShimmerAfterSpell,
        buildActiveComboPlan,
        executeArmedComboPlan,
        validateSafeFtHoFOnlyPlan,
        isSafeFtHoFOnlyPlanShape,
        buildSafeFtHoFReadiness,
        buildActiveBuffDiagnostics,
        classifyUsefulCpsBuff,
        isPurchaseRelatedCandidate,
        shouldSkipPurchaseCandidateBecauseBulkBuyOff,
        autoTick,
        autoLoopTick,
        stopAutoLoop,
        getConsecutiveExecutorErrors() {
          return runtimeState.consecutiveExecutorErrors;
        },
        getPanelUiState,
        updatePanelUiState,
        renderPanel,
        ensurePanel,
        applySafeMode,
        setupFtHoFOnlyMode,
        clickGoldenCookiesOnceAndRefresh,
        planSafeFtHoF,
        armSafeFtHoF,
        castArmedSafeFtHoF,
        getBuildingBuyAmount,
        isBulkBuildingBuyCandidate,
        getBuildingCandidateKind,
        isExecutableSingleBuildingBuy,
        setComboStateForTest(state) {
          runtimeState.comboStateMachine = Object.assign(runtimeState.comboStateMachine, state || {});
        },
        setComboRecoveryPlanForTest(plan) {
          runtimeState.comboRecoveryPlan = plan;
        },
        setMathModel(fakeMathModel) {
          runtimeState.testMathModel = fakeMathModel;
        },
        resetRuntimeStateForTest() {
          runtimeState.lastDecisionAudit = null;
          runtimeState.actionLedger = [];
          runtimeState.nextLedgerId = 1;
          runtimeState.comboLedger = [];
          runtimeState.nextComboLedgerId = 1;
          runtimeState.candidateStability = { lastSignature: null, count: 0 };
          runtimeState.goldenCookieRecentClicks = [];
          stopClicker("test_reset");
          runtimeState.clickerClickCount = 0;
          stopHighFrequencyClickBurst("test_reset");
          runtimeState.comboClickBurstClickCount = 0;
          runtimeState.comboRecoveryPlan = null;
          runtimeState.comboStateMachine = { phase: "IDLE", armed: false, activePlan: null, activeExecutionPromise: null, abortReason: null, startedAt: null, updatedAt: null };
          runtimeState.lastComboOrchestrationState = null;
          runtimeState.lastCaptureCalibrationReport = null;
          runtimeState.lastExecutionResult = null;
          runtimeState.lastModelResult = null;
          runtimeState.lastGameState = null;
          runtimeState.lastFullAutoTickAt = 0;
          runtimeState.lastFastPurchaseAt = 0;
          runtimeState.autoFastPurchaseQueue = [];
          runtimeState.lastPanelRenderAt = 0;
          runtimeState.consecutiveExecutorErrors = 0;
          runtimeState.panelUiState = null;
          runtimeState.lastFtHoFCheck = null;
          runtimeState.lastBuffCheck = null;
          runtimeState.lastSafeFtHoFReadiness = null;
          runtimeState.lastPanelActionResult = null;
          runtimeState.status = "idle";
        }
      };
    }
  }

  function bootstrap() {
    exposeApi();
    if (root.document && root.document.readyState === "loading" && typeof root.document.addEventListener === "function") {
      root.document.addEventListener("DOMContentLoaded", () => {
        ensurePanel();
        renderPanel();
        waitForGameReady();
      }, { once: true });
    } else {
      ensurePanel();
      renderPanel();
      waitForGameReady();
    }
  }

  exposeApi();
  bootstrap();
})(typeof globalThis !== "undefined" ? globalThis : window);
