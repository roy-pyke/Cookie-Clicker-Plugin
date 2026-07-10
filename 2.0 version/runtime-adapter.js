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
