// ==UserScript==
// @name         CPS Long-Term Optimizer
// @namespace    local.cps.optimizer
// @version      1.6.1
// @description  Long-term CPS purchase optimizer for Cookie Clicker-style browser games.
// @license      MIT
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
    staleSnapshotSeconds: 30,
    maxExecutableThresholdBuyAmount: 100,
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
    const timeToFtHoF = fthofCost == null || currentMagic >= fthofCost
      ? 0
      : magicRegen > 0 ? (fthofCost - currentMagic) / magicRegen : Infinity;
    const predicted = state.predictedSpellOutcomes || {};
    return {
      unlocked: state.unlocked === true,
      wizardTowerCount: safeNonNegative(state.wizardTowerCount, null),
      wizardTowerLevel: safeNonNegative(state.wizardTowerLevel, null),
      currentMagic,
      maxMagic,
      magicRegen,
      spells: normalizeArray(state.spells),
      spellCosts,
      canCast,
      castHistory: normalizeCastHistory(state.castHistory),
      predictedSpellOutcomes: {
        nextFtHoF: predicted.nextFtHoF || null,
        nextFtHoFBackfire: predicted.nextFtHoFBackfire === true,
        secondFtHoF: predicted.secondFtHoF || null,
        confidence: predicted.confidence || "unknown"
      },
      forceTheHandOfFate: {
        affordableByMagic: fthofCost != null && currentMagic >= fthofCost,
        timeToCast: timeToFtHoF,
        predictedOutcome: predicted.nextFtHoF || null,
        existingGoldenCookieBackfireRisk: shimmerModel.goldenCookiesOnScreen > 0 ? 0.15 : 0,
        comboAlignmentValue: buffModel.comboState.isComboActive ? economyModel.baseCps * buffModel.comboState.remainingWindow : 0,
        spellCookieValue: estimateGoldenCookieValue(economyModel, buffModel, economyModel.bank),
        wrathRisk: predicted.nextFtHoFBackfire === true ? 0.75 : 0.1,
        castPolicy: "model_only_requires_autoSpellEnabled_and_safety_clearance"
      },
      lumpRefillState: normalizeLumpRefillState(state.lumpRefillState, economyModel, buffModel),
      confidence: state.unlocked === true ? aggregateConfidence(canCast.map((item) => item.confidence)) : "high",
      riskFlags: predicted.nextFtHoFBackfire === true ? [RISK_FLAGS.spellBackfireRisk] : []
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
    if (modelState.grimoireModel.forceTheHandOfFate.timeToCast < Infinity) {
      candidates.push(createComboCandidate(
        "combo:cast:fthof",
        "cast_spell",
        { spellName: "forceTheHandOfFate" },
        modelState.grimoireModel.forceTheHandOfFate.spellCookieValue + modelState.grimoireModel.forceTheHandOfFate.comboAlignmentValue,
        modelState.grimoireModel.spellCosts.forceTheHandOfFate || 0,
        "Force the Hand of Fate can add spell cookie or combo alignment value.",
        modelState.grimoireModel.predictedSpellOutcomes.confidence,
        modelState.grimoireModel.riskFlags
      ));
    }
    modelState.pantheonModel.godzamokState.recommendedSellPlan.slice(0, 8).forEach((plan) => {
      candidates.push(createComboCandidate(
        `combo:godzamok:${plan.building}`,
        "sell_buildings_for_godzamok",
        plan,
        plan.netValue,
        plan.buyBackCost,
        plan.reason,
        plan.confidence,
        plan.riskFlags
      ));
    });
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
    if (reserveShortfall > 0) {
      waits.push(createWaitCandidate(
        "wait:lucky-reserve",
        "wait_for_lucky_reserve",
        reserveShortfall,
        estimateTimeToAfford(reserve.softReserve, economy.bank, economy.incomeProjectionSegments, economy.totalEffectiveLongIncome),
        reserve.luckyReserve.expectedLuckyLossAtEmptyBank + reserveShortfall * 0.05,
        "Wait to satisfy Lucky/Frenzy+Lucky reserve instead of spending bank below target.",
        reserve.confidence,
        reserve.riskFlags
      ));
      if (reserve.frenzyLuckyReserveTarget > economy.bank) {
        waits.push(createWaitCandidate(
          "wait:frenzy-lucky-reserve",
          "wait_for_frenzy_lucky_reserve",
          Math.max(0, reserve.frenzyLuckyReserveTarget - economy.bank),
          estimateTimeToAfford(reserve.frenzyLuckyReserveTarget, economy.bank, economy.incomeProjectionSegments, economy.totalEffectiveLongIncome),
          reserve.frenzyLuckyReserveTarget * 0.02,
          "Wait to prepare Frenzy plus Lucky bank reserve window.",
          reserve.confidence,
          reserve.riskFlags
        ));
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
    if (modelState.grimoireModel.forceTheHandOfFate.timeToCast > 0 && modelState.grimoireModel.forceTheHandOfFate.timeToCast < Infinity) {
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
    if (modelState.sugarLumpModel.timeToRipe != null) {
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
    if (modelState.ascensionModel.ascensionPressure > 0.7) {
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
    if (["buy_building", "buy_upgrade"].includes(candidate.action) && finiteOr(candidate.timeToAfford, 0) > 1e-9) {
      blockedReasons.push("purchase is not currently affordable");
    }
    if (candidate.action === "click_shimmer" && /wrath/i.test(safeId(candidate.target)) && safety.doNotClickWrathDuringUnsafeState !== false) {
      blockedReasons.push("wrath cookie click blocked by safety");
    }
    if (candidate.action === "prepare_ascension" && safety.doNotAscendAutomaticallyWithoutApproval !== false) {
      blockedReasons.push("ascension blocked by safety approval rule");
    }
    if (automation.autoPurchaseEnabled === false && ["buy_building", "buy_upgrade", "advance_chain", "buy_to_threshold"].includes(candidate.action)) {
      blockedReasons.push("purchase execution blocked by autoPurchaseEnabled=false");
    }
    if (safeNonNegative(automation.decisionCooldown, 0) > 0 && ["buy_building", "buy_upgrade"].includes(candidate.action)) {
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
    const incomeDuringWait = integrateIncomeForSeconds(modelState.economyModel.incomeProjectionSegments, waitTime, modelState.economyModel.totalEffectiveLongIncome);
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
      timingAlignmentValue: modelState.buffModel.comboState.isComboActive ? modelState.buffModel.comboState.estimatedValue * 0.1 : 0,
      incomeEarnedWhileWaiting: incomeDuringWait
    };
    const bestSkippedGain = candidate.bestSkippedCandidate ? safeNonNegative(candidate.bestSkippedCandidate.horizonGain, 0) : 0;
    candidate.waitOpportunityCost = candidate.isReserveRestoring ? bestSkippedGain * Math.min(1, waitTime / Math.max(1, config.planningHorizonSeconds)) : bestSkippedGain * 0.1;
    const negative = {
      waitOpportunityCost: candidate.waitOpportunityCost,
      delayedPurchaseOpportunityCost: bestSkippedGain * 0.05,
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
    const breaksHardReserve = consumesReserve && bankAfterCandidatePurchase < reserveModel.hardReserve;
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
      totalSpellsCast: safeNonNegative(safeHistory.totalSpellsCast, 0),
      lastSpell: safeHistory.lastSpell || null,
      lastOutcome: safeHistory.lastOutcome || null,
      lastBackfire: safeHistory.lastBackfire === true,
      spellsCastThisAscension: safeNonNegative(safeHistory.spellsCastThisAscension, 0)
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
    buildMathModel,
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

(function () {
  "use strict";

  if (window.CPSOptimizer && typeof window.CPSOptimizer.stop === "function") {
    try {
      window.CPSOptimizer.stop();
    } catch (_error) {
      // Ignore errors from an older copy of the script during reload.
    }
  }

  const VERSION = "1.6.1";

  const DEFAULT_CONFIG = {
    enabledAtStartup: false,
    intervalMs: 5000,
    purchaseCooldownMs: 1500,
    planningHorizonSeconds: 8 * 60 * 60,
    maxReasonableWaitSeconds: 15 * 60,
    maxPaybackSeconds: 8 * 60 * 60,
    buyAffordablePositiveCps: false,
    maxAffordablePaybackSeconds: 24 * 60 * 60,
    idleCapitalMaxSpendRatio: 0.75,
    efficiencyMaxSpendRatio: 1,
    efficiencyWaitTargetMaxSeconds: 2 * 60,
    efficiencyWaitTargetMinAdvantageRatio: 0.3,
    efficiencyWaitSeriousDelaySeconds: 2 * 60,
    efficiencyWaitDelayRatio: 0.75,
    efficiencySoftReservePenaltyRatio: 0.35,
    reserveCookiesMode: "auto", // "auto", "none", "lucky", or "custom"
    reserveCookiesMultiplier: 6000,
    autoReserveHardFloorRatio: 0.15,
    customReserveCookies: 0,
    costExponent: 0.9,
    softReservePenaltyRatio: 0.6,
    pauseForComboWindows: true,
    optimizationGoal: "growth", // "growth" or "cps-rush"
    onlineFraction: 0.7,
    attentionRate: 0.45,
    deployableSortMode: "value-first", // "value-first" or "payback-first"
    minCpsGain: 1e-9,
    minNetGainRatio: 0,
    waitScoreAdvantageRatio: 0.35,
    waitMinDelaySeconds: 2 * 60,
    waitDelayRatio: 0.5,
    maxBetterCandidateWaitSeconds: 45,
    maxPurchaseDelayForBetterCandidateSeconds: 5 * 60,
    targetSwitchHysteresisRatio: 0.1,
    targetIntentTtlMs: 2 * 60 * 1000,
    purchaseFailureBaseCooldownMs: 30 * 1000,
    purchaseFailureMaxCooldownMs: 5 * 60 * 1000,
    bankActionMinProgress: 0.55,
    bankActionMaxWaitSeconds: 10 * 60,
    bankActionScoreRatio: 1.05,
    cpsRushBankActionMinProgress: 0.9,
    cpsRushBankActionScoreRatio: 2.5,
    cpsRushHardReserveFloorRatio: 0.08,
    comboAllowPaybackRatio: 0.85,
    semanticBuildingBundles: {
      enabled: true,
      includeBuy10: true,
      includeBuy100: false,
      maxThresholdBundleSize: 25,
      maxBulkBundleSize: 10
    },
    confidenceMultipliers: {
      exact: 1,
      high: 0.95,
      parsed: 0.85,
      heuristic: 0.55,
      unknown: 0.15,
      unsafe: 0
    },
    allowUnknownUpgradePurchase: false,
    blacklistIds: [],
    blacklistNames: [],
    whitelistIds: [],
    forceBuyIds: [],
    ascensionMode: "ignore", // "ignore" or "manual"
    plannedAscensionSeconds: null,
    playStyle: "hybrid", // "idle", "active", or "hybrid"
    logLevel: "decision", // "silent", "decision", or "verbose"
    logTopCandidates: 20,
    maxLogEntries: 200,
    showPanel: false,

    autoClicker: {
      enabledAtStartup: false,
      clicksPerSecond: 100,
      burstSize: 1,
      targetSelector: "#bigCookie",
      jitterPixels: 10,
      logEverySeconds: 30
    },

    goldenCookieClicker: {
      enabledAtStartup: false,
      intervalMs: 250,
      includeWrathCookies: false,
      logEverySeconds: 30
    },

    cookieClicker: {
      enabled: false,
      includeBuildings: true,
      includeUpgrades: true,
      includeUnknownUpgrades: true,
      unknownUpgradeCpsGainRatio: 0.05,
      enableUpgradeDryRun: true,
      allowDirectGameBuyFallback: true
    },

    genericDom: {
      enabled: false,
      resourceSelector: "",
      cpsSelector: "",
      itemSelector: "",
      itemNameSelector: "",
      itemCostSelector: "",
      itemCpsGainSelector: "",
      disabledSelector: ".disabled,.locked,[disabled],[aria-disabled='true']",
      typeAttribute: "data-type"
    }
  };

  const state = {
    config: deepMerge({}, DEFAULT_CONFIG),
    running: false,
    timerId: null,
    lastPurchaseAt: 0,
    cycle: 0,
    logs: [],
    lastDecision: null,
    panel: null,
    clickerRunning: false,
    clickerTimerId: null,
    clickerClickCount: 0,
    clickerLastLogAt: 0,
    clickerLastPanelAt: 0,
    clickerLastError: "",
    goldenCookieRunning: false,
    goldenCookieTimerId: null,
    goldenCookieClickCount: 0,
    goldenCookieLastLogAt: 0,
    goldenCookieLastPanelAt: 0,
    goldenCookieLastError: "",
    purchaseFailures: {}
  };

  const api = {
    version: VERSION,

    start(overrides) {
      if (overrides) api.configure(overrides);
      if (state.running) return state.lastDecision;

      state.running = true;
      ensurePanel();
      if (state.config.autoClicker.enabledAtStartup) api.startClicker();
      if (state.config.goldenCookieClicker.enabledAtStartup) api.startGoldenCookieClicker();
      runCycle({ manual: false });
      state.timerId = window.setInterval(() => runCycle({ manual: false }), state.config.intervalMs);
      updatePanelStatus("Running");
      return state.lastDecision;
    },

    stop() {
      if (state.timerId) {
        window.clearInterval(state.timerId);
        state.timerId = null;
      }
      state.running = false;
      api.stopClicker();
      api.stopGoldenCookieClicker();
      updatePanelStatus("Stopped");
      return state.lastDecision;
    },

    once(overrides) {
      if (overrides) api.configure(overrides);
      ensurePanel();
      return runCycle({ manual: true });
    },

    configure(overrides) {
      state.config = deepMerge(state.config, overrides || {});
      if (state.running && state.timerId) {
        window.clearInterval(state.timerId);
        state.timerId = window.setInterval(() => runCycle({ manual: false }), state.config.intervalMs);
      }
      if (state.clickerRunning) restartAutoClickerTimer();
      if (state.goldenCookieRunning) restartGoldenCookieClickerTimer();
      ensurePanel();
      updatePanel(state.lastDecision);
      return api.getConfig();
    },

    startClicker(overrides) {
      if (overrides) api.configure({ autoClicker: overrides });
      ensurePanel();
      if (state.clickerRunning) return api.getClickerStatus();

      state.clickerRunning = true;
      state.clickerLastError = "";
      restartAutoClickerTimer();
      updateClickerPanel(true);
      return api.getClickerStatus();
    },

    stopClicker() {
      if (state.clickerTimerId) {
        window.clearInterval(state.clickerTimerId);
        state.clickerTimerId = null;
      }
      state.clickerRunning = false;
      updateClickerPanel(true);
      return api.getClickerStatus();
    },

    toggleClicker() {
      return state.clickerRunning ? api.stopClicker() : api.startClicker();
    },

    getClickerStatus() {
      return {
        running: state.clickerRunning,
        clicksPerSecond: state.config.autoClicker.clicksPerSecond,
        burstSize: state.config.autoClicker.burstSize,
        targetSelector: state.config.autoClicker.targetSelector,
        clickCount: state.clickerClickCount,
        lastError: state.clickerLastError
      };
    },

    startGoldenCookieClicker(overrides) {
      if (overrides) api.configure({ goldenCookieClicker: overrides });
      ensurePanel();
      if (state.goldenCookieRunning) return api.getGoldenCookieClickerStatus();

      state.goldenCookieRunning = true;
      state.goldenCookieLastError = "";
      restartGoldenCookieClickerTimer();
      updateGoldenCookiePanel(true);
      return api.getGoldenCookieClickerStatus();
    },

    stopGoldenCookieClicker() {
      if (state.goldenCookieTimerId) {
        window.clearInterval(state.goldenCookieTimerId);
        state.goldenCookieTimerId = null;
      }
      state.goldenCookieRunning = false;
      updateGoldenCookiePanel(true);
      return api.getGoldenCookieClickerStatus();
    },

    toggleGoldenCookieClicker() {
      return state.goldenCookieRunning ? api.stopGoldenCookieClicker() : api.startGoldenCookieClicker();
    },

    getGoldenCookieClickerStatus() {
      return {
        running: state.goldenCookieRunning,
        intervalMs: state.config.goldenCookieClicker.intervalMs,
        includeWrathCookies: state.config.goldenCookieClicker.includeWrathCookies,
        clickCount: state.goldenCookieClickCount,
        lastError: state.goldenCookieLastError
      };
    },

    getConfig() {
      return clonePlain(state.config);
    },

    getLogs() {
      return state.logs.map(clonePlain);
    },

    getDecisionStats(minutes) {
      return buildDecisionStats(minutes);
    },

    getLastDecision() {
      return clonePlain(state.lastDecision);
    },

    clearLogs() {
      state.logs = [];
      return [];
    }
  };

  window.CPSOptimizer = api;

  if (state.config.enabledAtStartup) {
    startWhenPageIsReady();
  }

  function runCycle(options) {
    const config = state.config;
    ensurePanel();
    state.cycle += 1;

    try {
      const adapter = selectAdapter(config);
      if (!adapter) {
        const entry = buildNoAdapterDecision();
        rememberLog(entry);
        logDecision(entry, config);
        updatePanel(entry);
        return entry;
      }

      const snapshot = normalizeSnapshot(adapter.snapshot(), config);
      const candidates = (snapshot.candidates || []).concat(buildVirtualBankCandidates(snapshot, config));
      const evaluated = candidates.map((candidate) => {
        return evaluateCandidate(candidate, snapshot, config);
      });

      const decision = chooseDecision(snapshot, evaluated, config);
      const entry = buildDecisionEntry(snapshot, evaluated, decision, adapter.name, options);

      if (decision.action === "buy" && decision.candidate) {
        const cooldownMs = Math.max(0, config.purchaseCooldownMs - (Date.now() - state.lastPurchaseAt));
        if (cooldownMs > 0) {
          entry.decision = {
            action: "wait",
            reason: `Purchase cooldown is active for ${formatDuration(cooldownMs / 1000)}.`,
            target: compactEvaluation(decision.candidate),
            blockedByCooldown: true
          };
        } else {
          entry.purchaseAttempt = executePurchase(decision.candidate.candidate);
          if (entry.purchaseAttempt.ok) {
            state.lastPurchaseAt = Date.now();
            clearPurchaseFailure(decision.candidate.id);
          } else {
            recordPurchaseFailure(decision.candidate, entry.purchaseAttempt, config);
          }
        }
      }

      state.lastDecision = entry;
      rememberLog(entry);
      logDecision(entry, config);
      updatePanel(entry);
      return clonePlain(entry);
    } catch (error) {
      const entry = {
        cycle: state.cycle,
        timestamp: new Date().toISOString(),
        adapter: "error",
        resource: null,
        cps: null,
        candidates: [],
        skipped: [],
        decision: {
          action: "observe",
          reason: `Script error: ${error && error.message ? error.message : String(error)}`
        }
      };
      state.lastDecision = entry;
      rememberLog(entry);
      console.error("[CPS Optimizer] cycle failed", error);
      updatePanel(entry);
      return clonePlain(entry);
    }
  }

  function startWhenPageIsReady() {
    if (document.body) {
      window.setTimeout(() => api.start(), 500);
      return;
    }

    window.setTimeout(startWhenPageIsReady, 250);
  }

  function restartAutoClickerTimer() {
    if (state.clickerTimerId) {
      window.clearInterval(state.clickerTimerId);
      state.clickerTimerId = null;
    }

    if (!state.clickerRunning) return;

    const intervalMs = getAutoClickerIntervalMs();
    state.clickerTimerId = window.setInterval(runAutoClickerTick, intervalMs);
    runAutoClickerTick();
  }

  function getAutoClickerIntervalMs() {
    const clicksPerSecond = Math.max(0, Number(state.config.autoClicker.clicksPerSecond) || 0);
    const burstSize = Math.max(1, Math.floor(Number(state.config.autoClicker.burstSize) || 1));
    if (clicksPerSecond <= 0) return 1000;
    return Math.max(16, Math.round((1000 * burstSize) / clicksPerSecond));
  }

  function runAutoClickerTick() {
    if (!state.clickerRunning) return;

    const config = state.config.autoClicker;
    const target = document.querySelector(config.targetSelector);
    if (!target) {
      state.clickerLastError = `Click target not found: ${config.targetSelector}`;
      updateClickerPanel();
      return;
    }

    const burstSize = Math.max(1, Math.floor(Number(config.burstSize) || 1));
    let clicked = 0;

    for (let index = 0; index < burstSize; index += 1) {
      if (clickCookieTarget(target, config)) clicked += 1;
    }

    state.clickerClickCount += clicked;
    state.clickerLastError = clicked ? "" : "Click target rejected dispatched events.";
    maybeLogAutoClicker(clicked);
    updateClickerPanel(false);
  }

  function clickCookieTarget(target, config) {
    if (!target || !(target instanceof Element)) return false;

    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;

    const jitter = Math.max(0, Number(config.jitterPixels) || 0);
    const offsetX = jitter ? (Math.random() * 2 - 1) * jitter : 0;
    const offsetY = jitter ? (Math.random() * 2 - 1) * jitter : 0;
    const clientX = Math.round(rect.left + rect.width / 2 + offsetX);
    const clientY = Math.round(rect.top + rect.height / 2 + offsetY);
    const eventInit = {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      buttons: 1,
      clientX,
      clientY,
      screenX: window.screenX + clientX,
      screenY: window.screenY + clientY
    };

    target.dispatchEvent(new MouseEvent("pointerdown", eventInit));
    target.dispatchEvent(new MouseEvent("mousedown", eventInit));
    target.dispatchEvent(new MouseEvent("mouseup", { ...eventInit, buttons: 0 }));
    target.dispatchEvent(new MouseEvent("click", { ...eventInit, buttons: 0 }));
    return true;
  }

  function maybeLogAutoClicker(clicked) {
    if (state.config.logLevel === "silent") return;
    const everyMs = Math.max(1, Number(state.config.autoClicker.logEverySeconds) || 30) * 1000;
    const now = Date.now();
    if (now - state.clickerLastLogAt < everyMs) return;

    state.clickerLastLogAt = now;
    console.log("[CPS Optimizer] clicker", {
      running: state.clickerRunning,
      clickedThisTick: clicked,
      totalClicks: state.clickerClickCount,
      clicksPerSecond: state.config.autoClicker.clicksPerSecond,
      target: state.config.autoClicker.targetSelector
    });
  }

  function restartGoldenCookieClickerTimer() {
    if (state.goldenCookieTimerId) {
      window.clearInterval(state.goldenCookieTimerId);
      state.goldenCookieTimerId = null;
    }

    if (!state.goldenCookieRunning) return;

    const configuredMs = Number(state.config.goldenCookieClicker.intervalMs);
    const intervalMs = Number.isFinite(configuredMs) && configuredMs > 0
      ? Math.max(100, Math.round(configuredMs))
      : 250;
    state.goldenCookieTimerId = window.setInterval(runGoldenCookieClickerTick, intervalMs);
    runGoldenCookieClickerTick();
  }

  function runGoldenCookieClickerTick() {
    if (!state.goldenCookieRunning) return;

    const game = window.Game;
    if (!game || !Array.isArray(game.shimmers)) {
      state.goldenCookieLastError = "Cookie Clicker shimmers are not available.";
      updateGoldenCookiePanel(false);
      return;
    }

    if (state.goldenCookieLastError === "Cookie Clicker shimmers are not available.") {
      state.goldenCookieLastError = "";
    }
    const clicked = clickAvailableGoldenCookies(game, state.config.goldenCookieClicker);
    if (clicked > 0) {
      state.goldenCookieClickCount += clicked;
      state.goldenCookieLastError = "";
      maybeLogGoldenCookieClicker(clicked);
    }
    updateGoldenCookiePanel(false);
  }

  function clickAvailableGoldenCookies(game, config) {
    const includeWrathCookies = Boolean(config && config.includeWrathCookies);
    const shimmers = Array.isArray(game && game.shimmers) ? game.shimmers.slice() : [];
    let clicked = 0;

    for (const shimmer of shimmers) {
      if (!isClickableGoldenCookieShimmer(shimmer, includeWrathCookies)) continue;
      if (clickGoldenCookieShimmer(shimmer)) clicked += 1;
    }

    return clicked;
  }

  function isClickableGoldenCookieShimmer(shimmer, includeWrathCookies) {
    if (!shimmer) return false;
    if (String(shimmer.type || "").toLowerCase() !== "golden") return false;
    if (!includeWrathCookies && shimmer.wrath) return false;
    if (Number(shimmer.life) <= 0) return false;
    return true;
  }

  function clickGoldenCookieShimmer(shimmer) {
    const beforeLife = Number(shimmer.life);

    if (typeof shimmer.pop === "function") {
      try {
        shimmer.pop();
        return !Number.isFinite(beforeLife) || Number(shimmer.life) <= 0 || !(shimmer.l instanceof Element) || !document.body.contains(shimmer.l);
      } catch (error) {
        state.goldenCookieLastError = error && error.message ? error.message : String(error);
      }
    }

    if (shimmer.l instanceof Element && clickElement(shimmer.l, { requireEnabled: false })) {
      return !Number.isFinite(beforeLife) || Number(shimmer.life) <= 0 || !document.body.contains(shimmer.l);
    }

    return false;
  }

  function maybeLogGoldenCookieClicker(clicked) {
    if (state.config.logLevel === "silent") return;
    const everyMs = Math.max(1, Number(state.config.goldenCookieClicker.logEverySeconds) || 30) * 1000;
    const now = Date.now();
    if (now - state.goldenCookieLastLogAt < everyMs) return;

    state.goldenCookieLastLogAt = now;
    console.log("[CPS Optimizer] golden cookie clicker", {
      running: state.goldenCookieRunning,
      clickedThisTick: clicked,
      totalClicks: state.goldenCookieClickCount,
      includeWrathCookies: state.config.goldenCookieClicker.includeWrathCookies
    });
  }

  function normalizeSnapshot(snapshot, config) {
    const resource = Math.max(0, Number(snapshot && snapshot.resource) || 0);
    const liveCps = Math.max(0, Number(snapshot && (snapshot.liveCps ?? snapshot.cps)) || 0);
    const baselineCps = Math.max(0, Number(snapshot && (snapshot.baselineCps ?? snapshot.cps)) || 0);
    const specialState = snapshot && snapshot.specialState ? snapshot.specialState : {};
    const modeStatus = buildModeStatus(config);
    const reserveStatus = calculateReserveStatus(resource, baselineCps, specialState, config);
    const spendableResource = Math.max(0, resource - reserveStatus.hardReserve);
    const effectiveIncomeRateShort = calculateEffectiveIncomeRateShort(baselineCps, liveCps, specialState);
    const incomeProjection = buildIncomeProjection(baselineCps, liveCps, specialState);
    const horizonStatus = buildHorizonStatus(config, specialState);
    const stageStatus = buildStageStatus(snapshot || {}, horizonStatus);
    const specialMechanicNotes = buildSpecialMechanicNotes(specialState);
    const normalized = {
      ...(snapshot || {}),
      resource,
      cps: liveCps,
      liveCps,
      baselineCps,
      effectiveIncomeRateShort,
      incomeProjection,
      reserveCookies: reserveStatus.hardReserve,
      spendableResource,
      reserveStatus,
      horizonStatus,
      modeStatus,
      stageStatus,
      specialState,
      specialMechanicNotes
    };

    normalized.specialGate = buildSpecialMechanicGate(normalized, config);
    return normalized;
  }

  function buildModeStatus(config) {
    const configuredMode = normalizePlayStyle(config.playStyle);
    const mode = resolveEffectivePlayStyle(config, configuredMode);
    const onlineFraction = clamp01(Number(config.onlineFraction));
    const attentionRate = clamp01(Number(config.attentionRate));
    const optimizationGoal = normalizeOptimizationGoal(config.optimizationGoal);
    return {
      configuredMode,
      mode,
      optimizationGoal,
      onlineFraction,
      attentionRate,
      inferredFromClicker: mode !== configuredMode,
      activeWeight: mode === "active" ? 1 : mode === "hybrid" ? Math.max(0.15, attentionRate) : 0,
      weights: getModeWeights(mode, onlineFraction, attentionRate, optimizationGoal)
    };
  }

  function resolveEffectivePlayStyle(config, configuredMode) {
    const mode = normalizePlayStyle(config && config.playStyle);
    const autoClicker = config && config.autoClicker ? config.autoClicker : {};
    const configuredRate = Math.max(0, Number(autoClicker.clicksPerSecond) || 0);
    const clickerIsActive = state.clickerRunning || autoClicker.enabledAtStartup === true;
    if (!clickerIsActive || configuredRate <= 0) return configuredMode || mode;

    const onlineFraction = clamp01(Number(config && config.onlineFraction));
    if (configuredRate >= 50 && onlineFraction >= 0.6) return "active";
    if ((configuredMode || mode) === "idle" && configuredRate >= 5) return "hybrid";
    return configuredMode || mode;
  }

  function normalizePlayStyle(value) {
    const mode = String(value || "idle").toLowerCase();
    if (mode === "active" || mode === "hybrid" || mode === "idle") return mode;
    return "idle";
  }

  function normalizeOptimizationGoal(value) {
    const goal = String(value || "growth").toLowerCase();
    if (goal === "cps-rush" || goal === "cps" || goal === "rush") return "cps-rush";
    return "growth";
  }

  function getModeWeights(mode, onlineFraction, attentionRate, optimizationGoal) {
    if (normalizeOptimizationGoal(optimizationGoal) === "cps-rush") {
      return {
        passive: 1,
        click: mode === "active" ? 0.18 + attentionRate * 0.18 : mode === "hybrid" ? 0.08 + attentionRate * 0.12 : 0.01,
        gcEV: mode === "active" ? 0.16 + attentionRate * 0.16 : mode === "hybrid" ? 0.06 + attentionRate * 0.1 : 0.01,
        combo: mode === "active" ? 0.16 + attentionRate * 0.12 : mode === "hybrid" ? 0.05 + attentionRate * 0.08 : 0.01,
        wrinkler: 0.05 + onlineFraction * 0.05,
        season: 0.06,
        ascension: 0.12,
        minigame: 0.12,
        offline: Math.max(0.02, 1 - onlineFraction) * 0.25
      };
    }

    if (mode === "active") {
      return {
        passive: 1,
        click: 0.35 + attentionRate * 0.4,
        gcEV: 0.75 + attentionRate * 0.35,
        combo: 0.9 + attentionRate * 0.6,
        wrinkler: 0.15 + onlineFraction * 0.15,
        season: 0.25,
        ascension: 0.35,
        minigame: 0.45,
        offline: 0.05
      };
    }

    if (mode === "hybrid") {
      return {
        passive: 1,
        click: 0.08 + attentionRate * 0.22,
        gcEV: 0.2 + attentionRate * 0.65,
        combo: 0.25 + attentionRate * 0.75,
        wrinkler: 0.25 + onlineFraction * 0.3,
        season: 0.2,
        ascension: 0.35,
        minigame: 0.35,
        offline: Math.max(0.05, 1 - onlineFraction) * 0.7
      };
    }

    return {
      passive: 1,
      click: 0.02,
      gcEV: 0.05,
      combo: 0.03,
      wrinkler: 0.2 + onlineFraction * 0.55,
      season: 0.12,
      ascension: 0.3,
      minigame: 0.2,
      offline: Math.max(0.25, 1 - onlineFraction)
    };
  }

  function calculateReserveStatus(resource, baselineCps, specialState, config) {
    const mode = String(config.reserveCookiesMode || "none").toLowerCase();
    const currentResource = Math.max(0, Number(resource) || 0);
    const stableCps = Math.max(0, Number(baselineCps) || 0);
    const playStyle = resolveEffectivePlayStyle(config, normalizePlayStyle(config.playStyle));
    const optimizationGoal = normalizeOptimizationGoal(config.optimizationGoal);
    const attentionRate = clamp01(Number(config.attentionRate));
    const status = {
      hardReserve: 0,
      softReserve: 0,
      reserveTarget: 0,
      reserveProgress: 1,
      luckyReserve: 0,
      comboReserve: 0,
      seasonReserve: 0,
      metaReserve: 0,
      reservePenaltyRatio: Math.max(0, Number(config.softReservePenaltyRatio) || 0),
      reserveStrength: 1,
      reserveStage: "unknown",
      reserveModeReason: "No reserve target is active.",
      spendableAfterHardReserve: currentResource,
      source: "none"
    };

    if (mode === "custom") {
      status.hardReserve = Math.max(0, Number(config.customReserveCookies) || 0);
      status.reserveTarget = status.hardReserve;
      status.reserveModeReason = "Using configured custom hard reserve.";
      status.source = "custom";
    } else if (mode === "lucky") {
      const multiplier = Math.max(0, Number(config.reserveCookiesMultiplier) || 0);
      status.luckyReserve = stableCps * multiplier;
      status.hardReserve = status.luckyReserve;
      status.reserveTarget = status.luckyReserve;
      status.reserveModeReason = "Using configured lucky hard reserve.";
      status.source = "configured-lucky";
    } else if (mode === "auto") {
      const reserveStage = inferReserveStage(specialState);
      const reserveStrength = getAutoReserveStrength(playStyle, reserveStage, specialState, optimizationGoal);
      const configuredMultiplier = Math.max(0, Number(config.reserveCookiesMultiplier) || 0);
      const rawLuckyMultiplier = specialState && specialState.hasGetLucky
        ? Math.max(configuredMultiplier, 42000)
        : (configuredMultiplier || 6000);
      const luckyMultiplier = rawLuckyMultiplier * reserveStrength;
      status.reserveStrength = reserveStrength;
      status.reserveStage = reserveStage;
      status.luckyReserve = stableCps * luckyMultiplier;
      status.comboReserve = specialState && specialState.comboWindowActive ? stableCps * 600 : 0;
      status.seasonReserve = specialState && specialState.seasonCollectionMode ? stableCps * 300 : 0;
      status.metaReserve = specialState && specialState.nearAscension ? stableCps * 300 : 0;
      status.reserveTarget = Math.max(status.luckyReserve, status.comboReserve, status.seasonReserve, status.metaReserve);
      status.reserveProgress = status.reserveTarget > 0 ? clamp01(currentResource / status.reserveTarget) : 1;

      if (status.reserveTarget > 0 && currentResource >= status.reserveTarget) {
        const hardFloorRatio = optimizationGoal === "cps-rush"
          ? clamp(Number(config.cpsRushHardReserveFloorRatio), 0, 1)
          : clamp(Number(config.autoReserveHardFloorRatio), 0, 1);
        status.hardReserve = status.reserveTarget * hardFloorRatio;
        status.softReserve = status.reserveTarget;
        status.source = "auto-hard-reserve-floor";
        status.reserveModeReason = `Reserve target reached; spending keeps a hard safety floor and applies soft pressure up to the ${reserveStage} target.`;
      } else if (status.reserveTarget > 0) {
        const lowCoverage = (playStyle === "active" ? 0.5 : playStyle === "hybrid" ? 0.4 : 0.2) * reserveStrength;
        const highCoverage = (playStyle === "active" ? 0.95 : playStyle === "hybrid" ? 0.85 : 0.55) * Math.max(0.4, reserveStrength);
        const softCoverage = lowCoverage + (highCoverage - lowCoverage) * Math.sqrt(status.reserveProgress);
        const specialSoftReserve = Math.max(status.comboReserve, status.seasonReserve, status.metaReserve);
        status.softReserve = Math.max(currentResource * softCoverage, specialSoftReserve);
        status.source = "auto-soft-reserve-ramp";
        status.reserveModeReason = `Reserve target is not reached; applying a ${reserveStage} soft reserve ramp instead of a hard block.`;
      } else {
        status.source = "auto";
        status.reserveModeReason = "Auto reserve found no positive CPS-based target.";
      }

      const modePenalty = playStyle === "active" ? 1.2 : playStyle === "hybrid" ? 1 : 0.55;
      const goalPenalty = optimizationGoal === "cps-rush" ? 0.45 : 1;
      const progressPenalty = status.reserveTarget > 0 ? 0.5 + status.reserveProgress * 0.75 : 1;
      status.reservePenaltyRatio *= modePenalty * goalPenalty * progressPenalty * Math.max(0.35, reserveStrength);
    }

    status.hardReserve = Math.min(currentResource, Math.max(0, status.hardReserve));
    status.softReserve = Math.min(currentResource, Math.max(status.hardReserve, status.softReserve));
    status.reserveTarget = Math.max(0, status.reserveTarget);
    status.reserveProgress = status.reserveTarget > 0 ? clamp01(currentResource / status.reserveTarget) : 1;
    status.spendableAfterHardReserve = Math.max(0, currentResource - status.hardReserve);
    return status;
  }

  function inferReserveStage(specialState) {
    const prestige = Math.max(0, Number(specialState && specialState.prestige) || 0);
    const ascensions = Math.max(0, Number(specialState && specialState.ascensions) || 0);
    if (specialState && specialState.nearAscension) return "near-ascension";
    if (prestige >= 1000000 || ascensions >= 5) return "mid-late";
    if (ascensions > 0 || prestige >= 365) return "post-first-ascension";
    return "first-ascension-prep";
  }

  function getAutoReserveStrength(playStyle, reserveStage, specialState, optimizationGoal) {
    const mode = normalizePlayStyle(playStyle);
    const goal = normalizeOptimizationGoal(optimizationGoal);
    const hasGetLucky = Boolean(specialState && specialState.hasGetLucky);
    const table = {
      "first-ascension-prep": { active: 0.45, hybrid: 0.32, idle: 0.16 },
      "post-first-ascension": { active: 0.85, hybrid: 0.65, idle: 0.35 },
      "mid-late": { active: 1, hybrid: 0.85, idle: 0.55 },
      "near-ascension": { active: 0.65, hybrid: 0.5, idle: 0.3 },
      unknown: { active: 0.75, hybrid: 0.55, idle: 0.3 }
    };
    const stageStrength = table[reserveStage] || table.unknown;
    const base = stageStrength[mode] == null ? stageStrength.hybrid : stageStrength[mode];
    const adjusted = goal === "cps-rush" ? base * (hasGetLucky ? 0.55 : 0.35) : base;
    return clamp(hasGetLucky ? adjusted : Math.max(adjusted, goal === "cps-rush" ? 0.12 : 0.35), 0.08, 1);
  }

  function calculateEffectiveIncomeRateShort(baselineCps, liveCps, specialState) {
    const baseline = Math.max(0, Number(baselineCps) || 0);
    const live = Math.max(0, Number(liveCps) || 0);
    if (live <= 0) return baseline;
    if (!specialState || !specialState.temporaryBuffActive) return live || baseline;
    if (live <= baseline) return live;
    const maxRemainingSeconds = Math.max(
      0,
      ...((specialState.buffs || []).map((buff) => Number(buff.timeSeconds) || 0))
    );
    if (maxRemainingSeconds <= 0) return Math.max(baseline, baseline + (live - baseline) * 0.25);

    const shortLookaheadSeconds = 120;
    const buffWeight = clamp(maxRemainingSeconds / shortLookaheadSeconds, 0.05, 1);
    return Math.max(baseline, baseline + (live - baseline) * buffWeight);
  }

  function buildIncomeProjection(baselineCps, liveCps, specialState) {
    const baseline = Math.max(0, Number(baselineCps) || 0);
    const live = Math.max(0, Number(liveCps) || baseline);
    const buffs = Array.isArray(specialState && specialState.buffs)
      ? specialState.buffs.filter((buff) => Number(buff.timeSeconds) > 0)
      : [];

    if (!buffs.length || live <= baseline) {
      return {
        baselineCps: baseline,
        liveCps: live,
        segments: [{ untilSeconds: Infinity, rate: live || baseline, source: "baseline" }]
      };
    }

    const endpoints = Array.from(new Set(buffs
      .map((buff) => Math.max(0, Number(buff.timeSeconds) || 0))
      .filter((seconds) => seconds > 0)))
      .sort((left, right) => left - right);
    const segments = [];
    let previous = 0;

    for (const untilSeconds of endpoints) {
      const active = buffs.filter((buff) => Number(buff.timeSeconds) > previous + 0.000001);
      const multiplier = active.reduce((product, buff) => product * Math.max(1, Number(buff.multCpS) || 1), 1);
      const projectedRate = Math.max(baseline, baseline * multiplier);
      segments.push({
        untilSeconds,
        rate: segments.length === 0 ? Math.max(live, projectedRate) : projectedRate,
        source: active.map((buff) => buff.name).join(",") || "buff"
      });
      previous = untilSeconds;
    }

    segments.push({ untilSeconds: Infinity, rate: baseline || live, source: "baseline" });
    return { baselineCps: baseline, liveCps: live, segments };
  }

  function estimateTimeToEarn(amount, snapshot, additionalCpsGain) {
    let remaining = Math.max(0, Number(amount) || 0);
    if (remaining <= 0) return 0;

    const gain = Math.max(0, Number(additionalCpsGain) || 0);
    const projection = snapshot && snapshot.incomeProjection;
    const segments = projection && Array.isArray(projection.segments) && projection.segments.length
      ? projection.segments
      : [{ untilSeconds: Infinity, rate: Math.max(0, Number(snapshot && (snapshot.effectiveIncomeRateShort ?? snapshot.cps)) || 0) }];
    let elapsed = 0;

    for (const segment of segments) {
      const until = Number(segment.untilSeconds);
      const duration = Number.isFinite(until) ? Math.max(0, until - elapsed) : Infinity;
      const rate = Math.max(0, Number(segment.rate) || 0) + gain;
      if (rate <= 0) return Infinity;
      const canEarn = Number.isFinite(duration) ? rate * duration : Infinity;
      if (remaining <= canEarn) return elapsed + remaining / rate;
      remaining -= canEarn;
      elapsed += duration;
    }

    return Infinity;
  }

  function buildHorizonStatus(config, specialState) {
    const configured = Math.max(0, Number(config.planningHorizonSeconds) || 0);
    let effective = configured;
    let ascensionEtaSeconds = null;
    let compressedByAscension = false;

    if (config.ascensionMode === "manual") {
      const planned = Number(config.plannedAscensionSeconds);
      if (Number.isFinite(planned) && planned >= 0) {
        ascensionEtaSeconds = planned;
        effective = Math.min(configured, planned);
        compressedByAscension = planned < configured;
      }
    }

    if (specialState && Number.isFinite(Number(specialState.ascensionEtaSeconds))) {
      ascensionEtaSeconds = Math.max(0, Number(specialState.ascensionEtaSeconds));
      effective = Math.min(effective, ascensionEtaSeconds);
      compressedByAscension = ascensionEtaSeconds < configured;
    }

    return {
      configuredSeconds: configured,
      effectiveSeconds: effective,
      ascensionEtaSeconds,
      compressedByAscension
    };
  }

  function buildStageStatus(snapshot, horizonStatus) {
    const prestige = Math.max(0, Number(snapshot.prestige) || 0);
    const ascensions = Math.max(0, Number(snapshot.ascensions) || 0);
    let stage = "early";

    if (ascensions <= 0 && prestige < 365) stage = "first-ascension-prep";
    if (ascensions > 0 || prestige >= 365) stage = "post-first-ascension";
    if (prestige >= 1000000 || ascensions >= 5) stage = "mid-late";
    if (horizonStatus.compressedByAscension) stage = "near-ascension";

    return {
      stage,
      prestige,
      ascensions
    };
  }

  function buildSpecialMechanicGate(snapshot, config) {
    const specialState = snapshot.specialState || {};
    const mode = snapshot.modeStatus ? snapshot.modeStatus.mode : resolveEffectivePlayStyle(config, normalizePlayStyle(config.playStyle));
    const shouldPause = config.pauseForComboWindows &&
      mode !== "idle" &&
      specialState.comboWindowActive;

    if (!shouldPause) return null;

    return {
      action: "pause-for-combo",
      reason: `Combo protection gate is active (${(specialState.comboBuffs || []).join(", ")}); pausing ordinary purchases to preserve bank and timing.`,
      riskFlags: ["combo-window-active", "combo-protection-gate"]
    };
  }

  function buildSpecialMechanicNotes(specialState) {
    if (!specialState) return [];
    const notes = [];
    if (specialState.comboWindowActive) notes.push(`combo:${(specialState.comboBuffs || []).join(",")}`);
    if (!specialState.comboWindowActive && specialState.ordinaryBuffs && specialState.ordinaryBuffs.length) {
      notes.push(`buff:${specialState.ordinaryBuffs.join(",")}`);
    }
    if (specialState.wrinklerCount) notes.push(`wrinklers:${specialState.wrinklerCount}`);
    if (specialState.grandmapocalypseStage) notes.push(`grandmapocalypse:${specialState.grandmapocalypseStage}`);
    if (specialState.season) notes.push(`season:${specialState.season}`);
    if (specialState.hasGetLucky) notes.push("get-lucky");
    return notes;
  }

  function buildVirtualBankCandidates(snapshot, config) {
    const reserveStatus = snapshot && snapshot.reserveStatus ? snapshot.reserveStatus : null;
    if (!reserveStatus || reserveStatus.source === "none") return [];

    const target = Math.max(0, Number(reserveStatus.reserveTarget) || 0);
    const resource = Math.max(0, Number(snapshot.resource) || 0);
    const shortfall = Math.max(0, target - resource);
    if (target <= 0 || shortfall <= 0) return [];

    const progress = target > 0 ? clamp01(resource / target) : 1;
    const reserveStrength = clamp(Number(reserveStatus.reserveStrength) || 1, 0.1, 1);
    const goal = normalizeOptimizationGoal(config.optimizationGoal);
    const configuredMinProgress = goal === "cps-rush"
      ? Math.max(Number(config.bankActionMinProgress) || 0, Number(config.cpsRushBankActionMinProgress) || 0)
      : Number(config.bankActionMinProgress);
    const minProgress = clamp01(configuredMinProgress + (1 - reserveStrength) * (goal === "cps-rush" ? 0.05 : 0.2));
    if (progress < minProgress && !(snapshot.specialState && snapshot.specialState.comboWindowActive)) {
      return [];
    }

    const stableCps = Math.max(0, Number(snapshot.baselineCps || snapshot.cps) || 0);
    const modeStatus = snapshot.modeStatus || buildModeStatus(config);
    const captureRate = estimateGoldenCookieCaptureRate(modeStatus, config);
    const hasGetLucky = Boolean(snapshot.specialState && snapshot.specialState.hasGetLucky);
    const goldenCookieInterval = hasGetLucky ? 210 : 300;
    const luckyHitRatio = hasGetLucky ? 0.55 : 0.4;
    const horizon = snapshot.horizonStatus
      ? Math.max(0, Number(snapshot.horizonStatus.effectiveSeconds) || 0)
      : getEffectivePlanningHorizonSeconds(config);
    const waitSeconds = estimateTimeToEarn(shortfall, snapshot, 0);
    const activeSeconds = Math.max(0, horizon - waitSeconds);
    const expectedLuckyHits = activeSeconds > 0
      ? activeSeconds / goldenCookieInterval * captureRate * luckyHitRatio
      : 0;
    const luckyBankValue = shortfall * 0.15 * expectedLuckyHits;
    const comboValue = snapshot.specialState && snapshot.specialState.comboWindowActive
      ? stableCps * 90 * Math.max(0.25, captureRate)
      : 0;
    const progressBoost = 0.45 + progress * 0.85;
    const strategicValue = Math.max(0, luckyBankValue * progressBoost * reserveStrength + comboValue);
    if (strategicValue <= 0) return [];

    return [{
      id: "virtual:bank-reserve",
      name: hasGetLucky ? "Hold bank for Get Lucky reserve" : "Hold bank for Lucky reserve",
      type: "virtual-bank",
      virtualAction: "bank",
      cost: shortfall,
      cpsGain: 0,
      rawCpsGain: 0,
      gainVector: createGainVector({ combo: strategicValue }),
      confidence: "heuristic",
      tags: ["virtual", "bank", "golden-cookie", "strategic"],
      targetClass: "bank-reserve",
      canAfford: false,
      purchaseAvailable: false,
      estimate: `bank-reserve-progress-${(progress * 100).toFixed(1)}pct-capture-${captureRate.toFixed(2)}`,
      reserveTarget: target,
      reserveShortfall: shortfall,
      reserveProgress: progress,
      virtualWaitSeconds: waitSeconds,
      bankStrategicValue: strategicValue
    }];
  }

  function estimateGoldenCookieCaptureRate(modeStatus, config) {
    const mode = modeStatus && modeStatus.mode ? modeStatus.mode : normalizePlayStyle(config.playStyle);
    const attentionRate = clamp01(Number(config.attentionRate));
    const onlineFraction = clamp01(Number(config.onlineFraction));
    let captureRate = mode === "active"
      ? 0.65 + attentionRate * 0.3
      : mode === "hybrid"
        ? 0.25 + attentionRate * 0.55
        : 0.04 + attentionRate * 0.16;

    const goldenConfig = config && config.goldenCookieClicker ? config.goldenCookieClicker : {};
    if (state.goldenCookieRunning) {
      captureRate = Math.max(captureRate, goldenConfig.includeWrathCookies ? 0.88 : 0.92);
    }

    return clamp(captureRate * Math.max(0.15, onlineFraction), 0.02, 0.98);
  }

  function chooseDecision(snapshot, evaluated, config) {
    const valid = evaluated.filter((candidate) => candidate.valid);
    const purchaseValid = valid.filter((candidate) => candidate.virtualAction !== "bank");
    const bankActions = valid
      .filter((candidate) => candidate.virtualAction === "bank" && candidate.eligible)
      .sort(compareEvaluations);
    const eligible = valid
      .filter((candidate) => candidate.virtualAction !== "bank" && candidate.eligible)
      .sort(compareEvaluations);
    const deployable = valid
      .filter((candidate) => candidate.virtualAction !== "bank" && candidate.deployable)
      .sort((left, right) => compareDeployableEvaluations(left, right, config));

    if (!valid.length) {
      return {
        action: "observe",
        reason: "No measurable purchase candidates were found."
      };
    }

    const forced = valid.find((candidate) => {
      return candidate.canAfford &&
        candidate.virtualAction !== "bank" &&
        isForceBuyCandidate(candidate, config) &&
        candidate.candidate &&
        typeof candidate.candidate.buy === "function";
    });
    if (forced) {
      return {
        action: "buy",
        candidate: forced,
        target: forced,
        reason: `${forced.name} is in forceBuyIds and is currently affordable.`
      };
    }

    if (snapshot.specialGate && snapshot.specialGate.action === "pause-for-combo") {
      const comboDecision = chooseComboPurchaseDecision(snapshot, purchaseValid, config);
      if (comboDecision) return comboDecision;

      return {
        action: "pause-for-combo",
        target: valid.sort(compareEvaluations)[0],
        reason: snapshot.specialGate.reason,
        riskFlags: snapshot.specialGate.riskFlags || []
      };
    }

    const efficiencyDecision = chooseEfficiencyDecision(snapshot, purchaseValid, config);
    const bestBankAction = bankActions[0];
    const bestPurchaseCandidate = (efficiencyDecision && efficiencyDecision.candidate) ||
      eligible[0] ||
      deployable[0] ||
      purchaseValid.sort(compareEvaluations)[0];
    if (shouldChooseBankAction(bestBankAction, bestPurchaseCandidate, config)) {
      return {
        action: "reserve",
        target: bestBankAction,
        comparedWith: bestPurchaseCandidate || null,
        reason: `${bestBankAction.name} is close enough to its reserve target (${(bestBankAction.reserveStatus.reserveProgress * 100).toFixed(1)}%) and scores better than spending now.`
      };
    }

    if (efficiencyDecision) {
      return efficiencyDecision;
    }

    if (!eligible.length) {
      const bestReserveBlocked = valid
        .filter((candidate) => candidate.purchaseAvailable && !candidate.canAfford && candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve)
        .sort(compareEvaluations)[0];
      if (bestReserveBlocked) {
        return {
          action: "reserve",
          target: bestReserveBlocked,
          reason: `${bestReserveBlocked.name} is physically affordable, but buying it would break the hard reserve (${bestReserveBlocked.reserveStatus.source}).`
        };
      }

      const bestObserved = valid.sort(compareEvaluations)[0];
      return {
        action: "observe",
        target: bestObserved,
        reason: "Candidates exist, but no safe positive-CPS purchase or explicit near-term wait target passed the efficiency guardrails."
      };
    }

    const bestOverall = selectBestWithHysteresis(eligible, config);
    const bestAffordable = eligible.find((candidate) => candidate.canAfford) || deployable[0];

    if (!bestAffordable) {
      if (bestOverall.purchaseAvailable && bestOverall.reserveStatus && bestOverall.reserveStatus.breaksHardReserve) {
        return {
          action: "reserve",
          target: bestOverall,
          reason: `${bestOverall.name} currently breaks the hard reserve; waiting for spendable cookies above the reserve floor.`
        };
      }

      if (Number.isFinite(bestOverall.waitSeconds) && bestOverall.waitSeconds <= config.maxReasonableWaitSeconds) {
        return {
          action: "wait",
          target: bestOverall,
          reason: `${bestOverall.name} has the best long-term value, but needs ${formatDuration(bestOverall.waitSeconds)} of saving.`
        };
      }

      return {
        action: "observe",
        target: bestOverall,
        reason: `Best candidate needs ${formatDuration(bestOverall.waitSeconds)}, which is above maxReasonableWaitSeconds.`
      };
    }

    if (bestOverall.id === bestAffordable.id) {
      return {
        action: "buy",
        candidate: bestAffordable,
        target: bestAffordable,
        reason: `${bestAffordable.name} is affordable and has the best long-term value score.`
      };
    }

    const scoreBase = Math.max(Math.abs(bestAffordable.valueScore), 0.000001);
    const scoreAdvantage = (bestOverall.valueScore - bestAffordable.valueScore) / scoreBase;
    const delayIfBuy = projectedDelayIfBuy(bestAffordable, bestOverall, snapshot);
    const meaningfulAdvantage = scoreAdvantage >= config.waitScoreAdvantageRatio;
    const delayRatio = Math.max(0, Number(config.waitDelayRatio) || 0);
    const proportionalDelayLimit = Number.isFinite(bestOverall.waitSeconds)
      ? bestOverall.waitSeconds * delayRatio
      : Infinity;
    const purchaseWouldDelayTarget = delayIfBuy >= config.waitMinDelaySeconds
      && delayIfBuy >= proportionalDelayLimit;
    const targetIsVeryClose = bestOverall.waitSeconds <= config.maxBetterCandidateWaitSeconds;
    const purchaseWouldCauseSeriousDelay = delayIfBuy >= config.maxPurchaseDelayForBetterCandidateSeconds
      && purchaseWouldDelayTarget;

    if (meaningfulAdvantage && (targetIsVeryClose || purchaseWouldCauseSeriousDelay)) {
      const waitReason = targetIsVeryClose
        ? `${bestOverall.name} is reachable in ${formatDuration(bestOverall.waitSeconds)}`
        : `buying now would delay ${bestOverall.name} by ${formatDuration(Math.max(0, delayIfBuy))}`;
      return {
        action: "wait",
        target: bestOverall,
        comparedWith: bestAffordable,
        reason: `${waitReason}, and it scores ${(scoreAdvantage * 100).toFixed(1)}% better than ${bestAffordable.name}.`
      };
    }

    return {
      action: "buy",
      candidate: bestAffordable,
      target: bestAffordable,
      comparedWith: bestOverall,
      reason: bestAffordable.eligible
        ? `${bestAffordable.name} is worth buying now; saving for ${bestOverall.name} would leave too much idle capital under the current spend thresholds.`
        : `${bestAffordable.name} is affordable and pays back in ${formatDuration(bestAffordable.paybackSeconds)}; saving for ${bestOverall.name} would leave too much idle capital under the current spend thresholds.`
    };
  }

  function chooseEfficiencyDecision(snapshot, candidates, config) {
    if (!config.buyAffordablePositiveCps) return null;

    const efficiencyCandidates = (candidates || [])
      .filter((candidate) => isBasicEfficiencyCandidate(candidate, config));
    if (!efficiencyCandidates.length) return null;

    const affordable = efficiencyCandidates
      .filter((candidate) => isEfficiencyPurchaseCandidate(candidate, snapshot, config))
      .sort(compareEfficiencyEvaluations);
    const bestAffordable = affordable[0] || null;
    const target = selectEfficiencyWaitTarget(efficiencyCandidates, bestAffordable, config);

    if (!bestAffordable) {
      if (target && Number.isFinite(target.waitSeconds) && target.waitSeconds <= Math.max(0, Number(config.maxReasonableWaitSeconds) || 0)) {
        return {
          action: isHardReserveBlockedCandidate(target) ? "reserve" : "wait",
          target,
          reason: `${target.name} is the best near-term CpS/cost target and is reachable in ${formatDuration(target.waitSeconds)}.`
        };
      }
      return null;
    }

    const waitDecision = buildEfficiencyWaitDecision(bestAffordable, target, snapshot, config);
    if (waitDecision) return waitDecision;

    const spendable = Math.max(1, Number(snapshot.spendableResource ?? snapshot.resource) || 1);
    const spendRatio = Math.max(0, bestAffordable.cost) / spendable;
    const comparedText = target
      ? `; the next stronger target (${target.name}) is not close enough or is not delayed enough to justify waiting`
      : "";

    return {
      action: "buy",
      candidate: bestAffordable,
      target: bestAffordable,
      comparedWith: target || null,
      reason: `${bestAffordable.name} has the best current CpS/cost efficiency (${formatEfficiency(bestAffordable)}), pays back in ${formatDuration(bestAffordable.paybackSeconds)}, and spends ${(spendRatio * 100).toFixed(1)}% of spendable cookies${comparedText}.`
    };
  }

  function chooseComboPurchaseDecision(snapshot, candidates, config) {
    const remaining = getComboWindowRemainingSeconds(snapshot);
    const allowed = (candidates || [])
      .filter((candidate) => isComboAllowedPurchaseCandidate(candidate, snapshot, config, remaining))
      .sort(compareComboPurchaseEvaluations);

    const selected = allowed[0] || null;
    if (!selected) return null;

    return {
      action: "buy",
      candidate: selected,
      target: selected,
      reason: `${selected.name} is allowed during the active combo window: it improves immediate click/combo/CpS output and does not break hard reserve.`
    };
  }

  function isComboAllowedPurchaseCandidate(candidate, snapshot, config, remainingSeconds) {
    if (!candidate || candidate.virtualAction === "bank") return false;
    if (!candidate.valid || !candidate.canAfford) return false;
    if (!candidate.candidate || typeof candidate.candidate.buy !== "function") return false;
    if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") return false;
    if (candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve) return false;

    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    if (tags.includes("manual-control") || tags.includes("unsafe")) return false;

    const breakdown = candidate.gainBreakdown || buildGainBreakdown(candidate.gainVector);
    const minGain = Math.max(0, Number(config.minCpsGain) || 0);
    if (Number(breakdown.clickGain) > minGain || Number(breakdown.comboEV) > minGain) return true;
    if (candidate.targetClass === "clicking-upgrade" || candidate.targetClass === "cursor-finger") return true;

    const comboRemaining = Math.max(0, Number(remainingSeconds) || 0);
    const paybackLimit = comboRemaining * clamp(Number(config.comboAllowPaybackRatio), 0, 2);
    if (comboRemaining > 0 && Number.isFinite(candidate.paybackSeconds) && candidate.paybackSeconds <= paybackLimit) {
      return [
        "global-cps",
        "kitten-milk",
        "building-specific",
        "grandma-related"
      ].includes(candidate.targetClass) ||
        tags.includes("global-cps") ||
        tags.includes("kitten") ||
        tags.includes("building-tied");
    }

    if (normalizeOptimizationGoal(config.optimizationGoal) === "cps-rush" && comboRemaining > 0) {
      return isBasicEfficiencyCandidate(candidate, config) &&
        Number.isFinite(candidate.paybackSeconds) &&
        candidate.paybackSeconds <= comboRemaining;
    }

    return false;
  }

  function compareComboPurchaseEvaluations(left, right) {
    const leftBreakdown = left.gainBreakdown || buildGainBreakdown(left.gainVector);
    const rightBreakdown = right.gainBreakdown || buildGainBreakdown(right.gainVector);
    const leftImmediate = Math.max(0, Number(leftBreakdown.clickGain) || 0) +
      Math.max(0, Number(leftBreakdown.comboEV) || 0) +
      Math.max(0, Number(leftBreakdown.displayedCpsGain) || 0);
    const rightImmediate = Math.max(0, Number(rightBreakdown.clickGain) || 0) +
      Math.max(0, Number(rightBreakdown.comboEV) || 0) +
      Math.max(0, Number(rightBreakdown.displayedCpsGain) || 0);
    if (rightImmediate !== leftImmediate) return rightImmediate - leftImmediate;
    return compareEfficiencyEvaluations(left, right);
  }

  function getComboWindowRemainingSeconds(snapshot) {
    const buffs = snapshot && snapshot.specialState && Array.isArray(snapshot.specialState.buffs)
      ? snapshot.specialState.buffs
      : [];
    const comboNames = new Set(((snapshot && snapshot.specialState && snapshot.specialState.comboBuffs) || []).map((name) => String(name)));
    const comboBuffs = buffs.filter((buff) => comboNames.has(String(buff.name)));
    const values = (comboBuffs.length ? comboBuffs : buffs)
      .map((buff) => Number(buff.timeSeconds) || 0)
      .filter((seconds) => seconds > 0);
    return values.length ? Math.max(...values) : 0;
  }

  function buildEfficiencyWaitDecision(affordableCandidate, targetCandidate, snapshot, config) {
    if (!affordableCandidate || !targetCandidate) return null;

    const currentScore = getEfficiencyScore(affordableCandidate);
    const targetScore = getEfficiencyScore(targetCandidate);
    if (currentScore <= 0 || targetScore <= 0) return null;

    const scoreAdvantage = targetScore / currentScore - 1;
    const minAdvantage = Math.max(0, Number(config.efficiencyWaitTargetMinAdvantageRatio) || 0);
    if (scoreAdvantage < minAdvantage) return null;

    const targetWait = Math.max(0, Number(targetCandidate.waitSeconds) || 0);
    const maxTargetWait = Math.max(0, Number(config.efficiencyWaitTargetMaxSeconds) || 0);
    if (maxTargetWait > 0 && targetWait > maxTargetWait) return null;

    const delayIfBuy = projectedDelayIfBuy(affordableCandidate, targetCandidate, snapshot);
    if (!Number.isFinite(delayIfBuy) || delayIfBuy <= 0) return null;

    const seriousDelaySeconds = Math.max(0, Number(config.efficiencyWaitSeriousDelaySeconds) || 0);
    const delayRatio = Math.max(0, Number(config.efficiencyWaitDelayRatio) || 0);
    const seriousDelay = delayIfBuy >= seriousDelaySeconds ||
      (targetWait > 0 && delayIfBuy >= targetWait * delayRatio);
    if (!seriousDelay) return null;

    return {
      action: isHardReserveBlockedCandidate(targetCandidate) ? "reserve" : "wait",
      target: targetCandidate,
      comparedWith: affordableCandidate,
      reason: `${targetCandidate.name} is reachable in ${formatDuration(targetWait)}, has ${(scoreAdvantage * 100).toFixed(1)}% better CpS/cost than ${affordableCandidate.name}, and buying now would delay it by ${formatDuration(delayIfBuy)}.`
    };
  }

  function isHardReserveBlockedCandidate(candidate) {
    return Boolean(candidate &&
      candidate.purchaseAvailable &&
      !candidate.canAfford &&
      candidate.reserveStatus &&
      candidate.reserveStatus.breaksHardReserve);
  }

  function selectEfficiencyWaitTarget(candidates, affordableCandidate, config) {
    const maxWait = Math.max(0, Number(config.efficiencyWaitTargetMaxSeconds) || 0);
    const minAdvantage = Math.max(0, Number(config.efficiencyWaitTargetMinAdvantageRatio) || 0);
    const affordableScore = getEfficiencyScore(affordableCandidate);

    return (candidates || [])
      .filter((candidate) => {
        if (!candidate || candidate.canAfford) return false;
        if (!Number.isFinite(candidate.waitSeconds) || candidate.waitSeconds <= 0) return false;
        if (maxWait > 0 && candidate.waitSeconds > maxWait) return false;
        if (affordableScore > 0 && getEfficiencyScore(candidate) < affordableScore * (1 + minAdvantage)) return false;
        return true;
      })
      .sort(compareEfficiencyTargets)[0] || null;
  }

  function compareEfficiencyTargets(left, right) {
    const efficiency = compareEfficiencyEvaluations(left, right);
    if (efficiency !== 0) return efficiency;
    if (left.waitSeconds !== right.waitSeconds) return left.waitSeconds - right.waitSeconds;
    return compareEvaluations(left, right);
  }

  function isEfficiencyPurchaseCandidate(candidate, snapshot, config) {
    if (!isBasicEfficiencyCandidate(candidate, config)) return false;
    if (!candidate.canAfford) return false;
    if (candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve) return false;

    const maxSpendRatio = clamp(Number(config.efficiencyMaxSpendRatio), 0, 1);
    if (maxSpendRatio > 0) {
      const spendable = Math.max(0, Number(snapshot && (snapshot.spendableResource ?? snapshot.resource)) || 0);
      if (spendable <= 0 || candidate.cost > spendable * maxSpendRatio) return false;
    }

    return true;
  }

  function isBasicEfficiencyCandidate(candidate, config) {
    if (!candidate || candidate.virtualAction === "bank") return false;
    if (!candidate.valid) return false;
    if (!candidate.candidate || typeof candidate.candidate.buy !== "function") return false;
    if (!Number.isFinite(candidate.cost) || candidate.cost <= 0) return false;
    if (!Number.isFinite(candidate.paybackSeconds)) return false;
    if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") return false;
    if (!(Number(candidate.cpsGain) > Math.max(0, Number(config.minCpsGain) || 0))) return false;
    if (getEfficiencyScore(candidate) <= 0) return false;

    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    if (tags.includes("manual-control") || tags.includes("unsafe")) return false;

    if (
      candidate.horizonStatus &&
      candidate.horizonStatus.compressedByAscension &&
      !["ascension", "minigame-unlock"].includes(candidate.targetClass) &&
      candidate.paybackSeconds > Math.max(0, Number(candidate.horizonStatus.effectiveSeconds) || 0)
    ) {
      return false;
    }

    return isEfficiencyProductionCandidate(candidate);
  }

  function isEfficiencyProductionCandidate(candidate) {
    if (isIdleCapitalProductionCandidate(candidate)) return true;
    const targetClass = candidate && candidate.targetClass;
    const tags = Array.isArray(candidate && candidate.tags) ? candidate.tags : [];
    return targetClass === "clicking-upgrade" ||
      tags.includes("clicking") ||
      tags.includes("production");
  }

  function formatEfficiency(candidate) {
    const score = getEfficiencyScore(candidate);
    if (!Number.isFinite(score) || score <= 0) return "0 CpS/cookie";
    return `${score.toExponential(3)} CpS/cookie`;
  }

  function shouldChooseBankAction(bankAction, purchaseCandidate, config) {
    if (!bankAction || !bankAction.eligible) return false;
    if (!Number.isFinite(bankAction.waitSeconds)) return false;
    const maxWait = Math.max(0, Number(config.bankActionMaxWaitSeconds) || 0);
    if (maxWait > 0 && bankAction.waitSeconds > maxWait) return false;
    if (!purchaseCandidate) return true;

    const goal = normalizeOptimizationGoal(config.optimizationGoal);
    const progress = bankAction.reserveStatus && Number.isFinite(Number(bankAction.reserveStatus.reserveProgress))
      ? Number(bankAction.reserveStatus.reserveProgress)
      : Number(bankAction.reserveProgress) || 0;
    const purchaseIsSafeProduction = purchaseCandidate.canAfford &&
      !(purchaseCandidate.reserveStatus && purchaseCandidate.reserveStatus.breaksHardReserve) &&
      getEfficiencyScore(purchaseCandidate) > 0 &&
      isEfficiencyProductionCandidate(purchaseCandidate);

    if (goal === "cps-rush" && purchaseIsSafeProduction) {
      const minProgress = clamp01(Number(config.cpsRushBankActionMinProgress) || 0.9);
      const comboActive = Boolean(bankAction.riskFlags && bankAction.riskFlags.includes("combo-window-active"));
      if (progress < minProgress && !comboActive) return false;
    }

    const ratio = goal === "cps-rush"
      ? Math.max(Number(config.cpsRushBankActionScoreRatio) || 0, Number(config.bankActionScoreRatio) || 1)
      : Math.max(0, Number(config.bankActionScoreRatio) || 1);
    const purchaseScore = Math.max(0.000001, Number(purchaseCandidate.valueScore) || 0);
    return bankAction.valueScore >= purchaseScore * ratio;
  }

  function selectBestWithHysteresis(sortedCandidates, config) {
    if (!Array.isArray(sortedCandidates) || !sortedCandidates.length) return null;
    const best = sortedCandidates[0];
    const ratio = Math.max(0, Number(config.targetSwitchHysteresisRatio) || 0);
    const ttlMs = Math.max(0, Number(config.targetIntentTtlMs) || 0);
    if (ratio <= 0 || ttlMs <= 0 || !state.lastDecision || !state.lastDecision.timestamp) return best;

    const previousTarget = state.lastDecision.decision && state.lastDecision.decision.target;
    if (!previousTarget || !previousTarget.id || previousTarget.id === best.id) return best;

    const previousTime = Date.parse(state.lastDecision.timestamp);
    if (!Number.isFinite(previousTime) || Date.now() - previousTime > ttlMs) return best;

    const previous = sortedCandidates.find((candidate) => candidate.id === previousTarget.id);
    if (!previous || !previous.eligible) return best;
    if (previous.valueScore <= 0) return best;

    const requiredSwitchScore = previous.valueScore * (1 + ratio);
    return best.valueScore >= requiredSwitchScore ? best : previous;
  }

  function evaluateCandidate(candidate, snapshot, config) {
    if (candidate && candidate.virtualAction === "bank") {
      return evaluateVirtualBankCandidate(candidate, snapshot, config);
    }

    const cost = Number(candidate.cost);
    const spendableResource = Math.max(0, Number(snapshot.spendableResource ?? snapshot.resource) || 0);
    const resource = Math.max(0, Number(snapshot.resource) || 0);
    const fallbackCpsGain = Number(candidate.rawCpsGain ?? candidate.cpsGain);
    const rawGainVector = normalizeGainVector(candidate.gainVector, fallbackCpsGain);
    const confidence = normalizeConfidence(candidate.confidence);
    const confidenceMultiplier = getConfidenceMultiplier(confidence, config);
    const gainVector = scaleGainVector(rawGainVector, confidenceMultiplier);
    const gainBreakdown = buildGainBreakdown(gainVector);
    const modeStatus = snapshot.modeStatus || buildModeStatus(config);
    const weights = modeStatus.weights || getModeWeights(modeStatus.mode, modeStatus.onlineFraction, modeStatus.attentionRate);
    const rawCpsGain = calculateWeightedSteadyGain(rawGainVector, weights);
    const cpsGain = calculateWeightedSteadyGain(gainVector, weights);
    const purchaseAvailable = candidate.purchaseAvailable == null
      ? (candidate.canAfford == null ? resource >= cost : Boolean(candidate.canAfford))
      : Boolean(candidate.purchaseAvailable);
    const targetClass = candidate.targetClass || classifyTargetFromTags(candidate.type, candidate.tags);
    const horizonSeconds = snapshot.horizonStatus
      ? snapshot.horizonStatus.effectiveSeconds
      : getEffectivePlanningHorizonSeconds(config);
    const reserveStatus = buildCandidateReserveStatus(cost, resource, snapshot.reserveStatus);
    const reserveBreakAllowed = canBreakHardReserve(candidate, targetClass, confidence, snapshot, config);
    const canAfford = purchaseAvailable &&
      (spendableResource >= cost || (reserveStatus.breaksHardReserve && reserveBreakAllowed && resource >= cost));
    const missingResource = canAfford ? 0 : Math.max(0, cost - spendableResource);
    const waitSeconds = missingResource === 0 ? 0 : estimateTimeToEarn(missingResource, snapshot, 0);
    const activeSeconds = Math.max(0, horizonSeconds - waitSeconds);
    const expectedValueGain = calculateExpectedValueGain(gainVector, weights, activeSeconds);
    const paybackSeconds = cpsGain > 0 ? cost / cpsGain : Infinity;
    const reservePenalty = calculateReservePenalty(reserveStatus, reserveBreakAllowed, config);
    const riskPenalty = calculateRiskPenalty(confidence, cost, targetClass, candidate.tags);
    const ascensionPenalty = calculateAscensionPenalty(targetClass, paybackSeconds, cost, snapshot.horizonStatus);
    const comboOpportunityCost = calculateComboOpportunityCost(targetClass, cost, snapshot.specialState);
    const cpsPerCost = cost > 0 && cpsGain > 0 ? cpsGain / cost : 0;
    const efficiencyScore = calculateEfficiencyScore(cpsPerCost, confidence, reserveStatus, config);
    const opportunityCost = 0;
    const totalPenalty = opportunityCost + riskPenalty + reservePenalty + ascensionPenalty + comboOpportunityCost;
    const netGainAtHorizon = expectedValueGain.total - totalPenalty - cost;
    const roiAtHorizon = cost > 0 ? netGainAtHorizon / cost : Infinity;
    const timeDiscount = Math.max(0, 1 - waitSeconds / Math.max(1, horizonSeconds));
    const costExponent = clamp(Number(config.costExponent), 0.1, 1.2);
    const valueScore = timeDiscount * (expectedValueGain.total - totalPenalty) / Math.pow(Math.max(1, cost), costExponent);

    const result = {
      id: candidate.id,
      name: candidate.name || candidate.id || "Unnamed candidate",
      type: candidate.type || "item",
      targetClass,
      candidate,
      cost,
      cpsGain,
      rawCpsGain,
      adjustedCpsGain: cpsGain,
      canAfford,
      purchaseAvailable,
      confidence,
      confidenceMultiplier,
      tags: Array.isArray(candidate.tags) ? candidate.tags.slice() : [],
      estimate: candidate.estimate || "provided",
      rawGainVector,
      gainVector,
      gainBreakdown,
      expectedValueGain,
      waitSeconds,
      paybackSeconds,
      cpsPerCost,
      efficiencyScore,
      breakEvenSeconds: waitSeconds + paybackSeconds,
      netGainAtHorizon,
      roiAtHorizon,
      valueScore,
      totalScore: valueScore,
      timeDiscount,
      opportunityCost,
      riskPenalty,
      reservePenalty,
      ascensionPenalty,
      comboOpportunityCost,
      reserveStatus,
      horizonStatus: snapshot.horizonStatus || null,
      mode: modeStatus.mode,
      riskFlags: collectRiskFlags(confidence, reserveStatus, snapshot, targetClass, candidate.tags),
      valid: false,
      eligible: false,
      deployable: false,
      skipReason: ""
    };

    if (isBlacklistedCandidate(result, config)) {
      result.skipReason = "Candidate is blacklisted by configuration.";
      return result;
    }

    const purchaseFailure = getActivePurchaseFailure(result.id);
    if (purchaseFailure) {
      result.skipReason = `Candidate is cooling down after ${purchaseFailure.failureCount} failed purchase attempt(s): ${purchaseFailure.message || "purchase failed"}.`;
      result.riskFlags.push("purchase-failure-cooldown");
      return result;
    }

    if (confidence === "unsafe" && !isForceBuyCandidate(result, config)) {
      result.skipReason = "Unsafe candidates are never auto-purchased.";
      return result;
    }

    if (
      confidence === "unknown" &&
      !config.allowUnknownUpgradePurchase &&
      !isWhitelistedCandidate(result, config) &&
      !isForceBuyCandidate(result, config)
    ) {
      result.skipReason = "Unknown confidence candidates are disabled by configuration.";
      return result;
    }

    if (!Number.isFinite(cost) || cost < 0) {
      result.skipReason = "Cost is missing or invalid.";
      return result;
    }

    if (isForceBuyCandidate(result, config) && candidate.buy && typeof candidate.buy === "function") {
      result.valid = true;
      result.eligible = true;
      result.skipReason = "";
      return result;
    }

    if (!hasModeledGain(rawGainVector, expectedValueGain, config)) {
      result.skipReason = "No modeled expected value is available for this candidate.";
      return result;
    }

    if (!Number.isFinite(expectedValueGain.total) || expectedValueGain.total <= 0) {
      result.skipReason = `Risk-adjusted expected value is too small at confidence "${confidence}".`;
      return result;
    }

    result.valid = true;

    if (!candidate.buy || typeof candidate.buy !== "function") {
      result.skipReason = "Candidate has no safe click action.";
      return result;
    }

    if (
      config.buyAffordablePositiveCps &&
      canDeployCandidate(result, config)
    ) {
      result.deployable = true;
    }

    if (!Number.isFinite(waitSeconds) || waitSeconds > config.maxReasonableWaitSeconds) {
      result.skipReason = "Wait time is too long.";
      return result;
    }

    if (!isStrategicCandidate(result) && (!Number.isFinite(paybackSeconds) || paybackSeconds > config.maxPaybackSeconds)) {
      result.skipReason = "Payback time is too long.";
      return result;
    }

    if (netGainAtHorizon < cost * config.minNetGainRatio) {
      result.skipReason = "Net gain inside the planning horizon is too low.";
      return result;
    }

    const strategicSkipReason = getStrategicEligibilitySkipReason(result, config);
    if (strategicSkipReason) {
      result.skipReason = strategicSkipReason;
      return result;
    }

    result.eligible = true;
    return result;
  }

  function evaluateVirtualBankCandidate(candidate, snapshot, config) {
    const cost = Math.max(1, Number(candidate.reserveShortfall || candidate.cost) || 1);
    const modeStatus = snapshot.modeStatus || buildModeStatus(config);
    const weights = modeStatus.weights || getModeWeights(modeStatus.mode, modeStatus.onlineFraction, modeStatus.attentionRate);
    const gainVector = normalizeGainVector(candidate.gainVector, 0);
    const strategicValue = Math.max(0, Number(candidate.bankStrategicValue) || calculateExpectedValueGain(gainVector, weights, 0).total);
    const waitSeconds = Number.isFinite(Number(candidate.virtualWaitSeconds))
      ? Math.max(0, Number(candidate.virtualWaitSeconds))
      : Infinity;
    const horizonSeconds = snapshot.horizonStatus
      ? snapshot.horizonStatus.effectiveSeconds
      : getEffectivePlanningHorizonSeconds(config);
    const timeDiscount = Math.max(0, 1 - waitSeconds / Math.max(1, horizonSeconds));
    const costExponent = clamp(Number(config.costExponent), 0.1, 1.2);
    const progress = clamp01(Number(candidate.reserveProgress));
    const valueScore = timeDiscount * strategicValue / Math.pow(Math.max(1, cost), costExponent);
    const reserveStatus = {
      hardReserve: snapshot.reserveStatus ? snapshot.reserveStatus.hardReserve : 0,
      softReserve: snapshot.reserveStatus ? snapshot.reserveStatus.softReserve : 0,
      reserveTarget: Math.max(0, Number(candidate.reserveTarget) || 0),
      reserveProgress: progress,
      reservePenaltyRatio: snapshot.reserveStatus ? snapshot.reserveStatus.reservePenaltyRatio : 0,
      reserveStrength: snapshot.reserveStatus ? snapshot.reserveStatus.reserveStrength : 1,
      reserveStage: snapshot.reserveStatus ? snapshot.reserveStatus.reserveStage : "unknown",
      reserveModeReason: snapshot.reserveStatus ? snapshot.reserveStatus.reserveModeReason : "",
      source: snapshot.reserveStatus ? snapshot.reserveStatus.source : "virtual-bank",
      bankAfter: Math.max(0, Number(snapshot.resource) || 0),
      hardShortfall: 0,
      softShortfall: Math.max(0, Number(candidate.reserveShortfall) || 0),
      breaksHardReserve: false,
      breaksSoftReserve: true
    };

    const result = {
      id: candidate.id,
      name: candidate.name || "Hold bank reserve",
      type: candidate.type || "virtual-bank",
      virtualAction: "bank",
      targetClass: "bank-reserve",
      candidate,
      cost,
      cpsGain: 0,
      rawCpsGain: 0,
      adjustedCpsGain: 0,
      canAfford: false,
      purchaseAvailable: false,
      confidence: normalizeConfidence(candidate.confidence),
      confidenceMultiplier: getConfidenceMultiplier(normalizeConfidence(candidate.confidence), config),
      tags: Array.isArray(candidate.tags) ? candidate.tags.slice() : [],
      estimate: candidate.estimate || "virtual-bank",
      rawGainVector: gainVector,
      gainVector,
      expectedValueGain: {
        total: strategicValue,
        activeSeconds: Math.max(0, horizonSeconds - waitSeconds),
        steadyRate: 0,
        strategicValue,
        weightedRate: createGainVector({}),
        weightedStrategic: { combo: strategicValue },
        vector: gainVector
      },
      waitSeconds,
      paybackSeconds: Infinity,
      breakEvenSeconds: Infinity,
      netGainAtHorizon: strategicValue,
      roiAtHorizon: strategicValue / cost,
      valueScore,
      totalScore: valueScore,
      timeDiscount,
      opportunityCost: 0,
      riskPenalty: 0,
      reservePenalty: 0,
      ascensionPenalty: 0,
      comboOpportunityCost: 0,
      reserveStatus,
      horizonStatus: snapshot.horizonStatus || null,
      mode: modeStatus.mode,
      riskFlags: ["virtual-bank-action", "golden-cookie-bank"],
      valid: true,
      eligible: Number.isFinite(waitSeconds) &&
        waitSeconds <= Math.max(0, Number(config.bankActionMaxWaitSeconds) || Infinity) &&
        strategicValue > 0 &&
        valueScore > 0,
      deployable: false,
      skipReason: ""
    };

    if (!result.eligible) {
      result.skipReason = "Bank reserve action is not close or valuable enough under current wait limits.";
    }

    return result;
  }

  function buildGainBreakdown(gainVector) {
    const gains = createGainVector(gainVector);
    return {
      displayedCpsGain: gains.passive,
      passiveCpsGain: gains.passive,
      clickGain: gains.click,
      goldenCookieEV: gains.gcEV,
      comboEV: gains.combo,
      wrinklerEV: gains.wrinkler,
      seasonEV: gains.season,
      minigameEV: gains.minigame,
      ascensionEV: gains.ascension,
      offlineEV: gains.offline
    };
  }

  function compareEvaluations(left, right) {
    if (right.valueScore !== left.valueScore) return right.valueScore - left.valueScore;
    if (left.paybackSeconds !== right.paybackSeconds) return left.paybackSeconds - right.paybackSeconds;
    return right.netGainAtHorizon - left.netGainAtHorizon;
  }

  function compareDeployableEvaluations(left, right, config) {
    if (left.eligible !== right.eligible) return left.eligible ? -1 : 1;
    if (config.deployableSortMode === "payback-first") {
      if (left.paybackSeconds !== right.paybackSeconds) return left.paybackSeconds - right.paybackSeconds;
      if (right.valueScore !== left.valueScore) return right.valueScore - left.valueScore;
      return right.netGainAtHorizon - left.netGainAtHorizon;
    }

    if (right.valueScore !== left.valueScore) return right.valueScore - left.valueScore;
    if (left.paybackSeconds !== right.paybackSeconds) return left.paybackSeconds - right.paybackSeconds;
    return right.netGainAtHorizon - left.netGainAtHorizon;
  }

  function compareEfficiencyEvaluations(left, right) {
    const leftEfficiency = getEfficiencyScore(left);
    const rightEfficiency = getEfficiencyScore(right);
    if (rightEfficiency !== leftEfficiency) return rightEfficiency - leftEfficiency;
    if (left.paybackSeconds !== right.paybackSeconds) return left.paybackSeconds - right.paybackSeconds;
    if (right.cpsGain !== left.cpsGain) return right.cpsGain - left.cpsGain;
    return compareEvaluations(left, right);
  }

  function calculateEfficiencyScore(cpsPerCost, confidence, reserveStatus, config) {
    let score = Math.max(0, Number(cpsPerCost) || 0);
    if (score <= 0) return 0;

    if (confidence === "unknown" || confidence === "unsafe") return 0;
    if (confidence === "heuristic") score *= 0.7;

    if (reserveStatus && reserveStatus.breaksSoftReserve) {
      const softShortfall = Math.max(0, Number(reserveStatus.softShortfall) || 0);
      const bankAfter = Math.max(0, Number(reserveStatus.bankAfter) || 0);
      const reserveBase = Math.max(1, bankAfter + softShortfall);
      const shortfallRatio = clamp(softShortfall / reserveBase, 0, 1);
      const penaltyRatio = clamp(Number(config.efficiencySoftReservePenaltyRatio), 0, 0.95);
      score *= Math.max(0.1, 1 - shortfallRatio * penaltyRatio);
    }

    return score;
  }

  function getEfficiencyScore(candidate) {
    return Math.max(0, Number(candidate && candidate.efficiencyScore) || 0);
  }

  function createGainVector(values) {
    return {
      passive: Number(values && values.passive) || 0,
      click: Number(values && values.click) || 0,
      gcEV: Number(values && values.gcEV) || 0,
      combo: Number(values && values.combo) || 0,
      wrinkler: Number(values && values.wrinkler) || 0,
      season: Number(values && values.season) || 0,
      ascension: Number(values && values.ascension) || 0,
      minigame: Number(values && values.minigame) || 0,
      offline: Number(values && values.offline) || 0
    };
  }

  function normalizeGainVector(vector, fallbackPassiveGain) {
    if (vector && typeof vector === "object") return createGainVector(vector);
    return createGainVector({ passive: Number(fallbackPassiveGain) || 0 });
  }

  function scaleGainVector(vector, multiplier) {
    const scale = Math.max(0, Number(multiplier) || 0);
    const output = {};
    for (const [key, value] of Object.entries(createGainVector(vector))) {
      output[key] = value * scale;
    }
    return output;
  }

  function calculateWeightedSteadyGain(vector, weights) {
    const gains = createGainVector(vector);
    const modeWeights = weights || {};
    return gains.passive * (modeWeights.passive ?? 1) +
      gains.click * (modeWeights.click ?? 0) +
      gains.gcEV * (modeWeights.gcEV ?? 0) +
      gains.wrinkler * (modeWeights.wrinkler ?? 0) +
      gains.offline * (modeWeights.offline ?? 0);
  }

  function calculateExpectedValueGain(vector, weights, activeSeconds) {
    const gains = createGainVector(vector);
    const seconds = Math.max(0, Number(activeSeconds) || 0);
    const modeWeights = weights || {};
    const weightedRate = {
      passive: gains.passive * (modeWeights.passive ?? 1),
      click: gains.click * (modeWeights.click ?? 0),
      gcEV: gains.gcEV * (modeWeights.gcEV ?? 0),
      wrinkler: gains.wrinkler * (modeWeights.wrinkler ?? 0),
      offline: gains.offline * (modeWeights.offline ?? 0)
    };
    const steadyRate = Object.values(weightedRate).reduce((sum, value) => sum + value, 0);
    const weightedStrategic = {
      combo: gains.combo * (modeWeights.combo ?? 0),
      season: gains.season * (modeWeights.season ?? 0),
      ascension: gains.ascension * (modeWeights.ascension ?? 0),
      minigame: gains.minigame * (modeWeights.minigame ?? 0)
    };
    const strategicValue = Object.values(weightedStrategic).reduce((sum, value) => sum + value, 0);

    return {
      total: steadyRate * seconds + strategicValue,
      activeSeconds: seconds,
      steadyRate,
      strategicValue,
      weightedRate,
      weightedStrategic,
      vector: gains
    };
  }

  function hasModeledGain(vector, expectedValueGain, config) {
    const gains = createGainVector(vector);
    const rateGain = Math.abs(gains.passive) + Math.abs(gains.click) + Math.abs(gains.gcEV) + Math.abs(gains.wrinkler) + Math.abs(gains.offline);
    const strategicGain = Math.abs(gains.combo) + Math.abs(gains.season) + Math.abs(gains.ascension) + Math.abs(gains.minigame);
    return rateGain >= config.minCpsGain ||
      strategicGain > 0 ||
      (expectedValueGain && Number.isFinite(expectedValueGain.total) && expectedValueGain.total > 0);
  }

  function classifyTargetFromTags(type, tags) {
    const tagSet = Array.isArray(tags) ? tags : [];
    if (tagSet.includes("kitten") || tagSet.includes("milk")) return "kitten-milk";
    if (tagSet.includes("golden-cookie")) return "golden-cookie-upgrade";
    if (tagSet.includes("combo")) return "combo-upgrade";
    if (tagSet.includes("season")) return "season-upgrade";
    if (tagSet.includes("minigame")) return "minigame-unlock";
    if (tagSet.includes("grandmapocalypse") || tagSet.includes("wrinkler")) return "grandmapocalypse";
    if (tagSet.includes("cursor-finger")) return "cursor-finger";
    if (tagSet.includes("global-cps")) return "global-cps";
    if (tagSet.includes("building-tied")) return "building-specific";
    if (type === "building") return "building";
    return type || "item";
  }

  function buildCandidateReserveStatus(cost, resource, reserveStatus) {
    const hardReserve = reserveStatus ? Number(reserveStatus.hardReserve) || 0 : 0;
    const softReserve = reserveStatus ? Number(reserveStatus.softReserve) || 0 : hardReserve;
    const reserveTarget = reserveStatus ? Number(reserveStatus.reserveTarget) || 0 : Math.max(hardReserve, softReserve);
    const reserveProgress = reserveStatus && Number.isFinite(Number(reserveStatus.reserveProgress))
      ? Number(reserveStatus.reserveProgress)
      : 1;
    const reservePenaltyRatio = reserveStatus && Number.isFinite(Number(reserveStatus.reservePenaltyRatio))
      ? Math.max(0, Number(reserveStatus.reservePenaltyRatio))
      : 0;
    const reserveStrength = reserveStatus && Number.isFinite(Number(reserveStatus.reserveStrength))
      ? Math.max(0, Number(reserveStatus.reserveStrength))
      : 1;
    const bankAfter = Math.max(0, Number(resource) || 0) - (Number(cost) || 0);
    const hardShortfall = Math.max(0, hardReserve - bankAfter);
    const softShortfall = Math.max(0, softReserve - bankAfter);
    return {
      hardReserve,
      softReserve,
      reserveTarget,
      reserveProgress,
      reservePenaltyRatio,
      reserveStrength,
      reserveStage: reserveStatus ? reserveStatus.reserveStage : "unknown",
      reserveModeReason: reserveStatus ? reserveStatus.reserveModeReason : "",
      source: reserveStatus ? reserveStatus.source : "none",
      bankAfter,
      hardShortfall,
      softShortfall,
      breaksHardReserve: hardShortfall > 0,
      breaksSoftReserve: softShortfall > 0
    };
  }

  function canBreakHardReserve(candidate, targetClass, confidence, snapshot, config) {
    if (isForceBuyCandidate(candidate, config)) return true;
    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    if (tags.includes("critical")) return true;
    if (confidence === "unknown" || confidence === "unsafe") return false;
    if (tags.includes("reserve-break-exception")) return true;
    if (targetClass === "golden-cookie-upgrade" && isTrustedStrategicConfidence(confidence, tags)) return true;
    if ((targetClass === "kitten-milk" || targetClass === "global-cps") && isTrustedProductionConfidence(confidence)) return true;
    if (targetClass === "minigame-unlock" && isTrustedStrategicConfidence(confidence, tags)) return true;
    if (snapshot && snapshot.stageStatus && snapshot.stageStatus.stage === "near-ascension" && tags.includes("ascension")) return true;
    return false;
  }

  function isTrustedProductionConfidence(confidence) {
    return confidence === "exact" || confidence === "high" || confidence === "parsed";
  }

  function isTrustedStrategicConfidence(confidence, tags) {
    const tagSet = Array.isArray(tags) ? tags : [];
    return confidence === "exact" ||
      confidence === "high" ||
      confidence === "parsed" ||
      (confidence === "heuristic" && tagSet.includes("reserve-break-exception"));
  }

  function calculateReservePenalty(reserveStatus, reserveBreakAllowed, config) {
    if (!reserveStatus) return 0;
    const softRatio = Number.isFinite(Number(reserveStatus.reservePenaltyRatio))
      ? Math.max(0, Number(reserveStatus.reservePenaltyRatio))
      : Math.max(0, Number(config.softReservePenaltyRatio) || 0);
    let penalty = reserveStatus.softShortfall * softRatio;
    if (reserveStatus.breaksHardReserve && reserveBreakAllowed) {
      penalty += reserveStatus.hardShortfall;
    }
    return penalty;
  }

  function calculateRiskPenalty(confidence, cost, targetClass, tags) {
    const costValue = Math.max(0, Number(cost) || 0);
    const tagSet = Array.isArray(tags) ? tags : [];
    const strategic = isStrategicTarget(targetClass, tagSet);
    if (confidence === "unsafe") return Infinity;
    if (confidence === "unknown") return costValue * 2;
    if (confidence === "heuristic") {
      let ratio = strategic ? 0.28 : 0.08;
      if (tagSet.includes("clicking") || targetClass === "clicking-upgrade") ratio += 0.08;
      if (tagSet.includes("golden-cookie") || tagSet.includes("season")) ratio += 0.06;
      return costValue * ratio;
    }
    if (confidence === "parsed") return costValue * (strategic ? 0.06 : 0.015);
    if (confidence === "high" && strategic) return costValue * 0.015;
    return 0;
  }

  function calculateAscensionPenalty(targetClass, paybackSeconds, cost, horizonStatus) {
    if (!horizonStatus || !horizonStatus.compressedByAscension) return 0;
    if (targetClass === "ascension" || targetClass === "minigame-unlock") return 0;
    const horizon = Math.max(1, Number(horizonStatus.effectiveSeconds) || 1);
    if (!Number.isFinite(paybackSeconds) || paybackSeconds <= horizon) return 0;
    return Math.max(0, Number(cost) || 0) * Math.min(1, (paybackSeconds - horizon) / horizon) * 0.75;
  }

  function calculateComboOpportunityCost(targetClass, cost, specialState) {
    if (!specialState || !specialState.comboWindowActive) return 0;
    if (targetClass === "golden-cookie-upgrade" || targetClass === "combo-upgrade" || targetClass === "clicking-upgrade" || targetClass === "cursor-finger") return 0;
    return Math.max(0, Number(cost) || 0) * 0.15;
  }

  function isStrategicCandidate(candidate) {
    if (!candidate) return false;
    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    return isStrategicTarget(candidate.targetClass || "", tags);
  }

  function isStrategicTarget(targetClass, tags) {
    const tagSet = Array.isArray(tags) ? tags : [];
    return [
      "golden-cookie-upgrade",
      "combo-upgrade",
      "season-upgrade",
      "minigame-unlock",
      "grandmapocalypse"
    ].includes(targetClass) ||
      tagSet.includes("strategic") ||
      tagSet.includes("golden-cookie") ||
      tagSet.includes("season") ||
      tagSet.includes("minigame") ||
      tagSet.includes("wrinkler");
  }

  function canDeployCandidate(candidate, config) {
    if (!candidate || !candidate.canAfford) return false;
    if (!candidate.candidate || typeof candidate.candidate.buy !== "function") return false;
    if (isForceBuyCandidate(candidate, config)) return true;

    const minGain = Math.max(0, Number(config.minCpsGain) || 0);
    if (!(Number(candidate.cpsGain) > minGain)) return false;
    if (candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve) return false;
    if (
      candidate.horizonStatus &&
      candidate.horizonStatus.compressedByAscension &&
      !["ascension", "minigame-unlock"].includes(candidate.targetClass) &&
      candidate.paybackSeconds > Math.max(0, Number(candidate.horizonStatus.effectiveSeconds) || 0)
    ) {
      return false;
    }

    const strategic = isStrategicCandidate(candidate);
    if (!strategic) {
      return Number.isFinite(candidate.paybackSeconds) &&
        getEfficiencyScore(candidate) > 0 &&
        isEfficiencyProductionCandidate(candidate);
    }

    if (candidate.netGainAtHorizon <= 0) return false;
    if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") return false;

    const requiredRatio = getStrategicNetGainRatio(candidate);
    if (candidate.netGainAtHorizon < candidate.cost * requiredRatio) return false;

    if (candidate.confidence === "heuristic") {
      const hasStableRate = candidate.expectedValueGain &&
        candidate.expectedValueGain.steadyRate > Math.max(0, Number(config.minCpsGain) || 0);
      if (!hasStableRate) return false;
      if (candidate.reserveStatus && candidate.reserveStatus.breaksSoftReserve) return false;
    }

    return true;
  }

  function selectIdleCapitalCandidate(candidates, snapshot, config) {
    if (!config.buyAffordablePositiveCps) return null;

    const spendableResource = Math.max(0, Number(snapshot && (snapshot.spendableResource ?? snapshot.resource)) || 0);
    if (spendableResource <= 0) return null;

    const maxSpendRatio = clamp(Number(config.idleCapitalMaxSpendRatio), 0, 1);
    const maxCost = maxSpendRatio > 0 ? spendableResource * maxSpendRatio : spendableResource;
    const minGain = Math.max(0, Number(config.minCpsGain) || 0);

    return (candidates || [])
      .filter((candidate) => {
        if (!candidate || candidate.virtualAction === "bank") return false;
        if (!candidate.valid || !candidate.canAfford) return false;
        if (!candidate.candidate || typeof candidate.candidate.buy !== "function") return false;
        if (!(Number(candidate.cpsGain) > minGain)) return false;
        if (!Number.isFinite(candidate.cost) || candidate.cost < 0 || candidate.cost > maxCost) return false;
        if (candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve) return false;
        return isIdleCapitalProductionCandidate(candidate);
      })
      .sort(compareEvaluations)[0] || null;
  }

  function isIdleCapitalProductionCandidate(candidate) {
    const targetClass = candidate && candidate.targetClass;
    const tags = Array.isArray(candidate && candidate.tags) ? candidate.tags : [];
    if (tags.includes("manual-control") || tags.includes("unsafe")) return false;
    if (candidate.confidence === "unknown" || candidate.confidence === "unsafe") return false;

    return [
      "building",
      "building-bundle",
      "threshold-bundle",
      "building-specific",
      "global-cps",
      "kitten-milk",
      "cursor-finger",
      "grandma-related"
    ].includes(targetClass) ||
      tags.includes("building") ||
      tags.includes("global-cps") ||
      tags.includes("kitten") ||
      tags.includes("milk");
  }

  function getStrategicEligibilitySkipReason(candidate, config) {
    if (!isStrategicCandidate(candidate)) return "";
    if (isForceBuyCandidate(candidate, config) || isWhitelistedCandidate(candidate, config)) return "";
    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    const hardReserveException = tags.includes("critical") ||
      tags.includes("reserve-break-exception") ||
      (
        (candidate.targetClass === "golden-cookie-upgrade" || candidate.targetClass === "minigame-unlock") &&
        isTrustedStrategicConfidence(candidate.confidence, tags)
      );
    if (candidate.confidence === "unknown") return "Unknown strategic candidates require whitelistIds or forceBuyIds.";
    if (candidate.confidence === "unsafe") return "Unsafe strategic candidates are never auto-purchased.";
    if (candidate.reserveStatus && candidate.reserveStatus.breaksHardReserve && !hardReserveException) {
      return "Strategic candidate would break the hard reserve.";
    }

    if (
      candidate.horizonStatus &&
      candidate.horizonStatus.compressedByAscension &&
      !["ascension", "minigame-unlock"].includes(candidate.targetClass)
    ) {
      return "Strategic candidate is not aligned with the compressed near-ascension horizon.";
    }

    const requiredRatio = getStrategicNetGainRatio(candidate);
    if (candidate.netGainAtHorizon < candidate.cost * requiredRatio) {
      return `Strategic candidate needs at least ${(requiredRatio * 100).toFixed(0)}% net gain at horizon for confidence "${candidate.confidence}".`;
    }

    if (candidate.confidence === "heuristic") {
      const hasStableRate = candidate.expectedValueGain && candidate.expectedValueGain.steadyRate > Math.max(0, Number(config.minCpsGain) || 0);
      const strategicValue = candidate.expectedValueGain ? Math.max(0, Number(candidate.expectedValueGain.strategicValue) || 0) : 0;
      if (!hasStableRate && strategicValue > 0) {
        return "Pure heuristic strategic value is not stable enough for automatic purchase.";
      }
    }

    return "";
  }

  function getStrategicNetGainRatio(candidate) {
    if (!candidate) return 0;
    const tags = Array.isArray(candidate.tags) ? candidate.tags : [];
    if (candidate.targetClass === "golden-cookie-upgrade" && tags.includes("golden-cookie-chain")) {
      if (candidate.confidence === "exact" || candidate.confidence === "high" || candidate.confidence === "parsed") return 0.12;
      if (candidate.confidence === "heuristic") return 0.45;
    }
    if (candidate.confidence === "exact" || candidate.confidence === "high") return 0.12;
    if (candidate.confidence === "parsed") return 0.35;
    if (candidate.confidence === "heuristic") return 1.1;
    return Infinity;
  }

  function collectRiskFlags(confidence, reserveStatus, snapshot, targetClass, tags) {
    const flags = [];
    const tagSet = Array.isArray(tags) ? tags : [];
    if (confidence === "heuristic") flags.push("heuristic-estimate");
    if (confidence === "unknown") flags.push("unknown-estimate");
    if (confidence === "heuristic" && isStrategicTarget(targetClass, tagSet)) flags.push("heuristic-strategic");
    if (reserveStatus && reserveStatus.breaksHardReserve) flags.push("breaks-hard-reserve");
    if (reserveStatus && reserveStatus.breaksSoftReserve) flags.push("breaks-soft-reserve");
    if (reserveStatus && reserveStatus.source === "auto-soft-reserve-ramp") flags.push("soft-reserve-ramp");
    if (snapshot && snapshot.horizonStatus && snapshot.horizonStatus.compressedByAscension) flags.push("near-ascension");
    if (snapshot && snapshot.specialState && snapshot.specialState.comboWindowActive) flags.push("combo-window-active");
    if (targetClass === "kitten-milk") flags.push("kitten-milk-estimate");
    if ((targetClass === "clicking-upgrade" || tagSet.includes("clicking")) && confidence === "heuristic") flags.push("clicking-heuristic");
    if (targetClass === "golden-cookie-upgrade" && confidence === "heuristic") flags.push("golden-cookie-heuristic");
    if (targetClass === "season-upgrade" && snapshot && snapshot.specialState && snapshot.specialState.seasonCollectionMode) flags.push("season-collection-mode");
    return flags;
  }

  function projectedDelayIfBuy(affordableCandidate, targetCandidate, snapshot) {
    if (!affordableCandidate || !targetCandidate || targetCandidate.canAfford) return 0;

    const resource = Math.max(0, Number(snapshot.spendableResource ?? snapshot.resource) || 0);
    const targetCost = targetCandidate.cost;
    const noBuyWait = estimateTimeToEarn(Math.max(0, targetCost - resource), snapshot, 0);
    const resourceAfterBuy = resource - affordableCandidate.cost;
    const waitAfterBuy = estimateTimeToEarn(
      Math.max(0, targetCost - resourceAfterBuy),
      snapshot,
      Math.max(0, Number(affordableCandidate.cpsGain) || 0)
    );
    return waitAfterBuy - noBuyWait;
  }

  function executePurchase(candidate) {
    try {
      const result = candidate.buy();
      if (result && typeof result === "object") {
        return {
          ok: result.ok !== false,
          verified: result.verified == null ? null : Boolean(result.verified),
          method: result.method || "unknown",
          message: result.message || (result.ok === false ? "Purchase action reported failure." : "Purchase action completed.")
        };
      }
      return {
        ok: result !== false,
        verified: null,
        method: "legacy-click",
        message: result === false ? "Click action reported failure." : "Purchase click dispatched without post-state verification."
      };
    } catch (error) {
      return {
        ok: false,
        verified: false,
        method: "exception",
        message: error && error.message ? error.message : String(error)
      };
    }
  }

  function getActivePurchaseFailure(candidateId) {
    if (!candidateId || !state.purchaseFailures) return null;
    const failure = state.purchaseFailures[candidateId];
    if (!failure) return null;
    const cooldownUntil = Number(failure.cooldownUntil) || 0;
    if (cooldownUntil > Date.now()) return failure;
    return null;
  }

  function recordPurchaseFailure(candidate, purchaseAttempt, config) {
    if (!candidate || !candidate.id) return;
    const existing = state.purchaseFailures[candidate.id] || {};
    const failureCount = Math.max(0, Number(existing.failureCount) || 0) + 1;
    const baseCooldown = Math.max(0, Number(config.purchaseFailureBaseCooldownMs) || 0);
    const maxCooldown = Math.max(baseCooldown, Number(config.purchaseFailureMaxCooldownMs) || baseCooldown);
    const cooldownMs = Math.min(maxCooldown, baseCooldown * Math.pow(2, Math.max(0, failureCount - 1)));
    state.purchaseFailures[candidate.id] = {
      id: candidate.id,
      name: candidate.name || candidate.id,
      failureCount,
      lastFailedAt: Date.now(),
      cooldownUntil: Date.now() + cooldownMs,
      message: purchaseAttempt && purchaseAttempt.message ? purchaseAttempt.message : "Purchase failed."
    };
  }

  function clearPurchaseFailure(candidateId) {
    if (!candidateId || !state.purchaseFailures) return;
    delete state.purchaseFailures[candidateId];
  }

  function selectAdapter(config) {
    if (config.cookieClicker.enabled && CookieClickerAdapter.isAvailable()) {
      return new CookieClickerAdapter(config);
    }

    if (config.genericDom.enabled && GenericDomAdapter.isAvailable(config.genericDom)) {
      return new GenericDomAdapter(config);
    }

    return null;
  }

  function buildNoAdapterDecision() {
    return {
      cycle: state.cycle,
      timestamp: new Date().toISOString(),
      adapter: "none",
      resource: null,
      cps: null,
      candidates: [],
      skipped: [],
      decision: {
        action: "observe",
        reason: "No supported game adapter is available. Configure genericDom selectors or open Cookie Clicker."
      }
    };
  }

  function buildDecisionEntry(snapshot, evaluated, decision, adapterName, options) {
    const candidates = evaluated
      .filter((candidate) => candidate.valid)
      .sort(compareEvaluations)
      .map(compactEvaluation);

    const skippedFromEvaluation = evaluated
      .filter((candidate) => !candidate.valid || candidate.skipReason)
      .map(compactEvaluation);

    const skippedFromAdapter = (snapshot.skipped || []).map((item) => ({
      id: item.id || "",
      name: item.name || "",
      type: item.type || "",
      reason: item.reason || "Skipped by adapter."
    }));

    return {
      cycle: state.cycle,
      timestamp: new Date().toISOString(),
      manual: Boolean(options && options.manual),
      adapter: adapterName,
      resource: snapshot.resource,
      reserveCookies: snapshot.reserveCookies || 0,
      spendableResource: snapshot.spendableResource ?? snapshot.resource,
      cps: snapshot.cps,
      baselineCps: snapshot.baselineCps,
      liveCps: snapshot.liveCps,
      effectiveIncomeRateShort: snapshot.effectiveIncomeRateShort,
      mode: snapshot.modeStatus ? snapshot.modeStatus.mode : normalizePlayStyle(state.config.playStyle),
      modeStatus: clonePlain(snapshot.modeStatus),
      reserveStatus: clonePlain(snapshot.reserveStatus),
      horizonStatus: clonePlain(snapshot.horizonStatus),
      stageStatus: clonePlain(snapshot.stageStatus),
      specialMechanicNotes: clonePlain(snapshot.specialMechanicNotes || []),
      candidates,
      skipped: skippedFromEvaluation.concat(skippedFromAdapter),
      decision: {
        action: decision.action,
        reason: decision.reason,
        target: decision.target ? compactEvaluation(decision.target) : null,
        targetClass: decision.target ? decision.target.targetClass : null,
        comparedWith: decision.comparedWith ? compactEvaluation(decision.comparedWith) : null,
        estimatedWaitTime: decision.target ? decision.target.waitSeconds : null,
        estimatedPaybackTime: decision.target ? decision.target.paybackSeconds : null,
        expectedValueGain: decision.target ? clonePlain(decision.target.expectedValueGain) : null,
        totalScore: decision.target ? decision.target.totalScore : null,
        confidence: decision.target ? decision.target.confidence : null,
        riskFlags: decision.riskFlags || (decision.target ? decision.target.riskFlags : []),
        reserveStatus: decision.target ? clonePlain(decision.target.reserveStatus) : clonePlain(snapshot.reserveStatus),
        horizonStatus: clonePlain(snapshot.horizonStatus),
        mode: snapshot.modeStatus ? snapshot.modeStatus.mode : normalizePlayStyle(state.config.playStyle),
        specialMechanicNotes: clonePlain(snapshot.specialMechanicNotes || [])
      }
    };
  }

  function compactEvaluation(candidate) {
    if (!candidate) return null;
    return {
      id: candidate.id,
      name: candidate.name,
      type: candidate.type,
      virtualAction: candidate.virtualAction,
      targetClass: candidate.targetClass,
      cost: candidate.cost,
      cpsGain: candidate.cpsGain,
      rawCpsGain: candidate.rawCpsGain,
      adjustedCpsGain: candidate.adjustedCpsGain,
      canAfford: candidate.canAfford,
      purchaseAvailable: candidate.purchaseAvailable,
      confidence: candidate.confidence,
      confidenceMultiplier: candidate.confidenceMultiplier,
      tags: candidate.tags,
      estimate: candidate.estimate,
      gainVector: clonePlain(candidate.gainVector),
      gainBreakdown: clonePlain(candidate.gainBreakdown),
      expectedValueGain: clonePlain(candidate.expectedValueGain),
      waitSeconds: candidate.waitSeconds,
      paybackSeconds: candidate.paybackSeconds,
      cpsPerCost: candidate.cpsPerCost,
      efficiencyScore: candidate.efficiencyScore,
      breakEvenSeconds: candidate.breakEvenSeconds,
      netGainAtHorizon: candidate.netGainAtHorizon,
      roiAtHorizon: candidate.roiAtHorizon,
      valueScore: candidate.valueScore,
      totalScore: candidate.totalScore,
      timeDiscount: candidate.timeDiscount,
      opportunityCost: candidate.opportunityCost,
      riskPenalty: candidate.riskPenalty,
      reservePenalty: candidate.reservePenalty,
      ascensionPenalty: candidate.ascensionPenalty,
      comboOpportunityCost: candidate.comboOpportunityCost,
      reserveStatus: clonePlain(candidate.reserveStatus),
      reserveTarget: candidate.reserveStatus ? candidate.reserveStatus.reserveTarget : undefined,
      reserveProgress: candidate.reserveStatus ? candidate.reserveStatus.reserveProgress : undefined,
      horizonStatus: clonePlain(candidate.horizonStatus),
      mode: candidate.mode,
      riskFlags: candidate.riskFlags,
      eligible: candidate.eligible,
      deployable: candidate.deployable,
      skipReason: candidate.skipReason
    };
  }

  function rememberLog(entry) {
    state.logs.push(clonePlain(entry));
    while (state.logs.length > state.config.maxLogEntries) state.logs.shift();
  }

  function buildDecisionStats(minutes) {
    const windowMinutes = Number.isFinite(Number(minutes)) && Number(minutes) > 0 ? Number(minutes) : 30;
    const cutoff = Date.now() - windowMinutes * 60 * 1000;
    const recent = state.logs.filter((entry) => {
      const timestamp = Date.parse(entry && entry.timestamp);
      return Number.isFinite(timestamp) && timestamp >= cutoff;
    });
    const counts = {};
    for (const entry of recent) {
      const action = entry && entry.decision && entry.decision.action ? entry.decision.action : "unknown";
      counts[action] = (counts[action] || 0) + 1;
    }
    const total = recent.length || 0;
    const ratio = {};
    for (const [action, count] of Object.entries(counts)) {
      ratio[action] = total > 0 ? count / total : 0;
    }
    return {
      windowMinutes,
      total,
      counts,
      ratio,
      buyCount: counts.buy || 0,
      waitCount: counts.wait || 0,
      reserveCount: counts.reserve || 0,
      observeCount: counts.observe || 0,
      pauseForComboCount: counts["pause-for-combo"] || 0,
      latestAction: recent.length ? recent[recent.length - 1].decision.action : null
    };
  }

  function logDecision(entry, config) {
    if (config.logLevel === "silent") return;

    const targetName = entry.decision.target ? entry.decision.target.name : "none";
    const title = `[CPS Optimizer] #${entry.cycle} ${entry.decision.action.toUpperCase()} target=${targetName}`;

    console.groupCollapsed(title);
    console.log("State", {
      resource: formatNumber(entry.resource),
      reserveCookies: formatNumber(entry.reserveCookies || 0),
      spendableResource: formatNumber(entry.spendableResource ?? entry.resource),
      cps: formatNumber(entry.cps),
      baselineCps: formatNumber(entry.baselineCps),
      effectiveIncomeRateShort: formatNumber(entry.effectiveIncomeRateShort),
      mode: entry.mode,
      reserveSource: entry.reserveStatus ? entry.reserveStatus.source : "none",
      horizon: entry.horizonStatus ? formatDuration(entry.horizonStatus.effectiveSeconds) : "unknown",
      adapter: entry.adapter,
      timestamp: entry.timestamp
    });
    console.log("Decision", entry.decision.reason);
    console.log("Recent stats", buildDecisionStats(30));

    const rows = config.logLevel === "verbose"
      ? entry.candidates
      : entry.candidates.slice(0, config.logTopCandidates);

    console.table(rows.map((candidate) => ({
      name: candidate.name,
      type: candidate.type,
      class: candidate.targetClass,
      affordable: candidate.canAfford,
      available: candidate.purchaseAvailable,
      cost: formatNumber(candidate.cost),
      cpsGain: formatNumber(candidate.cpsGain),
      displayedCpsGain: formatNumber(candidate.gainBreakdown ? candidate.gainBreakdown.displayedCpsGain : NaN),
      clickGain: formatNumber(candidate.gainBreakdown ? candidate.gainBreakdown.clickGain : NaN),
      goldenCookieEV: formatNumber(candidate.gainBreakdown ? candidate.gainBreakdown.goldenCookieEV : NaN),
      comboEV: formatNumber(candidate.gainBreakdown ? candidate.gainBreakdown.comboEV : NaN),
      wrinklerEV: formatNumber(candidate.gainBreakdown ? candidate.gainBreakdown.wrinklerEV : NaN),
      rawCpsGain: formatNumber(candidate.rawCpsGain),
      confidence: candidate.confidence,
      efficiency: candidate.efficiencyScore ? Number(candidate.efficiencyScore).toExponential(3) : "0",
      wait: formatDuration(candidate.waitSeconds),
      payback: formatDuration(candidate.paybackSeconds),
      expectedValue: formatNumber(candidate.expectedValueGain ? candidate.expectedValueGain.total : NaN),
      horizonNet: formatNumber(candidate.netGainAtHorizon),
      score: formatScore(candidate.valueScore),
      riskFlags: (candidate.riskFlags || []).join(","),
      eligible: candidate.eligible,
      deployable: candidate.deployable,
      reason: candidate.skipReason
    })));

    if (entry.candidates.length > rows.length) {
      console.log(`Showing top ${rows.length} of ${entry.candidates.length} candidates. Use CPSOptimizer.getLastDecision() for the full list.`);
    }

    if (entry.skipped.length) {
      const skippedRows = config.logLevel === "verbose"
        ? entry.skipped
        : entry.skipped.slice(0, config.logTopCandidates);
      console.table(skippedRows.map((item) => ({
        name: item.name,
        type: item.type,
        reason: item.reason || item.skipReason
      })));
    }

    if (entry.purchaseAttempt) {
      console.log("Purchase", entry.purchaseAttempt);
    }

    console.groupEnd();
  }

  class CookieClickerAdapter {
    constructor(config) {
      this.name = "cookie-clicker";
      this.config = config;
    }

    static isAvailable() {
      const game = window.Game;
      return Boolean(game && Number.isFinite(game.cookies) && Number.isFinite(game.cookiesPs) && Array.isArray(game.ObjectsById));
    }

    snapshot() {
      const game = window.Game;
      const resource = Number(game.cookies) || 0;
      const liveCps = Number(game.cookiesPs) || 0;
      const baselineCps = readCookieClickerBaselineCps(game, liveCps);
      const specialState = readCookieClickerSpecialState(game);
      const reserveStatus = calculateReserveStatus(resource, baselineCps, specialState, this.config);
      const reserveCookies = reserveStatus.hardReserve;
      const spendableResource = reserveStatus.spendableAfterHardReserve;
      const candidates = [];
      const skipped = [];

      if (this.config.cookieClicker.includeBuildings) {
        for (const object of game.ObjectsById || []) {
          const candidate = this.buildBuildingCandidate(game, object, resource, spendableResource, skipped);
          if (candidate) candidates.push(candidate);
          const bundleCandidates = this.buildBuildingBundleCandidates(game, object, resource, spendableResource, skipped);
          candidates.push(...bundleCandidates);
        }
      }

      if (this.config.cookieClicker.includeUpgrades) {
        const upgrades = Array.isArray(game.UpgradesInStore) ? game.UpgradesInStore : [];
        for (const upgrade of upgrades) {
          const candidate = this.buildUpgradeCandidate(game, upgrade, resource, spendableResource, baselineCps, skipped);
          if (candidate) candidates.push(candidate);
        }
      }

      return {
        resource,
        reserveCookies,
        spendableResource,
        cps: liveCps,
        liveCps,
        baselineCps,
        reserveStatus,
        specialState,
        prestige: Number(game.prestige) || Number(game.prestigeOwned) || 0,
        ascensions: Number(game.ascensions) || 0,
        candidates,
        skipped
      };
    }

    buildBuildingCandidate(game, object, resource, spendableResource, skipped) {
      if (!object || object.unlocked === 0) return null;

      const element = findBuildingElement(object);
      const cost = getCookieClickerPrice(object);
      const cpsGain = estimateBuildingCpsGain(game, object);
      const name = object.name || `Building ${object.id}`;
      const id = `building:${object.id}`;
      const hasPurchasePath = hasCookieClickerBuyApi(object) || isElementEnabled(element);

      if (isBlacklistedCandidate({ id, name }, this.config)) {
        skipped.push({
          id,
          name,
          type: "building",
          reason: "Building is blacklisted by configuration."
        });
        return null;
      }

      return {
        id,
        name,
        type: "building",
        cost,
        cpsGain,
        rawCpsGain: cpsGain,
        gainVector: createGainVector({ passive: cpsGain }),
        confidence: "exact",
        tags: ["building"],
        targetClass: "building",
        canAfford: spendableResource >= cost && hasPurchasePath,
        purchaseAvailable: resource >= cost && hasPurchasePath,
        estimate: "cookie-clicker-building",
        buy: () => buyCookieClickerBuilding(game, object, element, this.config)
      };
    }

    buildBuildingBundleCandidates(game, object, resource, spendableResource, skipped) {
      const bundleConfig = this.config.semanticBuildingBundles || {};
      if (!bundleConfig.enabled || !object || object.unlocked === 0) return [];

      const element = findBuildingElement(object);
      const hasPurchasePath = hasCookieClickerBuyApi(object) || isElementEnabled(element);
      if (!hasPurchasePath) return [];

      const name = object.name || `Building ${object.id}`;
      const buildingId = `building:${object.id}`;
      if (isBlacklistedCandidate({ id: buildingId, name }, this.config)) return [];

      const counts = getSemanticBuildingBundleCounts(object, bundleConfig);
      const candidates = [];

      for (const count of counts) {
        const bundleId = `${buildingId}:x${count}`;
        const bundleName = isThresholdBuildingBundle(object, count)
          ? `${name} to ${Number(object.amount || 0) + count}`
          : `${name} x${count}`;
        if (isBlacklistedCandidate({ id: bundleId, name: bundleName }, this.config)) {
          skipped.push({
            id: bundleId,
            name: bundleName,
            type: "building-bundle",
            reason: "Building bundle is blacklisted by configuration."
          });
          continue;
        }

        const cost = estimateBuildingBundleCost(object, count);
        if (!Number.isFinite(cost) || cost <= 0) {
          skipped.push({
            id: bundleId,
            name: bundleName,
            type: "building-bundle",
            reason: "Bundle cost could not be estimated safely."
          });
          continue;
        }

        const cpsGain = estimateBuildingBundleCpsGain(game, object, count);
        if (!(cpsGain > 0)) {
          skipped.push({
            id: bundleId,
            name: bundleName,
            type: "building-bundle",
            reason: "Bundle CPS gain could not be estimated safely."
          });
          continue;
        }

        const isThreshold = isThresholdBuildingBundle(object, count);
        const tags = ["building", "building-bundle"];
        if (isThreshold) tags.push("threshold-bundle", "unlock-path");
        candidates.push({
          id: bundleId,
          name: bundleName,
          type: "building-bundle",
          cost,
          cpsGain,
          rawCpsGain: cpsGain,
          gainVector: createGainVector({ passive: cpsGain, ascension: isThreshold ? cpsGain * 45 : 0 }),
          confidence: "high",
          tags,
          targetClass: isThreshold ? "threshold-bundle" : "building-bundle",
          canAfford: spendableResource >= cost && hasPurchasePath,
          purchaseAvailable: resource >= cost && hasPurchasePath,
          estimate: isThreshold ? "cookie-clicker-threshold-bundle" : "cookie-clicker-building-bundle",
          buy: () => buyCookieClickerBuildingBundle(game, object, element, this.config, count, Math.max(0, resource - spendableResource))
        });
      }

      return candidates;
    }

    buildUpgradeCandidate(game, upgrade, resource, spendableResource, cps, skipped) {
      if (!upgrade || upgrade.bought || upgrade.unlocked === 0) return null;
      const id = `upgrade:${upgrade.id}`;
      const name = upgrade.name || `Upgrade ${upgrade.id}`;

      if (isBlacklistedCandidate({ id, name }, this.config)) {
        skipped.push({
          id,
          name,
          type: "upgrade",
          reason: "Upgrade is blacklisted by configuration."
        });
        return null;
      }

      if (upgrade.pool === "toggle" || upgrade.pool === "debug") {
        skipped.push({
          id,
          name,
          type: "upgrade",
          reason: `Upgrade pool "${upgrade.pool}" is not a CPS purchase.`
        });
        return null;
      }

      const cost = getCookieClickerPrice(upgrade);
      const estimate = estimateUpgradeCpsGain(game, upgrade, cps, this.config);
      if (
        estimate &&
        estimate.confidence === "unsafe" &&
        !isForceBuyCandidate({ id, name }, this.config) &&
        !isWhitelistedCandidate({ id, name }, this.config)
      ) {
        skipped.push({
          id,
          name,
          type: "upgrade",
          reason: "Upgrade is a manual-control switch or unsafe state change."
        });
        return null;
      }

      const gainVector = estimate ? estimate.gainVector || createGainVector({ passive: estimate.cpsGain }) : null;
      const hasPositiveGainVector = gainVector && Object.values(gainVector).some((value) => Number(value) > 0);
      if (!estimate || (!hasPositiveGainVector && (!Number.isFinite(estimate.cpsGain) || estimate.cpsGain <= 0))) {
        skipped.push({
          id,
          name,
          type: "upgrade",
          reason: "No safe CPS gain estimate is available for this upgrade."
        });
        return null;
      }

      const element = findUpgradeElement(upgrade);
      const hasPurchasePath = hasCookieClickerBuyApi(upgrade) || isElementEnabled(element);
      if (!hasPurchasePath) {
        skipped.push({
          id,
          name,
          type: "upgrade",
          reason: "No game API or clickable upgrade element was found."
        });
        return null;
      }

      return {
        id,
        name,
        type: "upgrade",
        cost,
        cpsGain: estimate.cpsGain,
        rawCpsGain: estimate.cpsGain,
        gainVector,
        confidence: estimate.confidence || "parsed",
        tags: estimate.tags || ["upgrade"],
        targetClass: estimate.targetClass || classifyTargetFromTags("upgrade", estimate.tags),
        canAfford: spendableResource >= cost && hasPurchasePath,
        purchaseAvailable: resource >= cost && hasPurchasePath,
        estimate: estimate.source,
        buy: () => buyCookieClickerUpgrade(game, upgrade, element, this.config)
      };
    }
  }

  class GenericDomAdapter {
    constructor(config) {
      this.name = "generic-dom";
      this.config = config;
    }

    static isAvailable(genericConfig) {
      return Boolean(
        genericConfig.resourceSelector &&
        genericConfig.cpsSelector &&
        genericConfig.itemSelector &&
        document.querySelector(genericConfig.resourceSelector) &&
        document.querySelector(genericConfig.cpsSelector) &&
        document.querySelector(genericConfig.itemSelector)
      );
    }

    snapshot() {
      const genericConfig = this.config.genericDom;
      const resource = parseHumanNumber(textOf(document.querySelector(genericConfig.resourceSelector)));
      const cps = parseHumanNumber(textOf(document.querySelector(genericConfig.cpsSelector)));
      const reserveStatus = calculateReserveStatus(resource, cps, {}, this.config);
      const reserveCookies = reserveStatus.hardReserve;
      const spendableResource = reserveStatus.spendableAfterHardReserve;
      const candidates = [];
      const skipped = [];
      const items = Array.from(document.querySelectorAll(genericConfig.itemSelector));

      items.forEach((element, index) => {
        const nameElement = genericConfig.itemNameSelector ? element.querySelector(genericConfig.itemNameSelector) : element;
        const costElement = genericConfig.itemCostSelector ? element.querySelector(genericConfig.itemCostSelector) : null;
        const cpsGainElement = genericConfig.itemCpsGainSelector ? element.querySelector(genericConfig.itemCpsGainSelector) : null;

        const name = textOf(nameElement).trim() || `Item ${index + 1}`;
        const cost = parseHumanNumber(textOf(costElement));
        const cpsGain = parseHumanNumber(textOf(cpsGainElement));
        const type = genericConfig.typeAttribute ? element.getAttribute(genericConfig.typeAttribute) || "item" : "item";
        const id = `generic:${index}`;

        if (isBlacklistedCandidate({ id, name }, this.config)) {
          skipped.push({
            id,
            name,
            type,
            reason: "Item is blacklisted by configuration."
          });
          return;
        }

        if (!Number.isFinite(cost) || !Number.isFinite(cpsGain)) {
          skipped.push({
            id,
            name,
            type,
            reason: "Cost or CPS gain could not be parsed from the configured selectors."
          });
          return;
        }

        candidates.push({
          id,
          name,
          type,
          cost,
          cpsGain,
          rawCpsGain: cpsGain,
          gainVector: createGainVector({ passive: cpsGain }),
          confidence: "parsed",
          tags: ["generic"],
          targetClass: "generic",
          canAfford: spendableResource >= cost && !matchesSelector(element, genericConfig.disabledSelector),
          purchaseAvailable: resource >= cost && !matchesSelector(element, genericConfig.disabledSelector),
          estimate: "generic-dom",
          buy: () => clickElement(element)
        });
      });

      return {
        resource,
        reserveCookies,
        spendableResource,
        cps,
        liveCps: cps,
        baselineCps: cps,
        reserveStatus,
        specialState: {},
        candidates,
        skipped
      };
    }
  }

  function readCookieClickerBaselineCps(game, fallbackCps) {
    const candidates = [
      game && game.cookiesPsRaw,
      game && game.unbuffedCps,
      game && game.cookiesPsRawHighest
    ];

    for (const value of candidates) {
      const number = Number(value);
      if (Number.isFinite(number) && number > 0) return number;
    }

    return Math.max(0, Number(fallbackCps) || 0);
  }

  function readCookieClickerSpecialState(game) {
    const buffs = readCookieClickerBuffs(game);
    const comboBuffs = buffs
      .filter((buff) => isComboProtectionBuff(buff, buffs))
      .map((buff) => buff.name);
    const ordinaryBuffs = buffs
      .filter((buff) => isOrdinaryTemporaryBuffName(buff.name))
      .map((buff) => buff.name);
    const season = String((game && (game.season || game.currentSeason)) || "");
    const wrinklers = Array.isArray(game && game.wrinklers) ? game.wrinklers : [];
    const wrinklerCount = wrinklers.filter((wrinkler) => wrinkler && Number(wrinkler.phase) > 0).length;
    const elderWrath = Number(game && game.elderWrath) || 0;

    return {
      buffs,
      buffNames: buffs.map((buff) => buff.name),
      temporaryBuffActive: buffs.length > 0,
      comboBuffs,
      comboWindowActive: comboBuffs.length > 0,
      ordinaryBuffs,
      season,
      seasonCollectionMode: Boolean(season && season !== "fools"),
      wrinklerCount,
      grandmapocalypseStage: elderWrath,
      prestige: Number(game && (game.prestige || game.prestigeOwned)) || 0,
      ascensions: Number(game && game.ascensions) || 0,
      hasGetLucky: hasCookieClickerUpgrade(game, "Get lucky"),
      hasGoldenSwitch: hasCookieClickerUpgrade(game, "Golden switch [off]") || hasCookieClickerUpgrade(game, "Golden switch [on]")
    };
  }

  function readCookieClickerBuffs(game) {
    const rawBuffs = game && game.buffs && typeof game.buffs === "object" ? game.buffs : {};
    const fps = Math.max(1, Number(game && game.fps) || 30);
    return Object.keys(rawBuffs).map((key) => {
      const buff = rawBuffs[key] || {};
      const rawTime = Number(buff.time) || 0;
      const rawMaxTime = Number(buff.maxTime) || 0;
      return {
        id: key,
        name: String(buff.name || key),
        time: rawTime,
        maxTime: rawMaxTime,
        timeSeconds: normalizeCookieClickerBuffTimeSeconds(rawTime, fps),
        maxTimeSeconds: normalizeCookieClickerBuffTimeSeconds(rawMaxTime, fps),
        multCpS: Number(buff.multCpS) || 1,
        multClick: Number(buff.multClick) || 1
      };
    });
  }

  function normalizeCookieClickerBuffTimeSeconds(value, fps) {
    const raw = Number(value) || 0;
    if (raw <= 0) return 0;
    return raw > 90 ? raw / Math.max(1, Number(fps) || 30) : raw;
  }

  function isComboProtectionBuff(buff, allBuffs) {
    const name = buff && buff.name;
    if (isHighLeverageClickBuffName(name)) return true;

    const strategicBuffs = (Array.isArray(allBuffs) ? allBuffs : [])
      .filter((item) => isStrategicTemporaryBuffName(item && item.name));
    return strategicBuffs.length >= 2 && isStrategicTemporaryBuffName(name);
  }

  function isOrdinaryTemporaryBuffName(name) {
    const normalized = String(name || "").toLowerCase();
    return normalized.includes("frenzy") ||
      normalized.includes("dragon harvest") ||
      normalized.includes("building special");
  }

  function isHighLeverageClickBuffName(name) {
    const normalized = String(name || "").toLowerCase();
    return [
      "click frenzy",
      "dragonflight",
      "elder frenzy",
      "cursed finger"
    ].some((needle) => normalized.includes(needle));
  }

  function isStrategicTemporaryBuffName(name) {
    const normalized = String(name || "").toLowerCase();
    return [
      "frenzy",
      "click frenzy",
      "dragonflight",
      "dragon harvest",
      "elder frenzy",
      "building special",
      "cursed finger"
    ].some((needle) => normalized.includes(needle));
  }

  function hasCookieClickerUpgrade(game, name) {
    if (!game || !name) return false;
    if (typeof game.Has === "function") {
      try {
        return Boolean(game.Has(name));
      } catch (_error) {
        return false;
      }
    }

    const upgrade = game.Upgrades && game.Upgrades[name];
    return Boolean(upgrade && upgrade.bought);
  }

  function getCookieClickerPrice(item) {
    if (!item) return Infinity;
    if (typeof item.getPrice === "function") return Number(item.getPrice());
    if (typeof item.getBasePrice === "function") return Number(item.getBasePrice());
    if (Number.isFinite(item.price)) return Number(item.price);
    if (Number.isFinite(item.basePrice)) return Number(item.basePrice);
    return Infinity;
  }

  function hasCookieClickerBuyApi(item) {
    return Boolean(item && typeof item.buy === "function");
  }

  function buyCookieClickerBuilding(game, object, element, config) {
    const beforeAmount = Number(object && object.amount);
    const beforeCookies = Number(game && game.cookies);
    const verify = () => {
      const afterAmount = Number(object && object.amount);
      const afterCookies = Number(game && game.cookies);
      if (Number.isFinite(beforeAmount) && Number.isFinite(afterAmount) && afterAmount > beforeAmount) {
        return "building amount increased";
      }
      if (!Number.isFinite(beforeAmount) && Number.isFinite(beforeCookies) && Number.isFinite(afterCookies) && afterCookies < beforeCookies) {
        return "cookie bank decreased";
      }
      return "";
    };

    return buyCookieClickerItem({
      item: object,
      element,
      config,
      directArgs: [1],
      verify,
      label: object && object.name ? object.name : "building"
    });
  }

  function buyCookieClickerBuildingBundle(game, object, element, config, count, hardReserve) {
    const targetCount = Math.max(1, Math.floor(Number(count) || 1));
    const reserveFloor = Math.max(0, Number(hardReserve) || 0);
    const beforeAmount = Number(object && object.amount);
    let bought = 0;
    let lastResult = null;

    for (let index = 0; index < targetCount; index += 1) {
      const price = getCookieClickerPrice(object);
      const currentCookies = Math.max(0, Number(game && game.cookies) || 0);
      if (!Number.isFinite(price) || price <= 0 || currentCookies - price < reserveFloor) {
        break;
      }

      lastResult = buyCookieClickerBuilding(game, object, element, config);
      if (!lastResult || lastResult.ok === false) break;
      bought += 1;
    }

    const afterAmount = Number(object && object.amount);
    const verified = Number.isFinite(beforeAmount) && Number.isFinite(afterAmount)
      ? bought > 0 && afterAmount >= beforeAmount + bought
      : bought > 0;

    return {
      ok: bought > 0,
      verified: bought > 0 ? verified : false,
      method: lastResult ? `bundle:${lastResult.method}` : "bundle",
      message: bought === targetCount
        ? `Purchased ${targetCount} ${object && object.name ? object.name : "building"} bundle.`
        : `Purchased ${bought}/${targetCount} bundle items before stopping to preserve reserve or after a failed buy.`
    };
  }

  function buyCookieClickerUpgrade(game, upgrade, element, config) {
    const beforeBought = Boolean(upgrade && upgrade.bought);
    const hasBoughtFlag = Boolean(upgrade && Object.prototype.hasOwnProperty.call(upgrade, "bought"));
    const beforeCookies = Number(game && game.cookies);
    const verify = () => {
      const afterBought = Boolean(upgrade && upgrade.bought) || hasCookieClickerUpgrade(game, upgrade && upgrade.name);
      const afterCookies = Number(game && game.cookies);
      if (!beforeBought && afterBought) return "upgrade marked bought";
      if (!hasBoughtFlag && Number.isFinite(beforeCookies) && Number.isFinite(afterCookies) && afterCookies < beforeCookies) {
        return "cookie bank decreased";
      }
      return "";
    };

    return buyCookieClickerItem({
      item: upgrade,
      element,
      config,
      directArgs: [],
      verify,
      label: upgrade && upgrade.name ? upgrade.name : "upgrade"
    });
  }

  function buyCookieClickerItem(options) {
    const item = options && options.item;
    const element = options && options.element;
    const config = options && options.config ? options.config : {};
    const verify = typeof options.verify === "function" ? options.verify : () => "";
    const label = options && options.label ? options.label : "item";
    const preferGameApi = !config.cookieClicker || config.cookieClicker.allowDirectGameBuyFallback !== false;
    const attempts = preferGameApi ? ["game-api", "dom-click"] : ["dom-click", "game-api"];
    let lastError = "";

    for (const method of attempts) {
      if (method === "game-api") {
        if (!hasCookieClickerBuyApi(item)) continue;
        try {
          const result = item.buy(...(options.directArgs || []));
          const verifiedBy = verify();
          if (verifiedBy) {
            return {
              ok: true,
              verified: true,
              method,
              message: `Purchase verified for ${label}: ${verifiedBy}.`
            };
          }
          if (result === false) lastError = "Game API buy() returned false.";
        } catch (error) {
          lastError = error && error.message ? error.message : String(error);
        }
      } else {
        if (!element) continue;
        const clicked = clickElement(element);
        const verifiedBy = verify();
        if (clicked && verifiedBy) {
          return {
            ok: true,
            verified: true,
            method,
            message: `Purchase verified for ${label}: ${verifiedBy}.`
          };
        }
        if (!clicked) lastError = "DOM click was not dispatched.";
      }
    }

    return {
      ok: false,
      verified: false,
      method: attempts.join(" -> "),
      message: lastError || `Purchase attempted for ${label}, but game state did not change.`
    };
  }

  function getCookieClickerGlobalCpsMultiplier(game) {
    const multiplier = Number(game && game.globalCpsMult);
    return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  }

  function estimateBuildingCpsGain(game, object) {
    if (!object) return 0;
    const multiplier = getCookieClickerGlobalCpsMultiplier(game);

    const simulated = estimateBuildingCpsGainByMarginalSimulation(game, object);
    if (simulated > 0) return simulated;

    if (Number.isFinite(object.storedCps) && object.storedCps > 0) {
      return Number(object.storedCps);
    }

    if (Number.isFinite(object.storedTotalCps) && Number(object.amount) > 0) {
      return Number(object.storedTotalCps) / Number(object.amount);
    }

    if (typeof object.cps === "function") {
      try {
        const base = Number(object.cps(object));
        if (Number.isFinite(base) && base > 0) {
          return base * multiplier;
        }
      } catch (_error) {
        // Continue through the fallback chain instead of treating the building as zero value.
      }
    }

    if (Number.isFinite(object.cps) && object.cps > 0) return Number(object.cps) * multiplier;
    if (Number.isFinite(object.baseCps) && object.baseCps > 0) return Number(object.baseCps) * multiplier;
    return 0;
  }

  function getSemanticBuildingBundleCounts(object, bundleConfig) {
    const counts = [];
    const maxBulk = Math.max(1, Math.floor(Number(bundleConfig.maxBulkBundleSize) || 1));
    const maxThreshold = Math.max(1, Math.floor(Number(bundleConfig.maxThresholdBundleSize) || 1));

    if (bundleConfig.includeBuy10 && maxBulk >= 10) counts.push(10);
    if (bundleConfig.includeBuy100 && maxBulk >= 100) counts.push(100);

    const thresholdCount = getNextBuildingThresholdDistance(object);
    if (thresholdCount > 1 && thresholdCount <= maxThreshold) counts.push(thresholdCount);

    return Array.from(new Set(counts))
      .filter((count) => count > 1)
      .sort((left, right) => left - right);
  }

  function getNextBuildingThresholdDistance(object) {
    const amount = Math.max(0, Math.floor(Number(object && object.amount) || 0));
    const next = getBuildingThresholds().find((threshold) => threshold > amount);
    return next ? next - amount : 0;
  }

  function isThresholdBuildingBundle(object, count) {
    const amount = Math.max(0, Math.floor(Number(object && object.amount) || 0));
    return getBuildingThresholds().includes(amount + Math.max(1, Math.floor(Number(count) || 1)));
  }

  function getBuildingThresholds() {
    return [1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600];
  }

  function estimateBuildingBundleCost(object, count) {
    const targetCount = Math.max(1, Math.floor(Number(count) || 1));
    const originalAmount = Number(object && object.amount);

    if (object && typeof object.getPrice === "function" && Number.isFinite(originalAmount)) {
      let total = 0;
      try {
        for (let index = 0; index < targetCount; index += 1) {
          object.amount = originalAmount + index;
          const price = Number(object.getPrice());
          if (!Number.isFinite(price) || price <= 0) return Infinity;
          total += price;
        }
        return total;
      } catch (_error) {
        return Infinity;
      } finally {
        object.amount = originalAmount;
      }
    }

    const firstPrice = getCookieClickerPrice(object);
    if (!Number.isFinite(firstPrice) || firstPrice <= 0) return Infinity;
    let total = 0;
    for (let index = 0; index < targetCount; index += 1) {
      total += firstPrice * Math.pow(1.15, index);
    }
    return total;
  }

  function estimateBuildingBundleCpsGain(game, object, count) {
    const simulated = estimateBuildingBundleCpsGainBySimulation(game, object, count);
    if (simulated > 0) return simulated;
    return estimateBuildingCpsGain(game, object) * Math.max(1, Math.floor(Number(count) || 1));
  }

  function estimateBuildingBundleCpsGainBySimulation(game, object, count) {
    if (!game || !object || typeof game.CalculateGains !== "function") return 0;
    const targetCount = Math.max(1, Math.floor(Number(count) || 1));
    const originalAmount = Number(object.amount);
    if (!Number.isFinite(originalAmount)) return 0;

    const ownedKeys = ["BuildingsOwned", "ObjectsOwned"];
    const originalOwned = {};
    for (const key of ownedKeys) {
      if (Number.isFinite(Number(game[key]))) originalOwned[key] = Number(game[key]);
    }

    try {
      const before = readCookieClickerBaselineCps(game, Number(game.cookiesPs) || 0);
      object.amount = originalAmount + targetCount;
      for (const key of Object.keys(originalOwned)) game[key] = originalOwned[key] + targetCount;
      game.CalculateGains();
      const after = readCookieClickerBaselineCps(game, Number(game.cookiesPs) || 0);
      return Math.max(0, after - before);
    } catch (_error) {
      return 0;
    } finally {
      object.amount = originalAmount;
      for (const [key, value] of Object.entries(originalOwned)) game[key] = value;
      try {
        game.CalculateGains();
      } catch (_error) {
        // Leave the game object in its best-effort restored state.
      }
    }
  }

  function estimateBuildingCpsGainByMarginalSimulation(game, object) {
    if (!game || !object || typeof game.CalculateGains !== "function") return 0;
    const originalAmount = Number(object.amount);
    if (!Number.isFinite(originalAmount)) return 0;

    const ownedKeys = ["BuildingsOwned", "ObjectsOwned"];
    const originalOwned = {};
    for (const key of ownedKeys) {
      if (Number.isFinite(Number(game[key]))) originalOwned[key] = Number(game[key]);
    }

    try {
      const before = readCookieClickerBaselineCps(game, Number(game.cookiesPs) || 0);
      object.amount = originalAmount + 1;
      for (const key of Object.keys(originalOwned)) game[key] = originalOwned[key] + 1;
      game.CalculateGains();
      const after = readCookieClickerBaselineCps(game, Number(game.cookiesPs) || 0);
      return Math.max(0, after - before);
    } catch (_error) {
      return 0;
    } finally {
      object.amount = originalAmount;
      for (const [key, value] of Object.entries(originalOwned)) game[key] = value;
      try {
        game.CalculateGains();
      } catch (_error) {
        // Leave the game object in its best-effort restored state.
      }
    }
  }

  function estimateUpgradeCpsGain(game, upgrade, currentCps, config) {
    const description = stripHtml(readUpgradeDescription(upgrade)).toLowerCase();
    const dryRun = estimatePassiveUpgradeCpsGainByDryRun(game, upgrade, description, currentCps, config);
    if (dryRun) return dryRun;

    const curated = estimateCuratedCookieClickerUpgrade(game, upgrade, description, currentCps, config);
    if (curated) return curated;

    const targetClass = classifyCookieClickerUpgrade(upgrade, description);
    const directPercent = readPercentIncrease(description, [
      "cookie production",
      "cookies per second",
      "cps",
      "production multiplier",
      "all cookie production",
      "饼干产量",
      "饼干生产",
      "每秒",
      "生产倍率",
      "全部饼干",
      "所有饼干",
      "总体产量"
    ]);

    if (directPercent > 0) {
      const gain = currentCps * directPercent;
      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: `upgrade-global-${(directPercent * 100).toFixed(2)}pct`,
        confidence: "parsed",
        tags: ["upgrade", "global-cps"],
        targetClass: targetClass === "unknown-upgrade" ? "global-cps" : targetClass
      };
    }

    const allBuildingsMultiplier = readAllBuildingsMultiplier(description);
    if (allBuildingsMultiplier > 1) {
      const gain = currentCps * (allBuildingsMultiplier - 1);
      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: `upgrade-all-buildings-x${allBuildingsMultiplier}`,
        confidence: "parsed",
        tags: ["upgrade", "all-buildings", "global-cps"],
        targetClass: targetClass === "unknown-upgrade" ? "global-cps" : targetClass
      };
    }

    const buildingEstimate = estimateBuildingTiedUpgrade(game, description);
    if (buildingEstimate) return buildingEstimate;

    if (config.cookieClicker.includeUnknownUpgrades && config.cookieClicker.unknownUpgradeCpsGainRatio > 0) {
      const gain = currentCps * config.cookieClicker.unknownUpgradeCpsGainRatio;
      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: "upgrade-configured-unknown-ratio",
        confidence: "unknown",
        tags: ["upgrade", "unknown"],
        targetClass: "unknown-upgrade"
      };
    }

    return null;
  }

  function estimatePassiveUpgradeCpsGainByDryRun(game, upgrade, description, currentCps, config) {
    if (!config || !config.cookieClicker || config.cookieClicker.enableUpgradeDryRun === false) return null;
    if (!game || !upgrade || typeof game.CalculateGains !== "function") return null;
    if (upgrade.bought) return null;

    const name = String(upgrade && upgrade.name || "").toLowerCase();
    if (!isSafePassiveUpgradeDryRunCandidate(name, description)) return null;

    const originalBought = upgrade.bought;
    const originalUnlocked = upgrade.unlocked;
    const originalCookiesPs = Number(game.cookiesPs);
    const originalCookiesPsRaw = Number(game.cookiesPsRaw);
    const ownedKeys = ["UpgradesOwned", "upgradesOwned"];
    const originalOwned = {};
    for (const key of ownedKeys) {
      if (Number.isFinite(Number(game[key]))) originalOwned[key] = Number(game[key]);
    }

    try {
      const before = readCookieClickerBaselineCps(game, currentCps);
      upgrade.bought = 1;
      if (upgrade.unlocked === 0) upgrade.unlocked = 1;
      for (const key of Object.keys(originalOwned)) game[key] = originalOwned[key] + 1;
      game.CalculateGains();
      const after = readCookieClickerBaselineCps(game, Number(game.cookiesPs) || currentCps);
      const gain = Math.max(0, after - before);
      if (!(gain > Math.max(0, Number(config.minCpsGain) || 0))) return null;

      const targetClass = classifyCookieClickerUpgrade(upgrade, description);
      const tags = ["upgrade", "dry-run", "passive-cps", "global-cps"];
      if (targetClass !== "unknown-upgrade") tags.push(targetClass);

      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: "upgrade-dry-run-passive-cps",
        confidence: "exact",
        tags,
        targetClass: targetClass === "unknown-upgrade" ? "global-cps" : targetClass
      };
    } catch (_error) {
      return null;
    } finally {
      upgrade.bought = originalBought;
      if (originalUnlocked !== undefined) upgrade.unlocked = originalUnlocked;
      for (const [key, value] of Object.entries(originalOwned)) game[key] = value;
      if (Number.isFinite(originalCookiesPs)) game.cookiesPs = originalCookiesPs;
      if (Number.isFinite(originalCookiesPsRaw)) game.cookiesPsRaw = originalCookiesPsRaw;
      try {
        game.CalculateGains();
      } catch (_error) {
        // Keep the game object in its restored best-effort state.
      }
    }
  }

  function isSafePassiveUpgradeDryRunCandidate(name, description) {
    if (isManualControlUpgradeName(name, description)) return false;
    if (isGoldenCookieUpgradeName(name, description)) return false;
    if (isGrandmapocalypseUpgradeName(name, description)) return false;
    if (isSeasonUpgradeName(name, description)) return false;
    if (isClickingUpgradeName(name, description)) return false;
    if (description.includes("unlock") && !hasPassiveProductionText(description)) return false;
    return hasPassiveProductionText(description) ||
      description.includes("building") ||
      description.includes("grandma") ||
      description.includes("cursor") ||
      description.includes("kitten") ||
      description.includes("milk") ||
      description.includes("synergy") ||
      description.includes("饼干") ||
      description.includes("建筑") ||
      description.includes("牛奶");
  }

  function hasPassiveProductionText(description) {
    return [
      "cookie production",
      "cookies per second",
      "cps",
      "production multiplier",
      "all cookie production",
      "more efficient",
      "twice as efficient",
      "倍",
      "饼干产量",
      "饼干生产",
      "每秒",
      "生产倍率",
      "所有饼干",
      "全部饼干",
      "效率"
    ].some((needle) => description.includes(needle));
  }

  function readUpgradeDescription(upgrade) {
    if (!upgrade) return "";
    if (typeof upgrade.desc === "function") {
      try {
        return String(upgrade.desc());
      } catch (_error) {
        return "";
      }
    }
    return String(upgrade.desc || "");
  }

  function estimateCuratedCookieClickerUpgrade(game, upgrade, description, currentCps, config) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();

    if (isManualControlUpgradeName(name, description)) {
      return {
        cpsGain: 0,
        gainVector: createGainVector({}),
        source: "upgrade-manual-control",
        confidence: "unsafe",
        tags: ["upgrade", "unsafe", "manual-control"],
        targetClass: "manual-control"
      };
    }

    if (isKittenUpgradeName(name, description)) {
      return estimateKittenUpgrade(game, upgrade, currentCps);
    }

    if (isGoldenCookieUpgradeName(name, description)) {
      return estimateGoldenCookieUpgrade(game, upgrade, currentCps, config);
    }

    if (isGrandmapocalypseUpgradeName(name, description)) {
      return estimateGrandmapocalypseUpgrade(game, upgrade, currentCps);
    }

    if (isSeasonUpgradeName(name, description)) {
      return estimateSeasonUpgrade(game, upgrade, currentCps);
    }

    if (isClickingUpgradeName(name, description)) {
      return estimateClickingUpgrade(game, upgrade, currentCps, config);
    }

    return null;
  }

  function isManualControlUpgradeName(name, description) {
    return name.includes("golden switch") ||
      name.includes("shimmering veil") ||
      name.includes("season switcher") ||
      name.includes("elder covenant") ||
      name.includes("elder pledge") ||
      name.includes("revoke elder covenant") ||
      description.includes("golden switch") ||
      description.includes("shimmering veil") ||
      description.includes("season switcher") ||
      description.includes("toggle") ||
      description.includes("switch");
  }

  function classifyCookieClickerUpgrade(upgrade, description) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    if (isKittenUpgradeName(name, description)) return "kitten-milk";
    if (isGoldenCookieUpgradeName(name, description)) return "golden-cookie-upgrade";
    if (isGrandmapocalypseUpgradeName(name, description)) return "grandmapocalypse";
    if (isSeasonUpgradeName(name, description)) return "season-upgrade";
    if (isClickingUpgradeName(name, description)) return name.includes("finger") ? "cursor-finger" : "clicking-upgrade";
    if (description.includes("synergy")) return "synergy";
    if (description.includes("grandma")) return "grandma-related";
    return "unknown-upgrade";
  }

  function isKittenUpgradeName(name, description) {
    return name.includes("kitten") ||
      description.includes("kitten") ||
      description.includes("milk") && (description.includes("cps") || description.includes("cookie production")) ||
      name.includes("小猫") ||
      description.includes("牛奶");
  }

  function isGoldenCookieUpgradeName(name, description) {
    return [
      "lucky day",
      "serendipity",
      "get lucky",
      "golden goose egg",
      "golden switch",
      "residual luck"
    ].some((needle) => name.includes(needle)) ||
      description.includes("golden cookie") ||
      description.includes("golden cookies") ||
      description.includes("金色饼干");
  }

  function isGrandmapocalypseUpgradeName(name, description) {
    const researchNames = [
      "bingo center",
      "research facility",
      "specialized chocolate chips",
      "designer cocoa beans",
      "ritual rolling pins",
      "underworld ovens",
      "one mind",
      "exotic nuts",
      "communal brainsweep",
      "arcane sugar",
      "elder pact",
      "elder pledge",
      "elder covenant"
    ];
    return researchNames.some((needle) => name.includes(needle)) ||
      description.includes("grandmapocalypse") ||
      description.includes("wrinkler") ||
      description.includes("wrath cookie");
  }

  function isSeasonUpgradeName(name, description) {
    return [
      "season switcher",
      "festive",
      "christmas",
      "halloween",
      "easter",
      "valentine",
      "business day",
      "reindeer"
    ].some((needle) => name.includes(needle) || description.includes(needle)) ||
      description.includes("season") ||
      description.includes("季节");
  }

  function isClickingUpgradeName(name, description) {
    return name.includes("finger") ||
      name.includes("mouse") ||
      description.includes("clicking") ||
      description.includes("mouse") ||
      description.includes("clicks are") ||
      description.includes("per click") ||
      description.includes("每次点击");
  }

  function estimateKittenUpgrade(game, upgrade, currentCps) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    const milkProgress = readMilkProgress(game);
    const factor = readKittenFactor(upgrade, name);
    const gain = Math.max(0, currentCps * milkProgress * factor);
    const hasDirectPower = Number.isFinite(Number(upgrade && upgrade.power));
    return {
      cpsGain: gain,
      gainVector: createGainVector({ passive: gain }),
      source: `upgrade-kitten-milk-${(milkProgress * 100).toFixed(1)}pct-factor-${factor}`,
      confidence: hasDirectPower ? "high" : "parsed",
      tags: ["upgrade", "kitten", "milk", "global-cps", "reserve-break-exception", "kitten-milk-estimate"],
      targetClass: "kitten-milk"
    };
  }

  function estimateGoldenCookieUpgrade(game, upgrade, currentCps, config) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    const mode = resolveEffectivePlayStyle(config, normalizePlayStyle(config && config.playStyle));
    const attentionRate = clamp01(Number(config && config.attentionRate));
    const onlineFraction = clamp01(Number(config && config.onlineFraction));
    const autoClickRate = getConfiguredClickRate(config);
    const clickerEngagementBonus = autoClickRate >= 50 ? 0.18 : autoClickRate >= 10 ? 0.08 : 0;
    const engagement = (
      mode === "active"
        ? 0.35 + attentionRate * 0.45
        : mode === "hybrid"
          ? 0.15 + attentionRate * 0.35
          : 0.05 + attentionRate * 0.15
    ) * Math.max(0.1, onlineFraction) + clickerEngagementBonus;
    let rateRatio = 0.006;
    let comboSeconds = 45;
    let chainName = "";

    if (name.includes("lucky day")) {
      rateRatio = 0.01;
      comboSeconds = 60;
      chainName = "lucky-day";
    } else if (name.includes("serendipity")) {
      rateRatio = 0.015;
      comboSeconds = 75;
      chainName = "serendipity";
    } else if (name.includes("get lucky")) {
      rateRatio = 0.025;
      comboSeconds = 120;
      chainName = "get-lucky";
    } else if (name.includes("golden goose egg") || name.includes("residual luck")) {
      rateRatio = 0.008;
      comboSeconds = 45;
    }

    const normalizedEngagement = clamp(engagement, 0.05, 1);
    const gcGain = Math.max(0, currentCps * rateRatio * normalizedEngagement);
    const comboValue = Math.max(0, currentCps * comboSeconds * normalizedEngagement * (chainName ? 0.35 : 0.2));
    const confidence = chainName ? "parsed" : "heuristic";
    const tags = ["upgrade", "golden-cookie", "combo", "strategic"];
    if (chainName) {
      tags.push("golden-cookie-chain", chainName, "reserve-break-exception");
    }

    return {
      cpsGain: gcGain,
      gainVector: createGainVector({ gcEV: gcGain, combo: comboValue }),
      source: `upgrade-golden-cookie-${chainName || "heuristic"}-${(rateRatio * 100).toFixed(1)}pct-engagement-${normalizedEngagement.toFixed(2)}`,
      confidence,
      tags,
      targetClass: "golden-cookie-upgrade"
    };
  }

  function estimateGrandmapocalypseUpgrade(game, upgrade, currentCps) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    const researchMultiplier = name.includes("elder covenant") ? 0.05 : 0.02;
    const passiveGain = Math.max(0, currentCps * researchMultiplier);
    const wrinklerGain = Math.max(0, currentCps * 0.015);
    const hasMajorStateChange = name.includes("one mind") || name.includes("elder pact");
    const comboValue = hasMajorStateChange
      ? Math.max(0, currentCps * 60)
      : 0;

    return {
      cpsGain: passiveGain + wrinklerGain,
      gainVector: createGainVector({ passive: passiveGain, wrinkler: wrinklerGain, combo: comboValue }),
      source: `upgrade-grandmapocalypse-${(researchMultiplier * 100).toFixed(1)}pct`,
      confidence: hasMajorStateChange ? "heuristic" : "parsed",
      tags: ["upgrade", "grandmapocalypse", "wrinkler", "strategic"],
      targetClass: "grandmapocalypse"
    };
  }

  function estimateSeasonUpgrade(game, upgrade, currentCps) {
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    const description = stripHtml(readUpgradeDescription(upgrade)).toLowerCase();
    const directPercent = readPercentIncrease(description, [
      "cookie production",
      "cookies per second",
      "cps",
      "all cookie production",
      "饼干产量",
      "饼干生产",
      "每秒",
      "所有饼干"
    ]);

    if (directPercent > 0) {
      const gain = currentCps * directPercent;
      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: `upgrade-season-direct-cps-${(directPercent * 100).toFixed(2)}pct`,
        confidence: "parsed",
        tags: ["upgrade", "season-direct-cps", "global-cps"],
        targetClass: "global-cps"
      };
    }

    const allBuildingsMultiplier = readAllBuildingsMultiplier(description);
    if (allBuildingsMultiplier > 1) {
      const gain = currentCps * (allBuildingsMultiplier - 1);
      return {
        cpsGain: gain,
        gainVector: createGainVector({ passive: gain }),
        source: `upgrade-season-all-buildings-x${allBuildingsMultiplier}`,
        confidence: "parsed",
        tags: ["upgrade", "season-direct-cps", "global-cps"],
        targetClass: "global-cps"
      };
    }

    const kind = classifySeasonUpgradeKind(name, description);
    const currentSeason = String((game && (game.season || game.currentSeason)) || "").toLowerCase();
    const activeSeasonMultiplier = currentSeason && currentSeason !== "fools" ? 1.25 : 0.75;
    const secondsByKind = {
      "season-switcher": 75,
      christmas: 70,
      halloween: 35,
      easter: 35,
      valentine: 45,
      "business-day": 25,
      reindeer: 80,
      collection: 25
    };
    const seasonSeconds = secondsByKind[kind] || 30;
    const seasonValue = Math.max(0, currentCps * seasonSeconds * activeSeasonMultiplier);
    return {
      cpsGain: 0,
      gainVector: createGainVector({ season: seasonValue }),
      source: `upgrade-season-${kind}-heuristic`,
      confidence: "heuristic",
      tags: ["upgrade", "season", "strategic", `season-${kind}`],
      targetClass: "season-upgrade"
    };
  }

  function estimateClickingUpgrade(game, upgrade, currentCps, config) {
    const mouseCps = readMouseCps(game, currentCps, config);
    const description = stripHtml(readUpgradeDescription(upgrade)).toLowerCase();
    const name = String(upgrade && upgrade.name || "").toLowerCase();
    const multiplier = readTextMultiplier(description);
    const clickPercent = readPercentIncrease(description, [
      "clicking",
      "clicks",
      "mouse",
      "per click",
      "cursor",
      "cursors",
      "点击",
      "每次点击"
    ]);
    let clickGain = 0;
    let confidence = "heuristic";
    let source = "upgrade-click-heuristic-unparsed";

    if (multiplier > 1) {
      clickGain = Math.max(0, mouseCps * (multiplier - 1));
      confidence = "parsed";
      source = `upgrade-click-x${multiplier}`;
    } else if (clickPercent > 0) {
      clickGain = Math.max(0, mouseCps * clickPercent);
      confidence = "parsed";
      source = `upgrade-click-plus-${(clickPercent * 100).toFixed(2)}pct`;
    } else {
      const heuristicRatio = state.clickerRunning ? 0.04 : 0.012;
      clickGain = Math.max(0, mouseCps * heuristicRatio);
    }

    const comboValue = Math.max(0, clickGain * (confidence === "heuristic" ? 15 : 45));
    return {
      cpsGain: clickGain,
      gainVector: createGainVector({ click: clickGain, combo: comboValue }),
      source,
      confidence,
      tags: name.includes("finger")
        ? ["upgrade", "cursor-finger", "clicking", "combo"]
        : ["upgrade", "clicking", "combo"],
      targetClass: name.includes("finger") ? "cursor-finger" : "clicking-upgrade"
    };
  }

  function classifySeasonUpgradeKind(name, description) {
    if (name.includes("season switcher") || description.includes("season switcher")) return "season-switcher";
    if (name.includes("reindeer") || description.includes("reindeer")) return "reindeer";
    if (name.includes("christmas") || name.includes("festive") || description.includes("christmas")) return "christmas";
    if (name.includes("halloween") || description.includes("halloween")) return "halloween";
    if (name.includes("easter") || description.includes("easter") || name.includes("egg")) return "easter";
    if (name.includes("valentine") || description.includes("valentine")) return "valentine";
    if (name.includes("business day") || description.includes("business day")) return "business-day";
    if (description.includes("drop") || description.includes("collect") || description.includes("unlock")) return "collection";
    return "collection";
  }

  function readMilkProgress(game) {
    const direct = Number(game && game.milkProgress);
    if (Number.isFinite(direct) && direct >= 0) return direct;

    const achievements = Array.isArray(game && game.AchievementsById)
      ? game.AchievementsById
      : Object.values((game && game.Achievements) || {});
    const regularWon = achievements.filter((achievement) => {
      if (!achievement || !achievement.won) return false;
      return achievement.pool !== "shadow";
    }).length;
    return regularWon * 0.04;
  }

  function readKittenFactor(upgrade, name) {
    const direct = Number(upgrade && upgrade.power);
    if (Number.isFinite(direct) && direct > 0) return direct;

    const factors = [
      ["helpers", 0.1],
      ["workers", 0.125],
      ["engineers", 0.15],
      ["overseers", 0.175],
      ["managers", 0.2],
      ["accountants", 0.2],
      ["specialists", 0.2],
      ["experts", 0.2],
      ["consultants", 0.2],
      ["assistants", 0.2],
      ["marketters", 0.2],
      ["analysts", 0.2],
      ["executives", 0.2],
      ["angels", 0.25],
      ["wages", 0.25]
    ];

    const match = factors.find(([needle]) => name.includes(needle));
    return match ? match[1] : 0.1;
  }

  function readMouseCps(game, currentCps, config) {
    const direct = Number(game && game.computedMouseCps);
    if (Number.isFinite(direct) && direct > 0) return direct * getConfiguredClickRate(config);

    if (game && typeof game.mouseCps === "function") {
      try {
        const value = Number(game.mouseCps());
        if (Number.isFinite(value) && value > 0) return value * getConfiguredClickRate(config);
      } catch (_error) {
        // Fall through to configured click-rate estimate.
      }
    }

    return Math.max(0, currentCps * 0.01 * getConfiguredClickRate(config));
  }

  function getConfiguredClickRate(config) {
    const autoClicker = config && config.autoClicker ? config.autoClicker : {};
    const configured = Number(autoClicker.clicksPerSecond);
    if (Number.isFinite(configured) && configured > 0 && (state.clickerRunning || autoClicker.enabledAtStartup === true)) {
      return Math.min(100, configured);
    }
    const mode = resolveEffectivePlayStyle(config, normalizePlayStyle(config && config.playStyle));
    const attentionRate = clamp01(Number(config && config.attentionRate));
    if (mode === "active") return Math.max(0.25, 0.5 + attentionRate * 2);
    if (mode === "hybrid") return Math.max(0.1, attentionRate);
    return 0.05 + attentionRate * 0.1;
  }

  function readPercentIncrease(description, anchors) {
    for (const anchor of anchors) {
      if (!description.includes(anchor)) continue;
      const anchorIndex = description.indexOf(anchor);
      const nearby = description.slice(Math.max(0, anchorIndex - 80), anchorIndex + 140);
      const match = nearby.match(/\+?\s*([\d,.]+)\s*%/);
      if (match) return parseFloat(match[1].replace(/,/g, "")) / 100;
    }
    return 0;
  }

  function readAllBuildingsMultiplier(description) {
    const hasAllBuildingsAnchor = [
      "all buildings",
      "every building",
      "所有建筑",
      "全部建筑",
      "每种建筑",
      "各建筑"
    ].some((anchor) => description.includes(anchor));
    if (!hasAllBuildingsAnchor) return 0;
    return readTextMultiplier(description);
  }

  function estimateBuildingTiedUpgrade(game, description) {
    for (const object of game.ObjectsById || []) {
      const names = uniqueStrings([
        object.name,
        object.single,
        object.plural,
        object.name ? `${object.name}s` : ""
      ]).map((name) => name.toLowerCase());

      if (!names.some((name) => name && description.includes(name))) continue;

      const totalCps = estimateBuildingTotalCps(game, object);
      if (totalCps <= 0) return null;

      const percent = readPercentIncrease(description, names);
      if (percent > 0) {
        const gain = totalCps * percent;
        return {
          cpsGain: gain,
          gainVector: createGainVector({ passive: gain }),
          source: `upgrade-${object.name}-plus-${(percent * 100).toFixed(2)}pct`,
          confidence: "parsed",
          tags: ["upgrade", "building-tied", object.name],
          targetClass: object.name === "Cursor" ? "cursor-finger" : object.name === "Grandma" ? "grandma-related" : "building-specific"
        };
      }

      const multiplier = readTextMultiplier(description);
      if (multiplier > 1) {
        const gain = totalCps * (multiplier - 1);
        return {
          cpsGain: gain,
          gainVector: createGainVector({ passive: gain }),
          source: `upgrade-${object.name}-x${multiplier}`,
          confidence: "parsed",
          tags: ["upgrade", "building-tied", object.name],
          targetClass: object.name === "Cursor" ? "cursor-finger" : object.name === "Grandma" ? "grandma-related" : "building-specific"
        };
      }
    }

    return null;
  }

  function estimateBuildingTotalCps(game, object) {
    if (Number.isFinite(object.storedTotalCps) && object.storedTotalCps > 0) {
      return Number(object.storedTotalCps);
    }

    const perBuilding = estimateBuildingCpsGain(game, object);
    const amount = Number(object.amount) || 0;
    return perBuilding * amount;
  }

  function readTextMultiplier(text) {
    const numericTimes = text.match(/(\d+(?:\.\d+)?)\s*(?:x|times|time)\s+as\s+efficient/);
    if (numericTimes) return Number(numericTimes[1]);

    const numericChineseTimes = text.match(/(\d+(?:\.\d+)?)\s*(?:x|倍|倍效率|倍产量|倍生产)/);
    if (numericChineseTimes) return Number(numericChineseTimes[1]);

    const words = [
      ["twice", 2],
      ["double", 2],
      ["triple", 3],
      ["three times", 3],
      ["quadruple", 4],
      ["four times", 4],
      ["quintuple", 5],
      ["five times", 5],
      ["ten times", 10],
      ["翻倍", 2],
      ["倍增", 2],
      ["双倍", 2],
      ["两倍", 2],
      ["二倍", 2],
      ["三倍", 3],
      ["四倍", 4],
      ["五倍", 5],
      ["十倍", 10]
    ];

    for (const [word, value] of words) {
      if (text.includes(word)) return value;
    }

    return 0;
  }

  function findBuildingElement(object) {
    if (!object) return null;
    if (object.l instanceof Element) return object.l;
    return document.getElementById(`product${object.id}`);
  }

  function findUpgradeElement(upgrade) {
    if (!upgrade) return null;
    if (upgrade.l instanceof Element) return upgrade.l;

    const byId = document.getElementById(`upgrade${upgrade.id}`);
    if (isUpgradeElementFor(byId, upgrade)) return byId;

    const crates = Array.from(document.querySelectorAll("#upgrades .crate.upgrade, .crate.upgrade"));
    return crates.find((element) => isUpgradeElementFor(element, upgrade)) || null;
  }

  function isUpgradeElementFor(element, upgrade) {
    if (!element || !upgrade) return false;

    const onclick = element.getAttribute("onclick") || "";
    const dataId = element.getAttribute("data-id") || element.dataset.id || "";
    const dataName = element.getAttribute("data-name") || element.dataset.name || "";
    const title = element.getAttribute("title") || element.getAttribute("aria-label") || "";
    const escapedName = String(upgrade.name || "").replace(/'/g, "\\'");

    return (
      dataId === String(upgrade.id) ||
      dataName === String(upgrade.name) ||
      title.includes(String(upgrade.name || "")) ||
      onclick.includes(`UpgradesById[${upgrade.id}]`) ||
      onclick.includes(`Upgrades['${escapedName}']`)
    );
  }

  function isElementEnabled(element) {
    if (!element) return false;
    if (element.disabled) return false;
    if (element.getAttribute("aria-disabled") === "true") return false;
    return !element.classList.contains("disabled") && !element.classList.contains("locked");
  }

  function clickElement(element, options) {
    if (!element) return false;
    const requireEnabled = !options || options.requireEnabled !== false;
    if (requireEnabled && !isElementEnabled(element)) return false;

    const eventInit = {
      bubbles: true,
      cancelable: true,
      view: window
    };

    element.dispatchEvent(new MouseEvent("pointerdown", eventInit));
    element.dispatchEvent(new MouseEvent("mousedown", eventInit));
    element.dispatchEvent(new MouseEvent("mouseup", eventInit));
    element.dispatchEvent(new MouseEvent("click", eventInit));
    return true;
  }

  function parseHumanNumber(text) {
    if (text == null) return NaN;
    const normalized = String(text).replace(/\u00a0/g, " ").trim().toLowerCase();
    if (!normalized) return NaN;

    const match = normalized.match(/([-+]?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?)(?:\s*([a-z]+))?/i);
    if (!match) return NaN;

    const base = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(base)) return NaN;

    const suffix = match[2] || "";
    const multipliers = {
      k: 1e3,
      thousand: 1e3,
      m: 1e6,
      million: 1e6,
      b: 1e9,
      billion: 1e9,
      t: 1e12,
      trillion: 1e12,
      qa: 1e15,
      quadrillion: 1e15,
      qi: 1e18,
      quintillion: 1e18,
      sx: 1e21,
      sextillion: 1e21,
      sp: 1e24,
      septillion: 1e24,
      oc: 1e27,
      octillion: 1e27,
      no: 1e30,
      nonillion: 1e30,
      dc: 1e33,
      decillion: 1e33,
      undecillion: 1e36,
      duodecillion: 1e39,
      tredecillion: 1e42,
      quattuordecillion: 1e45,
      quindecillion: 1e48,
      sexdecillion: 1e51,
      septendecillion: 1e54,
      octodecillion: 1e57,
      novemdecillion: 1e60,
      vigintillion: 1e63
    };

    return base * (multipliers[suffix] || 1);
  }

  function textOf(element) {
    return element ? element.textContent || "" : "";
  }

  function stripHtml(value) {
    return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function matchesSelector(element, selector) {
    if (!element || !selector) return false;
    try {
      return element.matches(selector);
    } catch (_error) {
      return false;
    }
  }

  function uniqueStrings(values) {
    return Array.from(new Set(values.filter((value) => typeof value === "string" && value.trim()).map((value) => value.trim())));
  }

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.min(max, Math.max(min, number));
  }

  function clamp01(value) {
    return clamp(value, 0, 1);
  }

  function calculateReserveCookies(resource, cps, config) {
    const mode = String(config.reserveCookiesMode || "none").toLowerCase();
    const currentResource = Math.max(0, Number(resource) || 0);
    const currentCps = Math.max(0, Number(cps) || 0);

    if (mode === "custom") {
      return Math.min(currentResource, Math.max(0, Number(config.customReserveCookies) || 0));
    }

    if (mode === "lucky") {
      const multiplier = Math.max(0, Number(config.reserveCookiesMultiplier) || 0);
      return Math.min(currentResource, currentCps * multiplier);
    }

    if (mode === "auto") {
      return calculateReserveStatus(currentResource, currentCps, {}, config).hardReserve;
    }

    return 0;
  }

  function getEffectivePlanningHorizonSeconds(config) {
    const configuredHorizon = Math.max(0, Number(config.planningHorizonSeconds) || 0);
    if (config.ascensionMode !== "manual") return configuredHorizon;

    const planned = Number(config.plannedAscensionSeconds);
    if (!Number.isFinite(planned) || planned < 0) return configuredHorizon;

    return Math.min(configuredHorizon, planned);
  }

  function normalizeConfidence(value) {
    const confidence = String(value || "heuristic").toLowerCase();
    if (
      confidence === "exact" ||
      confidence === "high" ||
      confidence === "parsed" ||
      confidence === "heuristic" ||
      confidence === "unknown" ||
      confidence === "unsafe"
    ) {
      return confidence;
    }
    return "heuristic";
  }

  function getConfidenceMultiplier(confidence, config) {
    const multipliers = config.confidenceMultipliers || {};
    const configured = Number(multipliers[confidence]);
    if (Number.isFinite(configured)) return Math.max(0, configured);

    if (confidence === "exact") return 1;
    if (confidence === "high") return 0.95;
    if (confidence === "parsed") return 0.85;
    if (confidence === "heuristic") return 0.4;
    return 0;
  }

  function isBlacklistedCandidate(candidate, config) {
    return listIncludes(config.blacklistIds, candidate && candidate.id) ||
      nameListIncludes(config.blacklistNames, candidate && candidate.name);
  }

  function isWhitelistedCandidate(candidate, config) {
    return listIncludes(config.whitelistIds, candidate && candidate.id);
  }

  function isForceBuyCandidate(candidate, config) {
    return listIncludes(config.forceBuyIds, candidate && candidate.id);
  }

  function listIncludes(list, value) {
    if (!Array.isArray(list) || value == null) return false;
    const normalized = String(value).trim();
    return list.some((item) => String(item).trim() === normalized);
  }

  function nameListIncludes(list, value) {
    if (!Array.isArray(list) || value == null) return false;
    const normalized = String(value).trim().toLowerCase();
    return list.some((item) => String(item).trim().toLowerCase() === normalized);
  }

  function formatNumber(value) {
    if (!Number.isFinite(Number(value))) return String(value);
    const number = Number(value);
    if (window.Game && typeof window.Game.Beautify === "function") {
      try {
        return window.Game.Beautify(number);
      } catch (_error) {
        // Fall through to local formatter.
      }
    }

    if (Math.abs(number) >= 1e6 || Math.abs(number) < 0.01 && number !== 0) {
      return number.toExponential(3);
    }

    return number.toLocaleString(undefined, { maximumFractionDigits: 3 });
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(Number(seconds))) return "infinite";
    const totalSeconds = Math.max(0, Math.round(Number(seconds)));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${secs}s`;
    return `${secs}s`;
  }

  function formatScore(value) {
    if (!Number.isFinite(Number(value))) return String(value);
    return Number(value).toFixed(4);
  }

  function deepMerge(target, source) {
    const output = target && typeof target === "object" ? target : {};
    if (!source || typeof source !== "object") return output;

    for (const [key, value] of Object.entries(source)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        output[key] = deepMerge(output[key] && typeof output[key] === "object" ? output[key] : {}, value);
      } else {
        output[key] = value;
      }
    }

    return output;
  }

  function clonePlain(value) {
    if (value == null) return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
    if (typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(clonePlain);

    const output = {};
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "function") continue;
      output[key] = clonePlain(item);
    }
    return output;
  }

  function ensurePanel() {
    if (!state.config.showPanel) {
      if (state.panel) state.panel.remove();
      state.panel = null;
      return;
    }

    if (state.panel && document.body.contains(state.panel)) return;
    if (!document.body) return;

    const panel = document.createElement("div");
    panel.id = "cps-optimizer-panel";
    panel.style.cssText = [
      "position:fixed",
      "right:12px",
      "bottom:12px",
      "z-index:2147483647",
      "width:280px",
      "padding:10px",
      "background:rgba(20,20,22,0.92)",
      "color:#f6f2e8",
      "font:12px/1.4 system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif",
      "border:1px solid rgba(255,255,255,0.22)",
      "box-shadow:0 10px 30px rgba(0,0,0,0.35)",
      "border-radius:8px"
    ].join(";");

    panel.innerHTML = [
      "<div style='display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;'>",
      "<strong>CPS Optimizer</strong>",
      "<span data-role='status'>Stopped</span>",
      "</div>",
      "<div data-role='body' style='min-height:58px;margin-bottom:8px;color:#ddd;'>No decision yet.</div>",
      "<div data-role='clicker' style='margin-bottom:8px;color:#ddd;'>Clicker: Off</div>",
      "<div data-role='golden-cookie' style='margin-bottom:8px;color:#ddd;'>Golden: Off</div>",
      "<div style='display:flex;gap:6px;margin-bottom:6px;'>",
      "<button data-action='start' type='button'>Start</button>",
      "<button data-action='stop' type='button'>Stop</button>",
      "<button data-action='once' type='button'>Once</button>",
      "</div>",
      "<div style='display:flex;gap:6px;'>",
      "<button data-action='clicker-toggle' type='button'>Clicker On</button>",
      "<button data-action='clicker-faster' type='button'>Faster</button>",
      "<button data-action='clicker-slower' type='button'>Slower</button>",
      "</div>",
      "<div style='display:flex;gap:6px;margin-top:6px;'>",
      "<button data-action='golden-toggle' type='button'>Golden Off</button>",
      "</div>"
    ].join("");

    panel.querySelectorAll("button").forEach((button) => {
      button.style.cssText = [
        "flex:1",
        "padding:5px 6px",
        "border:1px solid rgba(255,255,255,0.28)",
        "border-radius:6px",
        "background:#2f3137",
        "color:#fff",
        "cursor:pointer",
        "font:inherit"
      ].join(";");
    });

    panel.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const action = button.getAttribute("data-action");
      if (action === "start") api.start();
      if (action === "stop") api.stop();
      if (action === "once") api.once();
      if (action === "clicker-toggle") api.toggleClicker();
      if (action === "clicker-faster") {
        const next = Math.min(100, Math.round(state.config.autoClicker.clicksPerSecond * 1.5));
        api.configure({ autoClicker: { clicksPerSecond: Math.max(1, next) } });
        if (!state.clickerRunning) api.startClicker();
      }
      if (action === "clicker-slower") {
        const next = Math.max(1, Math.round(state.config.autoClicker.clicksPerSecond / 1.5));
        api.configure({ autoClicker: { clicksPerSecond: next } });
      }
      if (action === "golden-toggle") api.toggleGoldenCookieClicker();
    });

    document.body.appendChild(panel);
    state.panel = panel;
    updatePanel(state.lastDecision);
  }

  function updatePanel(entry) {
    if (!state.panel) return;
    updatePanelStatus(state.running ? "Running" : "Stopped");
    updateClickerPanel(true);
    updateGoldenCookiePanel(true);

    const body = state.panel.querySelector("[data-role='body']");
    if (!body) return;

    if (!entry) {
      body.textContent = "No decision yet.";
      return;
    }

    const target = entry.decision.target;
    const targetLine = target
      ? `${target.name} (${target.type})`
      : "No target";

    body.innerHTML = [
      `<div><strong>${escapeHtml(entry.decision.action.toUpperCase())}</strong>: ${escapeHtml(targetLine)}</div>`,
      `<div>Resource: ${escapeHtml(formatNumber(entry.resource))} | CPS: ${escapeHtml(formatNumber(entry.cps))}</div>`,
      `<div>${escapeHtml(entry.decision.reason)}</div>`
    ].join("");
  }

  function updatePanelStatus(status) {
    if (!state.panel) return;
    const statusNode = state.panel.querySelector("[data-role='status']");
    if (statusNode) statusNode.textContent = status;
  }

  function updateClickerPanel(force) {
    if (!state.panel) return;
    const now = Date.now();
    if (!force && now - state.clickerLastPanelAt < 500) return;
    state.clickerLastPanelAt = now;

    const clickerNode = state.panel.querySelector("[data-role='clicker']");
    if (clickerNode) {
      const error = state.clickerLastError ? ` | ${state.clickerLastError}` : "";
      clickerNode.textContent = `Clicker: ${state.clickerRunning ? "On" : "Off"} | ${state.config.autoClicker.clicksPerSecond}/s | ${state.clickerClickCount} clicks${error}`;
    }

    const toggleButton = state.panel.querySelector("button[data-action='clicker-toggle']");
    if (toggleButton) {
      toggleButton.textContent = state.clickerRunning ? "Clicker Off" : "Clicker On";
    }
  }

  function updateGoldenCookiePanel(force) {
    if (!state.panel) return;
    const now = Date.now();
    if (!force && now - state.goldenCookieLastPanelAt < 500) return;
    state.goldenCookieLastPanelAt = now;

    const goldenNode = state.panel.querySelector("[data-role='golden-cookie']");
    if (goldenNode) {
      const error = state.goldenCookieLastError ? ` | ${state.goldenCookieLastError}` : "";
      const wrath = state.config.goldenCookieClicker.includeWrathCookies ? " + wrath" : "";
      goldenNode.textContent = `Golden: ${state.goldenCookieRunning ? "On" : "Off"} | ${state.goldenCookieClickCount} clicked${wrath}${error}`;
    }

    const toggleButton = state.panel.querySelector("button[data-action='golden-toggle']");
    if (toggleButton) {
      toggleButton.textContent = state.goldenCookieRunning ? "Golden Off" : "Golden On";
    }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
})();

(function initCookieClickerOptimizerV2Adapter() {
  "use strict";

  const CC2_PANEL_ID = "cc2-v2-debug-panel";
  const CC2_MISSING_MATH_LAYER_ERROR = "CookieClickerMathModelV2 is missing. Bundle math-modeling-layer.js before running the userscript.";
  const CC2_BUILDING_SLOT_COUNT = 20;

  const CC2_RUNTIME_CONFIG = {
    dryRunOnly: true,
    allowExecutor: false,
    decisionIntervalMs: 5000,
    debugPanelEnabled: true,
    debugPanelCollapsed: false,
    maxTopCandidatesShown: 8,
    mathOptions: {
      searchDepth: 2,
      beamWidth: 4
    },
    safetyRules: {
      neverSpendBelowHardReserve: true,
      doNotSellKeyBuildings: true,
      doNotCastBadSpells: true,
      doNotClickWrathDuringUnsafeState: true,
      doNotAscendAutomaticallyWithoutApproval: true
    }
  };

  let lastGameState = null;
  let lastModelResult = null;
  let lastRunError = null;
  let lastExecutionResult = null;
  let cc2IntervalId = null;

  function getGameOrNull() {
    if (!window.Game) return null;
    if (window.Game.ready !== true) return null;
    return window.Game;
  }

  function safeNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function safeBoolean(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
  }

  function safeString(value, fallback) {
    return value !== null && value !== undefined ? String(value) : fallback;
  }

  function safeArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function safeObject(value) {
    return value !== null && typeof value === "object" && Array.isArray(value) === false ? value : {};
  }

  function callNumber(fn, fallback) {
    try {
      return safeNumber(fn(), fallback);
    } catch (_error) {
      return fallback;
    }
  }

  function nowSeconds() {
    return Date.now() / 1000;
  }

  function normalizeRemainingFrames(frames) {
    const fps = safeNumber(window.Game && window.Game.fps, 30);
    const effectiveFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
    return safeNumber(frames, 0) / effectiveFps;
  }

  function inferBuffAffects(buff, name) {
    const affects = [];
    const source = safeObject(buff);
    const buffName = safeString(name, "");
    const cpsMultiplier = Number(source.multCpS);
    const clickMultiplier = Number(source.multClick);

    if (Number.isFinite(cpsMultiplier) && cpsMultiplier !== 1) affects.push("cps");
    if (Number.isFinite(clickMultiplier) && clickMultiplier !== 1) affects.push("click");
    if (/frenzy|clot|elder frenzy|dragon harvest|building special/i.test(buffName)) affects.push("cps");
    if (/click frenzy|dragonflight/i.test(buffName)) affects.push("click");
    if (/discount|haggler/i.test(buffName)) affects.push("price");

    return Array.from(new Set(affects));
  }

  function inferBuffType(buff, name, affects) {
    const buffName = safeString(name, "");
    const normalizedAffects = safeArray(affects);
    const affectsClick = normalizedAffects.includes("click");
    const affectsCps = normalizedAffects.includes("cps");

    if (affectsClick && !affectsCps) return "click";
    if (affectsCps && !affectsClick) return "cps";
    if (affectsCps && affectsClick) return "combo";
    if (/clot|rusted|debuff/i.test(buffName)) return "negative";
    if (/dragon harvest|building special|elder frenzy/i.test(buffName)) return "special";
    return "special";
  }

  function mapShimmerType(rawType) {
    if (rawType === "golden") return "golden_cookie";
    if (rawType === "reindeer") return "reindeer";
    if (rawType === "wrath") return "wrath_cookie";
    if (rawType === "cookie") return "golden_cookie";
    return String(rawType || "unknown");
  }

  function mapGrandmapocalypseStage(value) {
    if (value === 0) return "inactive";
    if (value === 1) return "awoken";
    if (value === 2) return "displeased";
    if (value >= 3) return "angered";
    return "inactive";
  }

  function copyTextToClipboard(text) {
    const value = String(text);
    if (typeof GM_setClipboard === "function") {
      GM_setClipboard(value);
      return true;
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(value);
    }

    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "readonly");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }

  function captureGameStateV2() {
    const Game = getGameOrNull();
    if (!Game) return createUnavailableGameState();

    const shimmerState = captureShimmerState(Game);
    const economyState = captureEconomyState(Game);

    return {
      economyState,
      bankReserveState: captureBankReserveState(economyState),
      buildingState: captureBuildingState(Game),
      upgradeState: captureUpgradeState(Game),
      achievementMilkState: captureAchievementMilkState(Game),
      buffState: captureBuffState(Game),
      shimmerState,
      grandmapocalypseState: captureGrandmapocalypseState(Game),
      pantheonState: capturePantheonState(Game),
      grimoireState: captureGrimoireState(Game),
      gardenState: captureGardenState(Game),
      stockMarketState: captureStockMarketState(Game),
      dragonState: captureDragonState(Game),
      sugarLumpState: captureSugarLumpState(Game),
      seasonState: captureSeasonState(Game, shimmerState),
      ascensionState: captureAscensionState(Game),
      priceModifierState: capturePriceModifierState(Game),
      automationState: captureAutomationState(),
      candidateState: captureCandidateState(),
      environmentState: captureEnvironmentState(Game)
    };
  }

  function createUnavailableGameState() {
    return {
      economyState: {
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
      },
      bankReserveState: {
        targetCookies: null,
        targetSecondsOfBaseCps: null,
        targetSecondsOfLiveCps: null,
        reason: null,
        hardReserve: null,
        softReserve: null,
        penaltyIfViolated: null,
        bankAfterCandidatePurchase: null,
        reserveSatisfied: null
      },
      buildingState: {
        buildingCounts: [],
        buildingLevels: [],
        buildingPrices: [],
        buildingSellValues: [],
        buildingBaseCps: [],
        buildingEffectiveCps: [],
        buildingCpsContribution: [],
        bulkBuyCosts: { buy1: [], buy10: [], buy100: [], buyMax: [] },
        bulkBuyGains: { buy1: [], buy10: [], buy100: [], buyMax: [] },
        nextBuildingThresholds: [],
        sellEfficiency: []
      },
      upgradeState: {
        ownedUpgrades: [],
        storeUpgrades: [],
        affordableStoreUpgrades: [],
        visibleButUnaffordableUpgrades: [],
        lockedKnownUpgrades: [],
        upgradeCandidates: [],
        upgradeChains: [],
        nextUnlocks: createNextUnlocksState(),
        upgradeMetadata: [],
        toggleUpgradesState: [],
        researchState: createResearchState(),
        seasonalDrops: createSeasonalDropsState(),
        heavenlyUpgrades: createHeavenlyUpgradesState()
      },
      achievementMilkState: {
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
      },
      buffState: {
        buffs: [],
        cpsBuffs: [],
        clickBuffs: [],
        negativeBuffs: [],
        buffMultipliers: {
          cpsMultiplier: null,
          clickMultiplier: null,
          buildingMultiplier: null,
          priceMultiplier: null
        },
        buffRemainingTimes: {},
        comboState: {
          isComboActive: null,
          comboType: null,
          activeComponents: [],
          estimatedValue: null,
          remainingWindow: null,
          recommendedAction: null
        }
      },
      shimmerState: {
        shimmersOnScreen: [],
        goldenCookiesOnScreen: null,
        wrathCookiesOnScreen: null,
        reindeerOnScreen: null,
        shimmerDetails: [],
        goldenCookieSystem: createGoldenCookieSystemState(null),
        wrathCookieSystem: {},
        reindeerSystem: {}
      },
      grandmapocalypseState: {
        grandmapocalypseStage: null,
        researchState: null,
        pledgeState: { active: null, remainingTime: null, canBuyPledge: null, pledgeCost: null },
        covenantState: { active: null, cpsPenalty: null, canRevoke: null, revokeCost: null },
        wrinklers: [],
        wrinklerCount: null,
        maxWrinklers: null,
        totalSuckedCookies: null,
        wrathCookieRate: null
      },
      pantheonState: createLockedPantheonState(null),
      grimoireState: createGrimoireState(false, null, null, 0, 0, 0, null),
      gardenState: createGardenState(false, null, null, null, false),
      stockMarketState: createStockMarketState(false, null, null, null, null),
      dragonState: {
        unlocked: null,
        dragonLevel: null,
        dragonAuras: { primary: null, secondary: null },
        auraSlots: null,
        canSwitchAura: null,
        switchAuraCost: null,
        dragonDrops: [],
        dragonBuffs: []
      },
      sugarLumpState: {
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
      },
      seasonState: {
        currentSeason: null,
        seasonRemainingTime: null,
        seasonSwitchCost: null,
        canSwitchSeason: null,
        seasonalUpgrades: [],
        seasonalDrops: [],
        santaState: {
          santaLevel: null,
          santaUpgrades: [],
          missingSantaUpgrades: [],
          canUpgradeSanta: null,
          upgradeCost: null
        },
        reindeerState: {
          onScreen: null,
          spawnTime: null,
          remainingTime: null,
          clickedCount: null,
          missedCount: null,
          lastReward: null
        }
      },
      ascensionState: {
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
      },
      priceModifierState: {
        globalPriceMultiplier: null,
        buildingPriceMultipliers: [],
        upgradePriceMultipliers: [],
        activeDiscounts: [],
        activePriceDebuffs: []
      },
      automationState: captureAutomationState(),
      candidateState: captureCandidateState(),
      environmentState: {
        gameVersion: null,
        platform: "web",
        modded: null,
        activeMods: [],
        saveSeed: null,
        currentTime: nowSeconds(),
        tickRate: null,
        debugMode: true
      }
    };
  }

  function captureEconomyState(Game) {
    const cookies = safeNumber(Game.cookies, 0);
    const baseCps = safeNumber(Game.cookiesPs, 0);
    const capturedCpsBuffMultiplier = getCapturedCpsBuffMultiplier(Game);
    const cookiesPerClick = safeNumber(Game.computedMouseCps, safeNumber(Game.mouseCps, 0));
    const configuredClicksPerSecond = Number(CC2_RUNTIME_CONFIG.clicksPerSecond);

    return {
      cookies,
      bank: cookies,
      baseCps,
      liveCps: baseCps * capturedCpsBuffMultiplier,
      rawCps: baseCps,
      cookiesPerClick,
      effectiveClickCps: Number.isFinite(configuredClicksPerSecond) ? cookiesPerClick * configuredClicksPerSecond : 0,
      cookiesEarnedThisAscension: safeNumber(Game.cookiesEarned, null),
      cookiesBakedThisRun: safeNumber(Game.cookiesReset, null),
      cookiesBakedAllTime: safeNumber(Game.cookiesEarned, null),
      highestUnbuffedCpsThisAscension: safeNumber(Game.cookiesPs, baseCps)
    };
  }

  function getCapturedCpsBuffMultiplier(Game) {
    let multiplier = 1;
    let hasCpsBuff = false;
    Object.values(safeObject(Game.buffs)).forEach((buff) => {
      const value = Number(buff && buff.multCpS);
      if (Number.isFinite(value) && value > 0) {
        multiplier *= value;
        hasCpsBuff = true;
      }
    });
    return hasCpsBuff ? multiplier : 1;
  }

  function captureBankReserveState(economyState) {
    const baseCps = safeNumber(economyState && economyState.baseCps, 0);
    const liveCps = safeNumber(economyState && economyState.liveCps, 0);
    const bank = safeNumber(economyState && economyState.bank, 0);
    const targetSeconds = 6000;
    const targetCookies = baseCps * targetSeconds;

    return {
      targetCookies,
      targetSecondsOfBaseCps: targetSeconds,
      targetSecondsOfLiveCps: liveCps > 0 ? targetCookies / liveCps : null,
      reason: "lucky_cap",
      hardReserve: targetCookies,
      softReserve: targetCookies * 0.5,
      penaltyIfViolated: null,
      bankAfterCandidatePurchase: null,
      reserveSatisfied: bank >= targetCookies
    };
  }

  function captureBuildingState(Game) {
    const objects = safeArray(Game.ObjectsById);
    const buildingCounts = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingLevels = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingPrices = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingSellValues = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingBaseCps = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingEffectiveCps = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const buildingCpsContribution = Array(CC2_BUILDING_SLOT_COUNT).fill(0);
    const bulkBuyCosts = {
      buy1: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
      buy10: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
      buy100: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
      buyMax: Array.from({ length: CC2_BUILDING_SLOT_COUNT }, () => ({ amount: 0, cost: 0 }))
    };
    const cookies = safeNumber(Game.cookies, 0);

    for (let index = 0; index < CC2_BUILDING_SLOT_COUNT; index += 1) {
      const object = objects[index];
      if (!object) continue;

      buildingCounts[index] = safeNumber(object.amount, 0);
      buildingLevels[index] = safeNumber(object.level, 0);
      buildingPrices[index] = callNumber(() => object.getPrice(), safeNumber(object.price, 0));
      buildingSellValues[index] = callNumber(() => object.sellPrice(1), buildingPrices[index] * 0.25);
      buildingBaseCps[index] = typeof object.storedCps === "function"
        ? callNumber(() => object.storedCps(), 0)
        : safeNumber(object.storedCps, 0);
      buildingEffectiveCps[index] = typeof object.cps === "function"
        ? callNumber(() => object.cps(Game), buildingBaseCps[index])
        : buildingBaseCps[index];

      bulkBuyCosts.buy1[index] = callNumber(() => object.getSumPrice(1), geometricCost(buildingPrices[index], 1));
      bulkBuyCosts.buy10[index] = callNumber(() => object.getSumPrice(10), geometricCost(buildingPrices[index], 10));
      bulkBuyCosts.buy100[index] = callNumber(() => object.getSumPrice(100), geometricCost(buildingPrices[index], 100));
      bulkBuyCosts.buyMax[index] = calculateBuyMaxCost(buildingPrices[index], cookies);
    }

    const effectiveCpsSum = buildingEffectiveCps.reduce((total, value) => total + safeNumber(value, 0), 0);
    for (let index = 0; index < CC2_BUILDING_SLOT_COUNT; index += 1) {
      buildingCpsContribution[index] = effectiveCpsSum > 0 ? buildingEffectiveCps[index] / effectiveCpsSum : 0;
    }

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
        buy1: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
        buy10: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
        buy100: Array(CC2_BUILDING_SLOT_COUNT).fill(0),
        buyMax: Array(CC2_BUILDING_SLOT_COUNT).fill(0)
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

  function calculateBuyMaxCost(currentPrice, cookies) {
    let amount = 0;
    let cost = 0;
    let price = safeNumber(currentPrice, 0);
    const availableCookies = safeNumber(cookies, 0);

    while (amount < 10000 && Number.isFinite(price) && price > 0 && cost + price <= availableCookies) {
      cost += price;
      amount += 1;
      price *= 1.15;
    }

    return { amount, cost };
  }

  function captureUpgradeState(Game) {
    const allUpgrades = safeArray(Game.UpgradesById);
    const storeUpgradeObjects = safeArray(Game.UpgradesInStore);
    const affordableStoreUpgrades = storeUpgradeObjects
      .filter((upgrade) => isUpgradeAffordable(upgrade, Game))
      .map(mapUpgradeItem);
    const affordableSet = new Set(storeUpgradeObjects.filter((upgrade) => isUpgradeAffordable(upgrade, Game)));

    return {
      ownedUpgrades: allUpgrades.filter((upgrade) => upgrade && upgrade.bought === 1).map(mapUpgradeItem),
      storeUpgrades: storeUpgradeObjects.map(mapUpgradeItem),
      affordableStoreUpgrades,
      visibleButUnaffordableUpgrades: storeUpgradeObjects.filter((upgrade) => !affordableSet.has(upgrade)).map(mapUpgradeItem),
      lockedKnownUpgrades: [],
      upgradeCandidates: [],
      upgradeChains: [],
      nextUnlocks: createNextUnlocksState(),
      upgradeMetadata: allUpgrades.map(mapUpgradeItem),
      toggleUpgradesState: [],
      researchState: createResearchState(),
      seasonalDrops: createSeasonalDropsState(),
      heavenlyUpgrades: createHeavenlyUpgradesState()
    };
  }

  function isUpgradeAffordable(upgrade, Game) {
    if (!upgrade) return false;
    if (typeof upgrade.canBuy === "function") {
      try {
        return Boolean(upgrade.canBuy());
      } catch (_error) {
        return false;
      }
    }

    const fallbackPrice = callNumber(() => upgrade.getPrice(), safeNumber(upgrade.basePrice, safeNumber(upgrade.price, 0)));
    return (upgrade.unlocked === 1 || upgrade.unlocked === true) && upgrade.bought !== 1 && fallbackPrice <= safeNumber(Game.cookies, 0);
  }

  function mapUpgradeItem(upgrade) {
    const name = safeString(upgrade && upgrade.name, "");
    const pool = safeString(upgrade && upgrade.pool, "");

    return {
      id: safeNumber(upgrade && upgrade.id, null),
      name,
      price: callNumber(() => upgrade.getPrice(), safeNumber(upgrade && upgrade.basePrice, safeNumber(upgrade && upgrade.price, 0))),
      pool,
      type: inferUpgradeType(upgrade),
      order: safeNumber(upgrade && upgrade.order, null),
      unlocked: safeBoolean((upgrade && upgrade.unlocked === 1) || (upgrade && upgrade.unlocked === true), false),
      bought: safeBoolean((upgrade && upgrade.bought === 1) || (upgrade && upgrade.bought === true), false),
      isToggle: isToggleUpgrade(upgrade),
      isSeasonal: /christmas|halloween|easter|valentine|business/i.test(pool) || /reindeer|santa|egg|heart|cookie/i.test(name),
      isHeavenly: pool === "prestige",
      isResearch: isResearchUpgrade(upgrade),
      isFortune: isFortuneUpgrade(upgrade),
      isCookieUpgrade: isCookieUpgrade(upgrade),
      isKittenUpgrade: isKittenUpgrade(upgrade),
      isGoldenCookieUpgrade: isGoldenCookieUpgrade(upgrade)
    };
  }

  function inferUpgradeType(upgrade) {
    if (isKittenUpgrade(upgrade)) return "kitten";
    if (isGoldenCookieUpgrade(upgrade)) return "golden";
    if (isResearchUpgrade(upgrade)) return "research";
    if (upgrade && upgrade.pool === "prestige") return "heavenly";
    if (isToggleUpgrade(upgrade)) return "toggle";
    if (isFortuneUpgrade(upgrade)) return "fortune";
    if (isCookieUpgrade(upgrade)) return "cookie";
    return safeString(upgrade && upgrade.pool, "unknown");
  }

  function isToggleUpgrade(upgrade) {
    return Boolean(upgrade && (upgrade.pool === "toggle" || /switch|veil/i.test(upgrade.name || "")));
  }

  function isResearchUpgrade(upgrade) {
    return Boolean(upgrade && /research|bingo|one mind|communal brainsweep|elder pact/i.test(upgrade.name || ""));
  }

  function isFortuneUpgrade(upgrade) {
    return Boolean(upgrade && (upgrade.pool === "fortune" || /fortune/i.test(upgrade.name || "")));
  }

  function isCookieUpgrade(upgrade) {
    return Boolean(upgrade && (upgrade.pool === "cookie" || /cookie/i.test(upgrade.name || "")));
  }

  function isKittenUpgrade(upgrade) {
    return Boolean(upgrade && /kitten/i.test(upgrade.name || ""));
  }

  function isGoldenCookieUpgrade(upgrade) {
    return Boolean(upgrade && /golden|lucky|serendipity/i.test(upgrade.name || ""));
  }

  function createNextUnlocksState() {
    return {
      buildingThresholdUnlocks: [],
      achievementUnlocks: [],
      goldenCookieUnlocks: [],
      researchUnlocks: [],
      seasonUnlocks: [],
      heavenlyUnlocks: []
    };
  }

  function createResearchState() {
    return {
      isResearchActive: null,
      currentResearchUpgrade: null,
      nextResearchUpgrade: null,
      timeRemaining: null,
      researchPurchased: [],
      oneMindUnlocked: null,
      grandmapocalypseProgress: null
    };
  }

  function createSeasonalDropsState() {
    return {
      christmasDrops: [],
      halloweenDrops: [],
      easterEggs: [],
      valentinesUpgrades: [],
      businessDayUpgrades: [],
      missingDrops: [],
      dropRateModifiers: []
    };
  }

  function createHeavenlyUpgradesState() {
    return {
      owned: [],
      available: [],
      affordable: [],
      lockedKnown: [],
      permanentUpgradeSlots: [],
      nextImportantHeavenlyUpgrade: null
    };
  }

  function captureAchievementMilkState(Game) {
    const achievements = safeArray(Game.AchievementsById).map((achievement) => ({
      id: safeNumber(achievement && achievement.id, null),
      name: safeString(achievement && achievement.name, ""),
      won: safeBoolean((achievement && achievement.won === 1) || (achievement && achievement.won === true), false),
      hide: safeNumber(achievement && achievement.hide, null)
    }));
    const achievementCount = achievements.filter((achievement) => achievement.won === true).length;
    const shadowAchievementCount = achievements.filter((achievement) => achievement.won === true && achievement.hide === 3).length;

    return {
      achievements,
      achievementCount,
      normalAchievementCount: achievementCount - shadowAchievementCount,
      shadowAchievementCount,
      milk: (achievementCount - shadowAchievementCount) * 0.04,
      milkProgress: safeNumber(Game.milkProgress, null),
      kittenMultiplier: null,
      ownedKittenUpgrades: safeArray(Game.UpgradesById)
        .filter((upgrade) => upgrade && upgrade.bought === 1 && /kitten/i.test(upgrade.name || ""))
        .map((upgrade) => safeString(upgrade.name, "")),
      availableKittenUpgrades: safeArray(Game.UpgradesInStore)
        .filter((upgrade) => upgrade && /kitten/i.test(upgrade.name || ""))
        .map((upgrade) => safeString(upgrade.name, "")),
      nextAchievementTargets: []
    };
  }

  function captureBuffState(Game) {
    const activeBuffs = Object.values(safeObject(Game.buffs));
    const buffs = activeBuffs.map((buff) => {
      const name = safeString(buff && buff.name, "");
      const affects = inferBuffAffects(buff, name);
      const type = inferBuffType(buff, name, affects);
      const multiplier = safeNumber(buff && buff.multCpS, safeNumber(buff && buff.multClick, safeNumber(buff && buff.power, 1)));
      const remainingTime = normalizeRemainingFrames(buff && buff.time);
      const isNegative = /clot|rusted|debuff/i.test(name) || multiplier < 1;

      return {
        name,
        type,
        multiplier,
        startTime: null,
        duration: normalizeRemainingFrames(buff && buff.maxTime),
        remainingTime,
        affects,
        source: "Game.buffs",
        isPositive: !isNegative && multiplier >= 1,
        isNegative
      };
    });
    const cpsBuffs = buffs.filter((buff) => buff.affects.includes("cps"));
    const clickBuffs = buffs.filter((buff) => buff.affects.includes("click"));
    const negativeBuffs = buffs.filter((buff) => buff.isNegative === true);
    const buffRemainingTimes = {};
    const activeComponents = buffs.map((buff) => buff.name).filter(Boolean);
    const positiveRemainingTimes = buffs
      .filter((buff) => buff.isPositive && buff.remainingTime > 0)
      .map((buff) => buff.remainingTime);
    let cpsMultiplier = 1;
    let clickMultiplier = 1;
    let hasCpsMultiplier = false;
    let hasClickMultiplier = false;

    activeBuffs.forEach((buff) => {
      const cpsValue = Number(buff && buff.multCpS);
      const clickValue = Number(buff && buff.multClick);
      if (Number.isFinite(cpsValue) && cpsValue > 0) {
        cpsMultiplier *= cpsValue;
        hasCpsMultiplier = true;
      }
      if (Number.isFinite(clickValue) && clickValue > 0) {
        clickMultiplier *= clickValue;
        hasClickMultiplier = true;
      }
    });
    buffs.forEach((buff) => {
      buffRemainingTimes[buff.name] = buff.remainingTime;
    });

    const isComboActive = activeComponents.length >= 2;
    return {
      buffs,
      cpsBuffs,
      clickBuffs,
      negativeBuffs,
      buffMultipliers: {
        cpsMultiplier: hasCpsMultiplier ? cpsMultiplier : 1,
        clickMultiplier: hasClickMultiplier ? clickMultiplier : 1,
        buildingMultiplier: 1,
        priceMultiplier: 1
      },
      buffRemainingTimes,
      comboState: {
        isComboActive,
        comboType: isComboActive ? "active_combo" : null,
        activeComponents,
        estimatedValue: 0,
        remainingWindow: positiveRemainingTimes.length ? Math.min(...positiveRemainingTimes) : 0,
        recommendedAction: isComboActive ? "prefer_combo_candidates_and_protect_bank" : "normal_planning"
      }
    };
  }

  function captureShimmerState(Game) {
    const shimmersOnScreen = safeArray(Game.shimmers).map((shimmer, index) => {
      const type = mapShimmerType(shimmer && shimmer.type);
      return {
        id: String(index),
        type,
        spawnSource: "Game.shimmers",
        spawnTime: null,
        duration: normalizeRemainingFrames(shimmer && shimmer.dur),
        remainingTime: normalizeRemainingFrames(shimmer && shimmer.life),
        position: {
          x: safeNumber(shimmer && shimmer.x, null),
          y: safeNumber(shimmer && shimmer.y, null)
        },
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
      goldenCookieSystem: createGoldenCookieSystemState(Game),
      wrathCookieSystem: {},
      reindeerSystem: {}
    };
  }

  function createGoldenCookieSystemState(Game) {
    return {
      clickedCount: safeNumber(Game && Game.goldenClicks, null),
      missedCount: safeNumber(Game && Game.missedGoldenClicks, null),
      lastSpawnTime: null,
      lastClickTime: null,
      lastOutcome: null,
      previousOutcome: null,
      nextSpawnMin: null,
      nextSpawnMax: null,
      onScreenDuration: null,
      effectDurationMultiplier: null,
      frequencyMultiplier: null
    };
  }

  function captureGrandmapocalypseState(Game) {
    const wrinklers = safeArray(Game.wrinklers).map((wrinkler, index) => {
      const suckedCookies = safeNumber(wrinkler && wrinkler.sucked, 0);
      const phase = suckedCookies > 0
        ? "sucking"
        : safeNumber(wrinkler && wrinkler.phase, 0) > 0 ? "spawning" : "absent";
      return {
        id: index,
        phase,
        hp: safeNumber(wrinkler && wrinkler.hp, null),
        type: safeString(wrinkler && wrinkler.type, null),
        isShiny: Boolean(wrinkler && wrinkler.type === 1),
        suckedCookies,
        rewardIfPopped: suckedCookies * 1.1,
        isSucking: suckedCookies > 0,
        position: {
          x: safeNumber(wrinkler && wrinkler.x, null),
          y: safeNumber(wrinkler && wrinkler.y, null)
        }
      };
    });
    const totalSuckedCookies = wrinklers.reduce((total, wrinkler) => total + safeNumber(wrinkler.suckedCookies, 0), 0);

    return {
      grandmapocalypseStage: mapGrandmapocalypseStage(safeNumber(Game.elderWrath, 0)),
      researchState: null,
      pledgeState: {
        active: safeBoolean(Game.pledges > 0, false),
        remainingTime: null,
        canBuyPledge: null,
        pledgeCost: null
      },
      covenantState: {
        active: safeBoolean(callRaw(() => Game.Has && Game.Has("Elder Covenant"), false), false),
        cpsPenalty: null,
        canRevoke: null,
        revokeCost: null
      },
      wrinklers,
      wrinklerCount: wrinklers.filter((wrinkler) => wrinkler.phase !== "absent").length,
      maxWrinklers: callNumber(() => Game.getWrinklersMax && Game.getWrinklersMax(), null),
      totalSuckedCookies,
      wrathCookieRate: null
    };
  }

  function callRaw(fn, fallback) {
    try {
      return fn();
    } catch (_error) {
      return fallback;
    }
  }

  function capturePantheonState(Game) {
    const temple = Game.Objects && Game.Objects["Temple"];
    const minigame = temple && temple.minigame;
    const templeLevel = temple ? safeNumber(temple.level, null) : null;
    if (!minigame) return createLockedPantheonState(templeLevel);

    const diamond = resolvePantheonSlot(minigame, getPantheonSlotValue(minigame, "diamond", 0));
    const ruby = resolvePantheonSlot(minigame, getPantheonSlotValue(minigame, "ruby", 1));
    const jade = resolvePantheonSlot(minigame, getPantheonSlotValue(minigame, "jade", 2));
    const slots = { diamond, ruby, jade };
    const activeSpirits = [diamond, ruby, jade].filter((name) => name !== null);
    const godzamokSlot = Object.keys(slots).find((slotName) => /Godzamok/i.test(slots[slotName] || "")) || null;

    return {
      unlocked: true,
      templeLevel,
      slots,
      activeSpirits,
      swapsRemaining: safeNumber(minigame.swaps, null),
      maxSwaps: null,
      nextSwapRechargeTime: null,
      spiritEffects: createPantheonSpiritEffects(),
      godzamokState: {
        isSlotted: Boolean(godzamokSlot),
        slot: godzamokSlot,
        active: false,
        remainingTime: null,
        buildingsSoldForBuff: 0,
        currentClickMultiplier: null,
        sellableBuildings: [],
        recommendedSellPlan: []
      }
    };
  }

  function createLockedPantheonState(templeLevel) {
    return {
      unlocked: false,
      templeLevel,
      slots: { diamond: null, ruby: null, jade: null },
      activeSpirits: [],
      swapsRemaining: null,
      maxSwaps: null,
      nextSwapRechargeTime: null,
      spiritEffects: createPantheonSpiritEffects(),
      godzamokState: {
        isSlotted: false,
        slot: null,
        active: false,
        remainingTime: null,
        buildingsSoldForBuff: 0,
        currentClickMultiplier: null,
        sellableBuildings: [],
        recommendedSellPlan: []
      }
    };
  }

  function createPantheonSpiritEffects() {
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

  function getPantheonSlotValue(minigame, slotName, slotIndex) {
    const slots = minigame && minigame.slot;
    if (Array.isArray(slots)) return slots[slotIndex];
    if (slots && typeof slots === "object") return slots[slotName] !== undefined ? slots[slotName] : slots[slotIndex];
    return null;
  }

  function resolvePantheonSlot(minigame, slotValue) {
    if (slotValue === null || slotValue === undefined || slotValue === -1) return null;
    if (typeof slotValue === "string") {
      const godByKey = minigame.gods && minigame.gods[slotValue];
      return safeString(godByKey && godByKey.name, slotValue);
    }
    if (typeof slotValue === "object") return safeString(slotValue.name, null);
    if (Number.isFinite(Number(slotValue))) {
      const numericId = Number(slotValue);
      const candidates = Object.values(safeObject(minigame.gods)).concat(safeArray(minigame.godsById));
      const match = candidates.find((god) => god && Number(god.id) === numericId);
      return safeString(match && match.name, null);
    }
    return null;
  }

  function captureGrimoireState(Game) {
    const tower = Game.Objects && Game.Objects["Wizard tower"];
    const minigame = tower && tower.minigame;
    const unlocked = Boolean(minigame);
    const currentMagic = unlocked ? safeNumber(minigame.magic, 0) : 0;
    const maxMagic = unlocked ? safeNumber(minigame.magicM, 0) : 0;
    const magicRegen = unlocked ? safeNumber(minigame.magicPS, 0) : 0;
    let forceTheHandOfFateCost = null;
    if (unlocked && typeof minigame.getSpellCost === "function" && minigame.spells && minigame.spells["hand of fate"]) {
      forceTheHandOfFateCost = callNumber(() => minigame.getSpellCost(minigame.spells["hand of fate"]), null);
    }

    return createGrimoireState(
      unlocked,
      tower ? safeNumber(tower.amount, null) : null,
      tower ? safeNumber(tower.level, null) : null,
      currentMagic,
      maxMagic,
      magicRegen,
      forceTheHandOfFateCost
    );
  }

  function createGrimoireState(unlocked, wizardTowerCount, wizardTowerLevel, currentMagic, maxMagic, magicRegen, forceTheHandOfFateCost) {
    const hasForceCost = Number.isFinite(Number(forceTheHandOfFateCost));
    return {
      unlocked,
      wizardTowerCount,
      wizardTowerLevel,
      currentMagic,
      maxMagic,
      magicRegen,
      spells: [],
      spellCosts: {
        forceTheHandOfFate: hasForceCost ? forceTheHandOfFateCost : null,
        conjureBakedGoods: null,
        stretchTime: null,
        spontaneousEdifice: null,
        hagglerCharm: null,
        resurrectAbomination: null,
        diminishIneptitude: null,
        gamblerFeverDream: null
      },
      canCast: hasForceCost ? [{
        spellName: "Force the Hand of Fate",
        affordableByMagic: safeNumber(currentMagic, 0) >= forceTheHandOfFateCost,
        blockedByState: false,
        reason: "captured_magic_cost"
      }] : [],
      castHistory: {
        totalSpellsCast: null,
        lastSpell: null,
        lastOutcome: null,
        lastBackfire: null,
        spellsCastThisAscension: null
      },
      predictedSpellOutcomes: {
        nextFtHoF: null,
        nextFtHoFBackfire: null,
        secondFtHoF: null,
        confidence: "unknown"
      },
      lumpRefillState: {
        canRefill: null,
        lastRefillTime: null,
        refillCooldownRemaining: null
      }
    };
  }

  function captureGardenState(Game) {
    const farm = Game.Objects && Game.Objects["Farm"];
    const minigame = farm && farm.minigame;
    return createGardenState(
      Boolean(minigame),
      farm ? safeNumber(farm.level, null) : null,
      minigame ? safeString(minigame.soil, null) : null,
      null,
      minigame ? safeBoolean(minigame.freeze, false) : false
    );
  }

  function createGardenState(unlocked, farmLevel, soil, plotSize, isFrozen) {
    return {
      unlocked,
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

  function captureStockMarketState(Game) {
    const bank = Game.Objects && Game.Objects["Bank"];
    const minigame = bank && bank.minigame;
    return createStockMarketState(
      Boolean(minigame),
      bank ? safeNumber(bank.level, null) : null,
      minigame ? safeNumber(minigame.officeLevel, null) : null,
      minigame ? safeNumber(minigame.brokers, null) : null,
      safeNumber(Game.cookiesPs, null)
    );
  }

  function createStockMarketState(unlocked, bankLevel, officeLevel, brokers, highestUnbuffedCpsThisAscension) {
    return {
      unlocked,
      bankLevel,
      officeLevel,
      brokers,
      goods: [],
      loans: {
        activeLoans: [],
        loanBuffs: [],
        loanDebuffs: [],
        remainingTime: null,
        canTakeLoan: false
      },
      marketTick: null,
      profits: {
        currentProfit: null,
        lifetimeProfit: null,
        profitThisAscension: null
      },
      highestUnbuffedCpsThisAscension
    };
  }

  function captureDragonState(Game) {
    const primary = safeString(Game.dragonAura, null);
    const secondary = safeString(Game.dragonAura2, null);
    return {
      unlocked: Boolean(Game.dragonLevel && Game.dragonLevel > 0),
      dragonLevel: safeNumber(Game.dragonLevel, null),
      dragonAuras: {
        primary,
        secondary
      },
      auraSlots: secondary ? 2 : primary ? 1 : 0,
      canSwitchAura: false,
      switchAuraCost: null,
      dragonDrops: [],
      dragonBuffs: []
    };
  }

  function captureSugarLumpState(Game) {
    const sugarLumps = safeNumber(Game.lumps, 0);
    return {
      sugarLumps,
      totalSugarLumps: safeNumber(Game.lumpsTotal, sugarLumps),
      currentLumpType: safeString(Game.lumpCurrentType, null),
      lumpAge: safeNumber(Game.lumpT, null),
      timeToMature: null,
      timeToRipe: null,
      timeToFall: null,
      canHarvest: safeBoolean(callRaw(() => Game.canLumps && Game.canLumps(), false), false),
      harvestChance: null,
      lumpSpendingPlan: []
    };
  }

  function captureSeasonState(Game, shimmerState) {
    const reindeer = safeArray(shimmerState && shimmerState.shimmersOnScreen).find((shimmer) => shimmer.type === "reindeer") || null;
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

  function captureAscensionState(Game) {
    return {
      ascensionCount: safeNumber(Game.resets, 0),
      prestigeLevel: safeNumber(Game.prestige, 0),
      prestigeGainIfAscendNow: callNumber(() => Game.HowMuchPrestige && Game.HowMuchPrestige(safeNumber(Game.cookiesReset, 0) + safeNumber(Game.cookiesEarned, 0)) - safeNumber(Game.prestige, 0), 0),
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

  function capturePriceModifierState(_Game) {
    return {
      globalPriceMultiplier: 1,
      buildingPriceMultipliers: Array(CC2_BUILDING_SLOT_COUNT).fill(1),
      upgradePriceMultipliers: [],
      activeDiscounts: [],
      activePriceDebuffs: []
    };
  }

  function captureAutomationState() {
    return {
      mode: "active",
      clickerEnabled: false,
      clicksPerSecond: 0,
      autoGoldenCookieEnabled: false,
      autoPurchaseEnabled: false,
      autoSpellEnabled: false,
      autoWrinklerEnabled: false,
      lastDecisionTime: null,
      lastPurchase: null,
      currentTarget: null,
      decisionCooldown: CC2_RUNTIME_CONFIG.decisionIntervalMs / 1000,
      safetyRules: CC2_RUNTIME_CONFIG.safetyRules
    };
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

  function captureEnvironmentState(Game) {
    return {
      gameVersion: safeString(Game.version, null),
      platform: "web",
      modded: Array.isArray(Game.mods) && Game.mods.length > 0,
      activeMods: Object.keys(Game.mods || {}),
      saveSeed: safeString(Game.seed, null),
      currentTime: nowSeconds(),
      tickRate: safeNumber(Game.fps, null),
      debugMode: true
    };
  }

  function runMathModelOnce() {
    lastGameState = captureGameStateV2();

    if (!window.CookieClickerMathModelV2) {
      lastModelResult = null;
      lastRunError = CC2_MISSING_MATH_LAYER_ERROR;
      updateDebugPanel();
      return null;
    }

    try {
      lastModelResult = window.CookieClickerMathModelV2.buildMathModel(lastGameState, {
        currentTime: lastGameState.environmentState.currentTime,
        searchDepth: CC2_RUNTIME_CONFIG.mathOptions.searchDepth,
        beamWidth: CC2_RUNTIME_CONFIG.mathOptions.beamWidth
      });
      lastRunError = null;
      if (CC2_RUNTIME_CONFIG.dryRunOnly === false && CC2_RUNTIME_CONFIG.allowExecutor === true) {
        lastExecutionResult = executeBestCandidateIfAllowed(lastModelResult.bestCandidate, lastModelResult);
      }
      updateDebugPanel();
      return lastModelResult;
    } catch (error) {
      lastModelResult = null;
      lastRunError = error && error.message ? error.message : String(error);
      updateDebugPanel();
      return null;
    }
  }

  function getLastGameState() {
    return lastGameState;
  }

  function getLastModelResult() {
    return lastModelResult;
  }

  function setDryRunOnly(value) {
    CC2_RUNTIME_CONFIG.dryRunOnly = Boolean(value);
    updateDebugPanel();
    return CC2_RUNTIME_CONFIG.dryRunOnly;
  }

  function setExecutorEnabled(value) {
    CC2_RUNTIME_CONFIG.allowExecutor = Boolean(value);
    updateDebugPanel();
    return CC2_RUNTIME_CONFIG.allowExecutor;
  }

  function forceDebugPanelUpdate() {
    ensureDebugPanel();
    updateDebugPanel();
  }

  function executeBestCandidateIfAllowed(candidate, _modelResult) {
    if (candidate == null) return { executed: false, reason: "missing_candidate" };
    if (CC2_RUNTIME_CONFIG.dryRunOnly === true) return { executed: false, reason: "dry_run_only" };
    if (CC2_RUNTIME_CONFIG.allowExecutor !== true) return { executed: false, reason: "executor_disabled" };
    if (candidate.executable !== true) return { executed: false, reason: "candidate_not_executable" };
    if (candidate.blockedReason) return { executed: false, reason: "blocked_reason_present" };

    const blockedRiskFlags = [
      "unsafe_toggle",
      "unknown_upgrade_effect",
      "breaks_hard_reserve",
      "spell_backfire_risk",
      "godzamok_sell_risk",
      "loan_debuff_risk",
      "aura_switch_cost_risk",
      "ascension_horizon_risk",
      "wrinkler_liquidity_risk",
      "garden_timing_risk"
    ];
    if (safeArray(candidate.riskFlags).some((riskFlag) => blockedRiskFlags.includes(riskFlag))) {
      return { executed: false, reason: "risk_flags_present" };
    }

    if (candidate.action !== "buy_building" && candidate.action !== "buy_upgrade") {
      return { executed: false, reason: "unsupported_action" };
    }
    if (candidate.action === "buy_building") return executeBuyBuilding(candidate);
    return executeBuyUpgrade(candidate);
  }

  function executeBuyBuilding(candidate) {
    const Game = getGameOrNull();
    if (!Game) return { executed: false, reason: "game_not_ready" };

    const buildingId = Number(candidate && candidate.target && candidate.target.buildingId);
    const buyAmount = Number(candidate && candidate.target && candidate.target.buyAmount);
    if (!Number.isFinite(buildingId)) return { executed: false, reason: "invalid_building_id" };
    if (![1, 10, 100].includes(buyAmount)) return { executed: false, reason: "invalid_buy_amount" };

    const building = safeArray(Game.ObjectsById)[buildingId];
    if (!building) return { executed: false, reason: "building_missing" };

    const previousBuyMode = Game.buyMode;
    try {
      Game.buyMode = buyAmount;
      building.buy(1);
    } catch (error) {
      Game.buyMode = previousBuyMode;
      return { executed: false, reason: "buy_building_failed", message: error && error.message ? error.message : String(error) };
    }
    Game.buyMode = previousBuyMode;

    lastExecutionResult = { executed: true, reason: "buy_building", buildingId, buyAmount };
    return lastExecutionResult;
  }

  function executeBuyUpgrade(candidate) {
    const Game = getGameOrNull();
    if (!Game) return { executed: false, reason: "game_not_ready" };

    const upgradeId = Number(candidate && candidate.target && candidate.target.id);
    if (!Number.isFinite(upgradeId)) return { executed: false, reason: "invalid_upgrade_id" };

    const upgrade = safeArray(Game.UpgradesById)[upgradeId];
    if (!upgrade) return { executed: false, reason: "upgrade_missing" };
    if (!safeArray(Game.UpgradesInStore).includes(upgrade)) return { executed: false, reason: "upgrade_not_in_store" };
    if (typeof upgrade.canBuy === "function" && !upgrade.canBuy()) return { executed: false, reason: "upgrade_cannot_buy" };

    try {
      upgrade.buy(1);
    } catch (error) {
      return { executed: false, reason: "buy_upgrade_failed", message: error && error.message ? error.message : String(error) };
    }

    lastExecutionResult = { executed: true, reason: "buy_upgrade", upgradeId, name: upgrade.name };
    return lastExecutionResult;
  }

  function ensureDebugPanel() {
    if (!CC2_RUNTIME_CONFIG.debugPanelEnabled || !document.body) return null;
    const existing = document.getElementById(CC2_PANEL_ID);
    if (existing) return existing;

    const panel = document.createElement("div");
    panel.id = CC2_PANEL_ID;
    panel.style.position = "fixed";
    panel.style.right = "12px";
    panel.style.bottom = "12px";
    panel.style.width = "420px";
    panel.style.maxHeight = "70vh";
    panel.style.overflow = "auto";
    panel.style.zIndex = "2147483647";
    panel.style.background = "rgba(20, 20, 20, 0.92)";
    panel.style.color = "#f5f5f5";
    panel.style.fontFamily = "monospace";
    panel.style.fontSize = "12px";
    panel.style.border = "1px solid #777";
    panel.style.borderRadius = "8px";
    panel.style.padding = "10px";

    const title = document.createElement("div");
    title.textContent = "Cookie Clicker Optimizer V2";
    title.style.fontWeight = "700";
    title.style.marginBottom = "8px";
    panel.appendChild(title);

    const body = document.createElement("div");
    body.setAttribute("data-role", "cc2-body");
    panel.appendChild(body);

    [
      ["status", "Status"],
      ["dry-run", "Dry-run"],
      ["executor", "Executor"],
      ["last-error", "Last error"],
      ["bank", "Bank"],
      ["base-cps", "Base CpS"],
      ["live-cps", "Live CpS"],
      ["best-action", "Best candidate action"],
      ["best-target", "Best candidate target"],
      ["best-score", "Best candidate score"],
      ["best-reason", "Best candidate reason"],
      ["top-candidates", "Top candidates"],
      ["diagnostics-missing", "Diagnostics missing fields"],
      ["diagnostics-risks", "Diagnostics risk flags"],
      ["last-execution", "Last execution result"]
    ].forEach(([role, label]) => {
      body.appendChild(createPanelRow(role, label));
    });

    const buttons = document.createElement("div");
    buttons.style.display = "grid";
    buttons.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
    buttons.style.gap = "6px";
    buttons.style.marginTop = "8px";
    [
      ["Run once", () => runMathModelOnce()],
      ["Copy gameState", () => copyTextToClipboard(JSON.stringify(lastGameState, null, 2))],
      ["Copy modelResult", () => copyTextToClipboard(JSON.stringify(lastModelResult, null, 2))],
      ["Toggle collapse", () => {
        CC2_RUNTIME_CONFIG.debugPanelCollapsed = !CC2_RUNTIME_CONFIG.debugPanelCollapsed;
        updateDebugPanel();
      }],
      ["Dry run ON/OFF", () => setDryRunOnly(!CC2_RUNTIME_CONFIG.dryRunOnly)]
    ].forEach(([label, handler]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.style.padding = "5px 6px";
      button.style.border = "1px solid #777";
      button.style.borderRadius = "6px";
      button.style.background = "#2f3137";
      button.style.color = "#f5f5f5";
      button.style.cursor = "pointer";
      button.addEventListener("click", handler);
      buttons.appendChild(button);
    });
    panel.appendChild(buttons);

    document.body.appendChild(panel);
    return panel;
  }

  function createPanelRow(role, label) {
    const row = document.createElement("div");
    row.style.margin = "3px 0";

    const labelNode = document.createElement("span");
    labelNode.textContent = `${label}: `;
    labelNode.style.color = "#cfcfcf";
    row.appendChild(labelNode);

    const valueNode = document.createElement("span");
    valueNode.setAttribute("data-role", role);
    valueNode.textContent = "";
    row.appendChild(valueNode);
    return row;
  }

  function updateDebugPanel() {
    const panel = ensureDebugPanel();
    if (!panel) return;

    const body = panel.querySelector("[data-role='cc2-body']");
    if (body) body.style.display = CC2_RUNTIME_CONFIG.debugPanelCollapsed ? "none" : "block";

    setPanelText(panel, "status", getPanelStatusText());
    setPanelText(panel, "dry-run", CC2_RUNTIME_CONFIG.dryRunOnly ? "true" : "false");
    setPanelText(panel, "executor", CC2_RUNTIME_CONFIG.allowExecutor ? "enabled" : "disabled");
    setPanelText(panel, "last-error", lastRunError || "none");
    setPanelText(panel, "bank", formatPanelNumber(lastGameState && lastGameState.economyState && lastGameState.economyState.bank));
    setPanelText(panel, "base-cps", formatPanelNumber(lastGameState && lastGameState.economyState && lastGameState.economyState.baseCps));
    setPanelText(panel, "live-cps", formatPanelNumber(lastGameState && lastGameState.economyState && lastGameState.economyState.liveCps));

    const bestCandidate = lastModelResult && lastModelResult.bestCandidate;
    setPanelText(panel, "best-action", bestCandidate && bestCandidate.action ? bestCandidate.action : "none");
    setPanelText(panel, "best-target", bestCandidate && bestCandidate.target ? stringifyCompact(bestCandidate.target) : "none");
    setPanelText(panel, "best-score", bestCandidate ? formatPanelNumber(bestCandidate.score) : "none");
    setPanelText(panel, "best-reason", bestCandidate && bestCandidate.reason ? bestCandidate.reason : "none");
    setPanelText(panel, "top-candidates", formatTopCandidates(lastModelResult));
    setPanelText(panel, "diagnostics-missing", formatList(lastModelResult && lastModelResult.diagnostics && lastModelResult.diagnostics.missingFields));
    setPanelText(panel, "diagnostics-risks", formatList(lastModelResult && lastModelResult.diagnostics && lastModelResult.diagnostics.riskFlags));
    setPanelText(panel, "last-execution", lastExecutionResult ? stringifyCompact(lastExecutionResult) : "none");
  }

  function getPanelStatusText() {
    if (lastRunError) return "error";
    if (lastModelResult) return "model ready";
    return getGameOrNull() ? "waiting for model" : "waiting for Game.ready";
  }

  function setPanelText(panel, role, text) {
    const node = panel.querySelector(`[data-role='${role}']`);
    if (node) node.textContent = text == null ? "" : String(text);
  }

  function formatTopCandidates(modelResult) {
    const candidates = collectTopCandidates(modelResult);
    if (!candidates.length) return "none";
    return candidates
      .slice(0, CC2_RUNTIME_CONFIG.maxTopCandidatesShown)
      .map((candidate, index) => {
        const action = candidate.action || candidate.type || "candidate";
        const target = candidate.target ? stringifyCompact(candidate.target) : candidate.id || "unknown";
        const score = formatPanelNumber(candidate.score);
        return `${index + 1}. ${action} ${target} score=${score}`;
      })
      .join("\n");
  }

  function collectTopCandidates(modelResult) {
    if (!modelResult || !modelResult.candidateState) return [];
    const state = modelResult.candidateState;
    const direct = safeArray(state.allCandidates);
    if (direct.length) return direct;
    return []
      .concat(safeArray(state.purchaseCandidates))
      .concat(safeArray(state.upgradeCandidates))
      .concat(safeArray(state.buildingCandidates))
      .concat(safeArray(state.chainCandidates))
      .concat(safeArray(state.comboCandidates))
      .concat(safeArray(state.waitCandidates))
      .sort((left, right) => safeNumber(right.score, -Infinity) - safeNumber(left.score, -Infinity));
  }

  function formatList(value) {
    const list = safeArray(value);
    return list.length ? list.join(", ") : "none";
  }

  function formatPanelNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return value == null ? "none" : String(value);
    if (Math.abs(number) >= 1000000 || Math.abs(number) < 0.001 && number !== 0) return number.toExponential(3);
    return number.toLocaleString(undefined, { maximumFractionDigits: 3 });
  }

  function stringifyCompact(value) {
    try {
      const json = JSON.stringify(value);
      if (!json) return String(value);
      return json.length > 240 ? `${json.slice(0, 237)}...` : json;
    } catch (_error) {
      return String(value);
    }
  }

  function startV2Loop() {
    ensureDebugPanel();
    if (cc2IntervalId == null) {
      cc2IntervalId = window.setInterval(() => runMathModelOnce(), CC2_RUNTIME_CONFIG.decisionIntervalMs);
    }
    runMathModelOnce();
  }

  function disableLegacyCpsOptimizerActions() {
    const legacy = window.CPSOptimizer;
    if (!legacy || legacy.__v2DryRunDisabled === true) return;
    if (typeof legacy.stop === "function") {
      try {
        legacy.stop();
      } catch (_error) {
        // Ignore legacy shutdown failures.
      }
    }

    const disabled = (actionName) => ({
      ok: false,
      disabled: true,
      reason: "legacy_optimizer_disabled_by_v2_dry_run",
      action: actionName
    });
    [
      "start",
      "once",
      "startClicker",
      "toggleClicker",
      "startGoldenCookieClicker",
      "toggleGoldenCookieClicker"
    ].forEach((methodName) => {
      if (typeof legacy[methodName] === "function") {
        legacy[methodName] = () => disabled(methodName);
      }
    });
    legacy.__v2DryRunDisabled = true;
  }

  window.CookieClickerOptimizerV2 = {
    captureGameStateV2,
    runMathModelOnce,
    getLastGameState,
    getLastModelResult,
    setDryRunOnly,
    setExecutorEnabled,
    forceDebugPanelUpdate
  };

  disableLegacyCpsOptimizerActions();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startV2Loop, { once: true });
  } else {
    startV2Loop();
  }
})();
