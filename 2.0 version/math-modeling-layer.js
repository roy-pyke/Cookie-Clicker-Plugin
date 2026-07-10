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
