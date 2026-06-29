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
