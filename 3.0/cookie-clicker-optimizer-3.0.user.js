// ==UserScript==
// @name         Cookie Clicker CPS Optimizer 3.0
// @namespace    local.cps.optimizer.v3
// @version      3.1.0
// @description  Fast growth purchasing, exact FtHoF prediction, automatic buff combos and safe Godzamok recovery.
// @license      MIT
// @match        https://orteil.dashnet.org/cookieclicker/*
// @match        https://orteil.dashnet.org/experiments/cookie/*
// @grant        none
// ==/UserScript==

(function () {
  "use strict";

  if (window.CPSOptimizer3) {
    try {
      if (window.CPSOptimizer3.__runtime3 && typeof window.CPSOptimizer3.__runtime3.destroy === "function") {
        window.CPSOptimizer3.__runtime3.destroy();
      } else if (typeof window.CPSOptimizer3.stop === "function") {
        window.CPSOptimizer3.stop();
      }
    } catch (_error) {
      // Ignore errors from an older copy of the script during reload.
    }
  }

  const VERSION = "3.1.0";

  const DEFAULT_CONFIG = {
    enabledAtStartup: false,
    intervalMs: 300,
    purchaseCooldownMs: 300,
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
    showPanel: true,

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
      enabled: true,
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

  window.CPSOptimizer3 = api;

  if (state.config.enabledAtStartup) {
    startWhenPageIsReady();
  } else if (state.config.showPanel) {
    showPanelWhenPageIsReady();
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

  function showPanelWhenPageIsReady() {
    if (document.body) {
      ensurePanel();
      return;
    }

    window.setTimeout(showPanelWhenPageIsReady, 250);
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
      console.log(`Showing top ${rows.length} of ${entry.candidates.length} candidates. Use CPSOptimizer3.getLastDecision() for the full list.`);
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
    panel.id = "cps-optimizer-v3-panel";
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

/* ===== CPS Optimizer 3.0 deterministic core ===== */
/*
 * CPS Optimizer 3.0 - deterministic, side-effect-free decision core.
 *
 * The Force the Hand of Fate implementation mirrors Cookie Clicker v2.058:
 *   https://orteil.dashnet.org/cookieclicker/main.js
 *   https://orteil.dashnet.org/cookieclicker/minigameGrimoire.js
 *
 * No function in this module reads or writes the live Game object.  In
 * particular, the private ARC4 generator never replaces Math.random.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CPSOptimizer3Core = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis :
  (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var CORE_VERSION = '3.1.0';
  var COOKIE_CLICKER_VERSION = '2.058';
  var OWN = Object.prototype.hasOwnProperty;

  var FTHOF_EFFECTS = {
    'frenzy': {
      key: 'frenzy', name: 'Frenzy', buffType: 'frenzy',
      category: 'cps', positive: true, comboEligible: true
    },
    'multiply cookies': {
      key: 'lucky', name: 'Lucky', buffType: null,
      category: 'instant', positive: true, comboEligible: false
    },
    'click frenzy': {
      key: 'click-frenzy', name: 'Click Frenzy', buffType: 'click frenzy',
      category: 'click', positive: true, comboEligible: true
    },
    'cookie storm': {
      key: 'cookie-storm', name: 'Cookie Storm', buffType: 'cookie storm',
      category: 'shimmer', positive: true, comboEligible: false
    },
    'blab': {
      key: 'blab', name: 'Blab', buffType: null,
      category: 'neutral', positive: false, comboEligible: false
    },
    'building special': {
      key: 'building-special', name: 'Building Special', buffType: 'building buff',
      category: 'cps', positive: true, comboEligible: true
    },
    'cookie storm drop': {
      key: 'cookie-storm-drop', name: 'Cookie Storm Drop', buffType: null,
      category: 'instant', positive: true, comboEligible: false
    },
    'free sugar lump': {
      key: 'free-sugar-lump', name: 'Free Sugar Lump', buffType: null,
      category: 'instant', positive: true, comboEligible: false
    },
    'clot': {
      key: 'clot', name: 'Clot', buffType: 'clot',
      category: 'negative-cps', positive: false, comboEligible: false
    },
    'ruin cookies': {
      key: 'ruin', name: 'Ruin', buffType: null,
      category: 'instant-negative', positive: false, comboEligible: false
    },
    'cursed finger': {
      key: 'cursed-finger', name: 'Cursed Finger', buffType: 'cursed finger',
      category: 'special', positive: false, comboEligible: false
    },
    'blood frenzy': {
      key: 'elder-frenzy', name: 'Elder Frenzy', buffType: 'blood frenzy',
      category: 'cps', positive: true, comboEligible: true
    }
  };

  function has(object, key) {
    return object !== null && typeof object === 'object' && OWN.call(object, key);
  }

  function firstDefined() {
    for (var i = 0; i < arguments.length; i++) {
      if (typeof arguments[i] !== 'undefined' && arguments[i] !== null) {
        return arguments[i];
      }
    }
    return undefined;
  }

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function nonNegative(value, fallback) {
    var number = finiteNumber(value, fallback);
    return number < 0 ? 0 : number;
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function normalizeName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function slugName(value) {
    return normalizeName(value).replace(/ /g, '');
  }

  function copyObject(source) {
    var target = {};
    if (!source || typeof source !== 'object') return target;
    Object.keys(source).forEach(function (key) { target[key] = source[key]; });
    return target;
  }

  /*
   * Cookie Clicker's private string-seeded RNG.
   *
   * This is the official embedded seedrandom ARC4/RC4-drop[256] algorithm,
   * specialized to the string seeds used by the Grimoire.  Object flattening,
   * entropy collection and the shared entropy pool are deliberately omitted:
   * none participates in Math.seedrandom(Game.seed+'/'+spellsCastTotal).
   */
  function makeCookieClickerRng(seed) {
    var WIDTH = 256;
    var CHUNKS = 6;
    var DIGITS = 52;
    var START_DENOM = Math.pow(WIDTH, CHUNKS);
    var SIGNIFICANCE = Math.pow(2, DIGITS);
    var OVERFLOW = SIGNIFICANCE * 2;
    var MASK = WIDTH - 1;

    function mixkey(string, key) {
      var smear = 0;
      var index = 0;
      string = String(string);
      for (; index < string.length; index++) {
        var at = index & MASK;
        smear ^= 19 * (key[at] || 0);
        key[at] = MASK & (smear + string.charCodeAt(index));
      }
    }

    function ARC4(key) {
      var temporary;
      var keyLength = key.length;
      var i = 0;
      var j = 0;
      var state = [];
      if (!keyLength) key = [keyLength++];
      for (; i < WIDTH; i++) state[i] = i;
      for (i = 0; i < WIDTH; i++) {
        temporary = state[i];
        j = MASK & (j + key[i % keyLength] + temporary);
        state[i] = state[j];
        state[j] = temporary;
      }
      this.i = 0;
      this.j = 0;
      this.S = state;
      this.g = function (count) {
        var result = 0;
        var localI = this.i;
        var localJ = this.j;
        var localState = this.S;
        var swap;
        while (count--) {
          swap = localState[localI = MASK & (localI + 1)];
          localState[localI] = localState[localJ = MASK & (localJ + swap)];
          localState[localJ] = swap;
          result = result * WIDTH + localState[MASK & (localState[localI] + localState[localJ])];
        }
        this.i = localI;
        this.j = localJ;
        return result;
      };
      this.g(WIDTH);
    }

    var key = [];
    mixkey(seed, key);
    var arc4 = new ARC4(key);
    return function random() {
      var numerator = arc4.g(CHUNKS);
      var denominator = START_DENOM;
      var extra = 0;
      while (numerator < SIGNIFICANCE) {
        numerator = (numerator + extra) * WIDTH;
        denominator *= WIDTH;
        extra = arc4.g(1);
      }
      while (numerator >= OVERFLOW) {
        numerator /= 2;
        denominator /= 2;
        extra >>>= 1;
      }
      return (numerator + extra) / denominator;
    };
  }

  function buffCollection(input) {
    var game = input && input.Game;
    return firstDefined(input && input.activeBuffs, input && input.buffs,
      game && game.buffs, null);
  }

  function buffTypeName(buff, fallbackKey) {
    if (!buff) return normalizeName(fallbackKey);
    if (buff.type && typeof buff.type === 'object' && buff.type.name) {
      return normalizeName(buff.type.name);
    }
    if (typeof buff.type === 'string') return normalizeName(buff.type);
    if (buff.buffType) return normalizeName(buff.buffType);
    return normalizeName(firstDefined(buff.name, fallbackKey));
  }

  function hasNamedBuff(collection, wantedName) {
    if (!collection) return false;
    var wanted = normalizeName(wantedName);
    if (Array.isArray(collection)) {
      return collection.some(function (buff) {
        return buffTypeName(buff) === wanted || normalizeName(buff && buff.name) === wanted;
      });
    }
    return Object.keys(collection).some(function (key) {
      if (key === 'fps' || key === 'buffs') return false;
      var buff = collection[key];
      return normalizeName(key) === wanted || buffTypeName(buff, key) === wanted ||
        normalizeName(buff && buff.name) === wanted;
    });
  }

  function sumBuildings(buildings) {
    if (!Array.isArray(buildings)) return undefined;
    return buildings.reduce(function (sum, building) {
      return sum + Math.max(0, Math.floor(finiteNumber(building && building.amount, 0)));
    }, 0);
  }

  function normalizeBounds(input, game) {
    var bounds = firstDefined(input.bounds, game && game.bounds);
    if (!bounds) return null;
    var left = finiteNumber(bounds.left, NaN);
    var right = finiteNumber(bounds.right, NaN);
    var top = finiteNumber(bounds.top, NaN);
    var bottom = finiteNumber(bounds.bottom, NaN);
    if (![left, right, top, bottom].every(Number.isFinite)) return null;
    return { left: left, right: right, top: top, bottom: bottom };
  }

  function normalizeFtHoFInput(input) {
    input = input || {};
    var game = input.Game || input.game || null;
    var grimoire = firstDefined(input.grimoire, input.minigame,
      input.M, game && game.Objects && game.Objects['Wizard tower'] &&
      game.Objects['Wizard tower'].minigame, null);
    var seed = firstDefined(input.seed, input.gameSeed, game && game.seed);
    var total = firstDefined(input.spellsCastTotal, input.total,
      grimoire && grimoire.spellsCastTotal);
    if (typeof seed === 'undefined' || seed === null || String(seed) === '') {
      throw new TypeError('predictFtHoF requires a non-empty seed');
    }
    total = finiteNumber(total, NaN);
    if (!Number.isFinite(total) || total < 0) {
      throw new TypeError('predictFtHoF requires a non-negative spellsCastTotal');
    }

    var buffs = buffCollection(input);
    var buildingsOwned = firstDefined(input.buildingsOwned, input.BuildingsOwned,
      game && game.BuildingsOwned, sumBuildings(input.buildings));
    var season = normalizeName(firstDefined(input.season, game && game.season, ''));
    if (season === 'business day' || season === 'business') season = 'fools';
    if (season === 'valentine' || season === 'valentines day') season = 'valentines';

    var dragonflight = firstDefined(input.dragonflightActive, input.dragonflight,
      input.hasDragonflight);
    if (typeof dragonflight === 'undefined') dragonflight = hasNamedBuff(buffs, 'dragonflight');
    var magicAdept = firstDefined(input.magicAdept, input.magicAdeptActive);
    if (typeof magicAdept === 'undefined') magicAdept = hasNamedBuff(buffs, 'magic adept');
    var magicInept = firstDefined(input.magicInept, input.magicIneptActive);
    if (typeof magicInept === 'undefined') magicInept = hasNamedBuff(buffs, 'magic inept');

    var auraMult = firstDefined(input.supremeIntellectAuraMult,
      input.supremeIntellect, input.auraMultSupremeIntellect);
    if (typeof auraMult === 'undefined' && input.auraMult &&
      typeof input.auraMult === 'object') {
      auraMult = firstDefined(input.auraMult['Supreme Intellect'],
        input.auraMult['supreme intellect']);
    }

    var goldenCookies = firstDefined(input.goldenCookies, input.goldenCookieCount,
      input.goldenShimmers, input.shimmerCount,
      game && game.shimmerTypes && game.shimmerTypes.golden && game.shimmerTypes.golden.n);

    return {
      seed: String(seed),
      spellsCastTotal: Math.floor(total),
      season: season,
      buildingsOwned: Math.max(0, Math.floor(finiteNumber(buildingsOwned, 0))),
      dragonflightActive: Boolean(dragonflight),
      magicAdept: Boolean(magicAdept),
      magicInept: Boolean(magicInept),
      supremeIntellectAuraMult: nonNegative(auraMult, 0),
      goldenCookies: Math.max(0, Math.floor(finiteNumber(goldenCookies, 0))),
      bounds: normalizeBounds(input, game),
      version: String(firstDefined(input.version, input.gameVersion,
        game && game.version, COOKIE_CLICKER_VERSION)),
      failChanceSet: input.failChanceSet,
      failChanceAdd: input.failChanceAdd,
      failChanceMult: input.failChanceMult,
      failChanceMax: input.failChanceMax
    };
  }

  function computeFailChance(state) {
    var chance = 0.15;
    if (state.magicAdept) chance *= 0.1;
    if (state.magicInept) chance *= 5;
    chance *= 1 + 0.1 * state.supremeIntellectAuraMult;
    chance += 0.15 * state.goldenCookies;
    if (typeof state.failChanceSet !== 'undefined') {
      chance = finiteNumber(state.failChanceSet, chance);
    }
    if (typeof state.failChanceAdd !== 'undefined') {
      chance += finiteNumber(state.failChanceAdd, 0);
    }
    if (typeof state.failChanceMult !== 'undefined') {
      chance *= finiteNumber(state.failChanceMult, 1);
    }
    if (typeof state.failChanceMax !== 'undefined') {
      chance = Math.max(chance, finiteNumber(state.failChanceMax, chance));
    }
    return chance;
  }

  function specialSeasonFrames(season) {
    if (season === 'valentines') return 8;
    if (season === 'fools' || season === 'easter' || season === 'halloween') return 4;
    return 0;
  }

  function stableCacheKey(state, castTotal) {
    var bounds = state.bounds;
    return JSON.stringify([
      'fthof-v2.058', state.version, state.seed, castTotal, state.season,
      state.buildingsOwned >= 10, state.dragonflightActive,
      state.magicAdept, state.magicInept, state.supremeIntellectAuraMult,
      state.goldenCookies,
      bounds ? [bounds.left, bounds.right, bounds.top, bounds.bottom] : null,
      firstDefined(state.failChanceSet, null), firstDefined(state.failChanceAdd, null),
      firstDefined(state.failChanceMult, null), firstDefined(state.failChanceMax, null)
    ]);
  }

  function mapEffect(effect) {
    var known = FTHOF_EFFECTS[effect];
    if (known) return copyObject(known);
    return {
      key: normalizeName(effect).replace(/ /g, '-'),
      name: String(effect), buffType: null, category: 'unknown',
      positive: false, comboEligible: false
    };
  }

  function predictFtHoF(input, offset) {
    var state = normalizeFtHoFInput(input);
    offset = Math.floor(finiteNumber(offset, 0));
    var castTotal = state.spellsCastTotal + offset;
    if (castTotal < 0) throw new RangeError('predictFtHoF offset precedes cast total 0');
    var seedKey = state.seed + '/' + castTotal;
    var random = makeCookieClickerRng(seedKey);
    var randomTrace = [];
    var branchTrace = [];

    function nextRandom(purpose) {
      var value = random();
      randomTrace.push({ index: randomTrace.length, purpose: purpose, value: value });
      return value;
    }

    function branch(name, taken, details) {
      var entry = { branch: name, taken: Boolean(taken) };
      if (details && typeof details === 'object') {
        Object.keys(details).forEach(function (key) { entry[key] = details[key]; });
      }
      branchTrace.push(entry);
    }

    var failChance = computeFailChance(state);
    var failRoll = nextRandom('fail-roll');
    var success = failRoll < (1 - failChance);
    branch('success', success, { failChance: failChance, threshold: 1 - failChance });

    /* new Game.shimmer('golden', ...) calls initFunc before spell pool logic. */
    var frames = specialSeasonFrames(state.season);
    var sprite = null;
    if (frames) {
      var spriteRoll = nextRandom('season-sprite');
      sprite = { frames: frames, roll: spriteRoll, index: Math.floor(spriteRoll * frames) };
      branch('season-sprite', true, { season: state.season, frames: frames, index: sprite.index });
    } else {
      branch('season-sprite', false, { season: state.season || 'none' });
    }

    var xRoll = nextRandom('shimmer-x');
    var yRoll = nextRandom('shimmer-y');
    var x = null;
    var y = null;
    if (state.bounds) {
      var horizontalRange = Math.max(0,
        (state.bounds.right - 300) - state.bounds.left - 128);
      var verticalRange = Math.max(0,
        state.bounds.bottom - state.bounds.top - 128);
      x = Math.floor(xRoll * horizontalRange + state.bounds.left + 64) - 64;
      y = Math.floor(yRoll * verticalRange + state.bounds.top + 64) - 64;
    }

    var choices;
    var effect;
    var stormDropSize = null;
    if (success) {
      choices = ['frenzy', 'multiply cookies'];
      if (!state.dragonflightActive) choices.push('click frenzy');
      branch('click-frenzy-in-pool', !state.dragonflightActive,
        { dragonflightActive: state.dragonflightActive });

      var extrasRoll = nextRandom('success-cookie-storm-pool');
      if (extrasRoll < 0.1) choices.push('cookie storm', 'cookie storm', 'blab');
      branch('cookie-storm-pool', extrasRoll < 0.1, { roll: extrasRoll, threshold: 0.1 });

      if (state.buildingsOwned >= 10) {
        var buildingRoll = nextRandom('success-building-special');
        if (buildingRoll < 0.25) choices.push('building special');
        branch('building-special-pool', buildingRoll < 0.25,
          { evaluated: true, roll: buildingRoll, threshold: 0.25 });
      } else {
        branch('building-special-pool', false,
          { evaluated: false, buildingsOwned: state.buildingsOwned, thresholdOwned: 10 });
      }

      var stormDropRoll = nextRandom('success-cookie-storm-drop');
      if (stormDropRoll < 0.15) choices = ['cookie storm drop'];
      branch('cookie-storm-drop-override', stormDropRoll < 0.15,
        { roll: stormDropRoll, threshold: 0.15 });

      var lumpRoll = nextRandom('success-free-sugar-lump');
      if (lumpRoll < 0.0001) choices.push('free sugar lump');
      branch('free-sugar-lump-pool', lumpRoll < 0.0001,
        { roll: lumpRoll, threshold: 0.0001 });

      var choiceRoll = nextRandom('success-choice');
      effect = choices[Math.floor(choiceRoll * choices.length)];
      branch('choose', true,
        { roll: choiceRoll, pool: choices.slice(), selected: effect });
      if (effect === 'cookie storm drop') {
        var sizeRoll = nextRandom('cookie-storm-drop-size');
        stormDropSize = sizeRoll * 0.75 + 0.25;
      }
    } else {
      choices = ['clot', 'ruin cookies'];
      var badBuffRoll = nextRandom('backfire-cursed-or-blood-pool');
      if (badBuffRoll < 0.1) choices.push('cursed finger', 'blood frenzy');
      branch('backfire-extra-buffs', badBuffRoll < 0.1,
        { roll: badBuffRoll, threshold: 0.1 });

      var backfireLumpRoll = nextRandom('backfire-free-sugar-lump');
      if (backfireLumpRoll < 0.003) choices.push('free sugar lump');
      branch('backfire-free-sugar-lump-pool', backfireLumpRoll < 0.003,
        { roll: backfireLumpRoll, threshold: 0.003 });

      var blabRoll = nextRandom('backfire-blab');
      if (blabRoll < 0.1) choices = ['blab'];
      branch('backfire-blab-override', blabRoll < 0.1,
        { roll: blabRoll, threshold: 0.1 });

      var backfireChoiceRoll = nextRandom('backfire-choice');
      effect = choices[Math.floor(backfireChoiceRoll * choices.length)];
      branch('choose', true,
        { roll: backfireChoiceRoll, pool: choices.slice(), selected: effect });
    }

    var mapped = mapEffect(effect);
    var versionMatches = state.version === COOKIE_CLICKER_VERSION;
    return {
      offset: offset,
      spellsCastTotal: castTotal,
      seedKey: seedKey,
      success: success,
      backfire: !success,
      failChance: failChance,
      failRoll: failRoll,
      effect: effect,
      effectKey: mapped.key,
      name: mapped.name,
      label: mapped.name,
      type: mapped.buffType,
      buffType: mapped.buffType,
      category: mapped.category,
      positive: mapped.positive,
      comboEligible: mapped.comboEligible,
      pool: choices.slice(),
      season: state.season,
      sprite: sprite,
      position: {
        x: x, y: y, randomX: xRoll, randomY: yRoll,
        bounds: state.bounds ? copyObject(state.bounds) : null,
        exactPixels: Boolean(state.bounds)
      },
      stormDropSize: stormDropSize,
      randomTrace: randomTrace,
      branchTrace: branchTrace,
      confidence: versionMatches ? 'exact' : 'conditional',
      confidenceDetails: {
        algorithmVersion: COOKIE_CLICKER_VERSION,
        requestedVersion: state.version,
        effectExactForVersion: versionMatches,
        pixelPositionExact: Boolean(state.bounds)
      },
      cacheKey: stableCacheKey(state, castTotal)
    };
  }

  function predictFtHoFQueue(input, count, startOffset) {
    if (count && typeof count === 'object') {
      startOffset = firstDefined(count.startOffset, count.offset, 0);
      count = firstDefined(count.count, count.length, 10);
    }
    count = Math.max(0, Math.floor(finiteNumber(count, 10)));
    startOffset = Math.floor(finiteNumber(startOffset, 0));
    var queue = [];
    for (var i = 0; i < count; i++) {
      queue.push(predictFtHoF(input, startOffset + i));
    }
    return queue;
  }

  /* Keep queue discoverable both as an export and on the predictor itself. */
  predictFtHoF.queue = predictFtHoFQueue;

  function computeWizardTowerMaxMagic(input) {
    input = input || {};
    var towers = Math.max(1, Math.floor(nonNegative(firstDefined(
      input.wizardTowerCount, input.towers, input.amount), 1)));
    var level = Math.max(1, Math.floor(nonNegative(firstDefined(
      input.wizardTowerLevel, input.level), 1)));
    return Math.floor(4 + Math.pow(towers, 0.6) +
      Math.log((towers + (level - 1) * 10) / 15 + 1) * 15);
  }

  function computeFtHoFCost(input) {
    input = input || {};
    var maxMagic = nonNegative(firstDefined(input.maxMagic, input.magicM), NaN);
    if (!Number.isFinite(maxMagic)) return Infinity;
    var auraMult = nonNegative(firstDefined(input.supremeIntellectAuraMult,
      input.auraMult), 0);
    return Math.floor((10 + maxMagic * 0.6) * (1 - 0.1 * auraMult));
  }

  /*
   * Find the smallest Wizard tower sale that makes a second FtHoF affordable.
   * The planner models Cookie Clicker's post-sale magic clamp; selling below
   * the current magic amount never creates magic and may destroy some of it.
   */
  function planWizardTowerDualCast(input, options) {
    input = input || {};
    options = options || {};
    var currentTowers = Math.max(0, Math.floor(nonNegative(firstDefined(
      input.wizardTowerCount, input.towers), 0)));
    var level = Math.max(1, Math.floor(nonNegative(firstDefined(
      input.wizardTowerLevel, input.level), 1)));
    var currentMagic = nonNegative(firstDefined(input.currentMagic, input.magic), 0);
    var firstCastCost = nonNegative(firstDefined(input.firstCastCost,
      input.initialSpellCost), 0);
    var explicitAvailable = firstDefined(input.magicAvailableForSecond,
      input.magicAfterFirstCast);
    var available = typeof explicitAvailable === 'undefined'
      ? Math.max(0, currentMagic - firstCastCost)
      : nonNegative(explicitAvailable, 0);
    var auraMult = nonNegative(firstDefined(input.supremeIntellectAuraMult,
      input.auraMult), 0);
    var minKeep = Math.max(1, Math.floor(nonNegative(firstDefined(
      options.minKeep, input.minKeep), 1)));
    var maxSell = Math.max(0, Math.floor(nonNegative(firstDefined(
      options.maxSellQuantity, options.maxSell, input.maxSellQuantity,
      input.maxSell), currentTowers)));
    var maximumSell = Math.min(maxSell, Math.max(0, currentTowers - minKeep));
    var beforeMaxMagic = computeWizardTowerMaxMagic({
      wizardTowerCount: Math.max(currentTowers, 1), wizardTowerLevel: level
    });
    var beforeCost = computeFtHoFCost({
      maxMagic: beforeMaxMagic, supremeIntellectAuraMult: auraMult
    });
    var base = {
      possible: false,
      reason: currentTowers <= minKeep ? 'wizard-tower-min-keep' :
        'no-target-count-allows-second-cast',
      currentWizardTowers: currentTowers,
      wizardTowerLevel: level,
      currentMagic: currentMagic,
      firstCastCost: firstCastCost,
      magicAvailableForSecond: available,
      maxMagicBefore: beforeMaxMagic,
      spellCostBefore: beforeCost,
      targetWizardTowersAfterSell: null,
      wizardTowersToSell: 0,
      maxMagicAfter: null,
      secondCastCostAfterSell: null,
      magicAfterClamp: null
    };

    if (available >= beforeCost) {
      base.possible = true;
      base.reason = 'second-cast-already-affordable';
      base.targetWizardTowersAfterSell = currentTowers;
      base.maxMagicAfter = beforeMaxMagic;
      base.secondCastCostAfterSell = beforeCost;
      base.magicAfterClamp = Math.min(available, beforeMaxMagic);
      return base;
    }

    for (var sell = 1; sell <= maximumSell; sell++) {
      var target = currentTowers - sell;
      var maxMagicAfter = computeWizardTowerMaxMagic({
        wizardTowerCount: target, wizardTowerLevel: level
      });
      var secondCost = computeFtHoFCost({
        maxMagic: maxMagicAfter, supremeIntellectAuraMult: auraMult
      });
      var afterClamp = Math.min(available, maxMagicAfter);
      if (secondCost <= afterClamp) {
        base.possible = true;
        base.reason = 'lower-max-magic-for-second-fthof';
        base.targetWizardTowersAfterSell = target;
        base.wizardTowersToSell = sell;
        base.maxMagicAfter = maxMagicAfter;
        base.secondCastCostAfterSell = secondCost;
        base.magicAfterClamp = afterClamp;
        return base;
      }
    }
    return base;
  }

  function normalizedPredictionEffect(prediction) {
    return normalizeName(firstDefined(prediction && prediction.effect,
      prediction && prediction.name, prediction && prediction.effectKey));
  }

  function grandComboPairScore(first, second) {
    var a = normalizedPredictionEffect(first);
    var b = normalizedPredictionEffect(second);
    var longA = a === 'frenzy' || a === 'building special' || a === 'blood frenzy' ||
      a === 'elder frenzy';
    var longB = b === 'frenzy' || b === 'building special' || b === 'blood frenzy' ||
      b === 'elder frenzy';
    var clickA = a === 'click frenzy';
    var clickB = b === 'click frenzy';
    if (longA && clickB) return 1000;
    if (clickA && longB) return 925;
    if (a === 'building special' && b === 'frenzy') return 760;
    if (a === 'frenzy' && b === 'building special') return 750;
    return 0;
  }

  /* Choose an adjacent two-cast target and report how many cheap casts burn to it. */
  function planFtHoFGrandComboQueue(queue, options) {
    queue = Array.isArray(queue) ? queue : [];
    options = options || {};
    var maxStartOffset = Math.max(0, Math.floor(nonNegative(firstDefined(
      options.maxStartOffset, options.maxBurns), Math.max(0, queue.length - 2))));
    var best = null;
    for (var i = 0; i + 1 < queue.length && i <= maxStartOffset; i++) {
      var score = grandComboPairScore(queue[i], queue[i + 1]);
      if (!(score > 0)) continue;
      var adjusted = score - i * nonNegative(options.burnPenalty, 8);
      if (!best || adjusted > best.adjustedScore ||
        (adjusted === best.adjustedScore && i < best.targetOffset)) {
        best = {
          action: i > 0 ? 'advance' : 'hold',
          reason: 'adjacent-grand-combo-pair',
          targetOffset: i,
          burnCount: i,
          score: score,
          adjustedScore: adjusted,
          first: queue[i],
          second: queue[i + 1]
        };
      }
    }
    if (best) return best;
    return {
      action: 'wait',
      reason: queue.length < 2 ? 'prediction-queue-too-short' : 'no-grand-combo-pair',
      targetOffset: null,
      burnCount: 0,
      score: 0,
      adjustedScore: 0,
      first: null,
      second: null
    };
  }

  function predictionBuffType(prediction) {
    if (!prediction) return '';
    var direct = firstDefined(prediction.buffType, prediction.type);
    if (direct) return normalizeName(typeof direct === 'object' ? direct.name : direct);
    var effect = normalizeName(firstDefined(prediction.effect, prediction.effectKey,
      prediction.name, prediction.label));
    if (effect === 'building special' || effect === 'building-special') return 'building buff';
    if (effect === 'elder frenzy' || effect === 'elder-frenzy') return 'blood frenzy';
    if (effect === 'click-frenzy') return 'click frenzy';
    if (FTHOF_EFFECTS[effect]) return normalizeName(FTHOF_EFFECTS[effect].buffType);
    return effect;
  }

  function unpackBuffs(activeBuffs) {
    var wrapper = activeBuffs || {};
    var collection = wrapper.buffs && !Array.isArray(wrapper) ? wrapper.buffs : wrapper;
    var fps = nonNegative(wrapper.fps, 30) || 30;
    var items = [];
    if (Array.isArray(collection)) {
      collection.forEach(function (buff, index) {
        if (buff) items.push({ key: String(index), buff: buff });
      });
    } else if (collection && typeof collection === 'object') {
      Object.keys(collection).forEach(function (key) {
        if (key === 'fps' || key === 'buffs') return;
        var buff = collection[key];
        if (buff && typeof buff === 'object') items.push({ key: key, buff: buff });
      });
    }
    return { items: items, fps: fps };
  }

  function buffRemainingSeconds(buff, fps) {
    var explicit = firstDefined(buff.remainingSeconds, buff.timeSeconds, buff.seconds);
    if (typeof explicit !== 'undefined') return nonNegative(explicit, 0);
    if (typeof buff.time !== 'undefined') {
      return nonNegative(buff.time, 0) / (nonNegative(buff.fps, fps) || fps || 30);
    }
    return Infinity;
  }

  function knownPositiveBuffType(typeName) {
    return typeName === 'frenzy' || typeName === 'blood frenzy' ||
      typeName === 'building buff' || typeName === 'click frenzy' ||
      typeName === 'dragonflight' || typeName === 'dragon harvest' ||
      typeName === 'devastation' || typeName === 'sugar frenzy' ||
      typeName === 'loan 1' || typeName === 'loan 2' || typeName === 'loan 3';
  }

  function findComplementaryBuff(activeBuffs, prediction, minSeconds) {
    var predictedType = predictionBuffType(prediction);
    if (!predictedType) return null;
    var predictionEffect = normalizeName(firstDefined(prediction && prediction.effect,
      prediction && prediction.name, ''));
    var predictedMap = FTHOF_EFFECTS[predictionEffect];
    if (predictedMap && !predictedMap.comboEligible) return null;

    minSeconds = nonNegative(minSeconds, 0);
    var unpacked = unpackBuffs(activeBuffs);
    var matches = [];
    unpacked.items.forEach(function (item) {
      var buff = item.buff;
      var typeName = buffTypeName(buff, item.key);
      var multCpS = finiteNumber(buff.multCpS, 1);
      var multClick = finiteNumber(buff.multClick, 1);
      var positive = multCpS > 1 || multClick > 1 || knownPositiveBuffType(typeName);
      if (!positive || typeName === predictedType) return;
      var remaining = buffRemainingSeconds(buff, unpacked.fps);
      if (remaining < minSeconds) return;
      var multiplierScore = Math.max(1, multCpS) * Math.max(1, multClick);
      matches.push({
        buff: buff,
        key: item.key,
        name: firstDefined(buff.name, item.key),
        typeName: typeName,
        predictedType: predictedType,
        multCpS: multCpS,
        multClick: multClick,
        remainingSeconds: remaining,
        score: multiplierScore * (1 + Math.min(remaining, 600) / 600)
      });
    });
    matches.sort(function (a, b) {
      return b.score - a.score || b.remainingSeconds - a.remainingSeconds ||
        String(a.key).localeCompare(String(b.key));
    });
    return matches.length ? matches[0] : null;
  }

  function valueForBulkMap(candidate, names, quantity) {
    for (var i = 0; i < names.length; i++) {
      var map = candidate[names[i]];
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        if (has(map, quantity)) return finiteNumber(map[quantity], NaN);
        if (has(map, String(quantity))) return finiteNumber(map[String(quantity)], NaN);
      }
    }
    return NaN;
  }

  function geometricPrice(firstPrice, growth, quantity) {
    if (quantity <= 0) return 0;
    if (growth === 1) return firstPrice * quantity;
    return firstPrice * (Math.pow(growth, quantity) - 1) / (growth - 1);
  }

  function bulkQuantities(candidate, options) {
    var requested = firstDefined(options.bulkQuantities, options.bulk, candidate.bulkQuantities);
    if (requested === true) requested = [1, 10, 100];
    if (typeof requested === 'number') requested = [requested];
    if (!Array.isArray(requested) || !requested.length) {
      requested = [Math.max(1, Math.floor(finiteNumber(candidate.quantity, 1)))];
    }
    var seen = {};
    return requested.map(function (quantity) {
      return Math.max(1, Math.floor(finiteNumber(quantity, 1)));
    }).filter(function (quantity) {
      if (seen[quantity]) return false;
      seen[quantity] = true;
      return true;
    });
  }

  function deriveBulkVariant(candidate, quantity) {
    var baseQuantity = Math.max(1, Math.floor(finiteNumber(candidate.quantity, 1)));
    var price = valueForBulkMap(candidate,
      ['pricesByBulk', 'priceByBulk', 'bulkPrices'], quantity);
    if (!Number.isFinite(price)) {
      if (quantity === baseQuantity && Number.isFinite(Number(candidate.price))) {
        price = Number(candidate.price);
      } else {
        var unitPrice = firstDefined(candidate.nextUnitPrice, candidate.unitPrice,
          candidate.priceIsUnit ? candidate.price : undefined);
        unitPrice = finiteNumber(unitPrice, NaN);
        if (Number.isFinite(unitPrice)) {
          var growth = finiteNumber(firstDefined(candidate.priceGrowth,
            candidate.growthRate, 1), 1);
          price = geometricPrice(unitPrice, Math.max(0, growth), quantity);
        }
      }
    }

    var cpsGain = valueForBulkMap(candidate,
      ['cpsGainsByBulk', 'cpsGainByBulk', 'bulkCpsGains'], quantity);
    if (!Number.isFinite(cpsGain)) {
      var perUnitGain = firstDefined(candidate.cpsGainPerUnit, candidate.gainPerUnit,
        candidate.gainIsUnit ? candidate.cpsGain : undefined);
      perUnitGain = finiteNumber(perUnitGain, NaN);
      if (Number.isFinite(perUnitGain)) cpsGain = perUnitGain * quantity;
      else if (quantity === baseQuantity) cpsGain = finiteNumber(candidate.cpsGain, 0);
      else if (Number.isFinite(Number(candidate.cpsGain)) && Number.isFinite(price)) {
        cpsGain = Number(candidate.cpsGain) * quantity / baseQuantity;
      }
    }

    if (!Number.isFinite(price) || price < 0) return null;
    var variant = copyObject(candidate);
    variant.quantity = quantity;
    variant.price = price;
    variant.cpsGain = Math.max(0, finiteNumber(cpsGain, 0));
    variant.utilityScore = finiteNumber(firstDefined(candidate.utilityScore,
      candidate.utility, candidate.valueScore), 0);
    variant.priority = Math.max(0, finiteNumber(candidate.priority, 1));
    variant.source = candidate;
    return variant;
  }

  function expandPurchaseCandidates(candidates, options) {
    var expanded = [];
    (Array.isArray(candidates) ? candidates : []).forEach(function (candidate) {
      if (!candidate || candidate.disabled || candidate.locked || candidate.available === false) return;
      var explicit = firstDefined(candidate.bulkOptions, candidate.bulks);
      if (Array.isArray(explicit) && explicit.length) {
        explicit.forEach(function (bulk) {
          var merged = copyObject(candidate);
          if (bulk && typeof bulk === 'object') {
            Object.keys(bulk).forEach(function (key) { merged[key] = bulk[key]; });
          } else {
            merged.quantity = bulk;
          }
          var explicitVariant = deriveBulkVariant(merged,
            Math.max(1, Math.floor(finiteNumber(merged.quantity, 1))));
          if (explicitVariant) expanded.push(explicitVariant);
        });
      } else {
        bulkQuantities(candidate, options).forEach(function (quantity) {
          var variant = deriveBulkVariant(candidate, quantity);
          if (variant) expanded.push(variant);
        });
      }
    });
    return expanded;
  }

  function scorePurchase(candidate, currentCps, options) {
    var gain = candidate.cpsGain;
    var price = candidate.price;
    var payback = gain > 0 ? price / gain : Infinity;
    var efficiency = price > 0 ? gain / price : (gain > 0 ? Infinity : 0);
    var reference = Math.max(1, finiteNumber(options.softPaybackSeconds, 3600));
    var softPenalty = Number.isFinite(payback) ?
      1 / (1 + 0.2 * Math.log1p(payback / reference)) : 0.05;
    var growth = gain / Math.max(currentCps, 1e-300);
    var growthBoost = 1 + Math.min(5, Math.max(0, growth));
    var bulkBoost = 1 + 0.08 * (Math.log(Math.max(1, candidate.quantity)) / Math.log(2));
    var score = efficiency * softPenalty * growthBoost * bulkBoost * candidate.priority;
    if (candidate.utilityScore) score += candidate.utilityScore * candidate.priority;
    if (candidate.force || candidate.essential) score += Number.MAX_VALUE / 4;
    return {
      score: score,
      paybackSeconds: payback,
      efficiency: efficiency,
      softPaybackFactor: softPenalty,
      growthFraction: growth
    };
  }

  function planPurchaseCandidates(input, candidatesOrOptions, maybeOptions) {
    input = input || {};
    var candidates;
    var options;
    if (Array.isArray(candidatesOrOptions)) {
      candidates = candidatesOrOptions;
      options = maybeOptions || {};
    } else {
      candidates = firstDefined(input.candidates, input.items, []);
      options = candidatesOrOptions || input.options || {};
    }
    var bank = nonNegative(firstDefined(input.bank, input.cookies, input.cookiesOwned), 0);
    var currentCps = nonNegative(firstDefined(input.currentCps, input.cps, input.cookiesPs), 0);
    var fixedReserve = nonNegative(firstDefined(options.reserve, options.minimumReserve,
      input.reserve, input.minimumReserve), 0);
    var idleBank = nonNegative(firstDefined(options.idleBank, input.idleBank), 0);
    var idleBankSeconds = nonNegative(firstDefined(options.idleBankSeconds,
      input.idleBankSeconds), 0);
    var reserve = Math.max(fixedReserve, idleBank, currentCps * idleBankSeconds);
    var spendable = Math.max(0, bank - reserve);
    var stallSeconds = nonNegative(firstDefined(input.stallSeconds,
      input.secondsSincePurchase, options.stallSeconds), 0);
    var stallFallbackSeconds = nonNegative(firstDefined(options.stallFallbackSeconds,
      input.stallFallbackSeconds), 180);
    var stalled = input.stalled === true || stallSeconds >= stallFallbackSeconds;

    var ranked = expandPurchaseCandidates(candidates, options).map(function (candidate) {
      var metrics = scorePurchase(candidate, currentCps, options);
      var result = copyObject(candidate);
      result.score = metrics.score;
      result.paybackSeconds = metrics.paybackSeconds;
      result.efficiency = metrics.efficiency;
      result.softPaybackFactor = metrics.softPaybackFactor;
      result.growthFraction = metrics.growthFraction;
      result.affordable = result.price <= bank;
      result.affordableAfterReserve = result.price <= spendable;
      result.secondsToAfford = result.price <= spendable ? 0 :
        (currentCps > 0 ? Math.max(0, result.price + reserve - bank) / currentCps : Infinity);
      return result;
    }).filter(function (candidate) {
      return candidate.cpsGain > 0 || candidate.utilityScore > 0 ||
        candidate.force || candidate.essential;
    });
    ranked.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.price !== b.price) return a.price - b.price;
      return String(firstDefined(a.name, a.id, '')).localeCompare(
        String(firstDefined(b.name, b.id, '')));
    });

    var safe = ranked.filter(function (candidate) { return candidate.affordableAfterReserve; });
    var raw = ranked.filter(function (candidate) { return candidate.affordable; });
    var selected = null;
    var action = 'none';
    var reason = 'no-candidates';
    if (safe.length) {
      selected = safe[0];
      action = 'buy';
      reason = 'best-affordable';
    } else if (raw.length && (stalled || options.allowReserveBreak === true || currentCps <= 0)) {
      selected = raw[0];
      action = 'buy';
      reason = 'stall-fallback';
    } else if (ranked.length && currentCps > 0) {
      selected = ranked.slice().sort(function (a, b) {
        return a.secondsToAfford - b.secondsToAfford || b.score - a.score;
      })[0];
      action = 'wait';
      reason = raw.length ? 'preserve-idle-bank' : 'waiting-for-growth';
    } else if (ranked.length) {
      selected = ranked[0];
      reason = 'zero-cps-unaffordable';
    }

    return {
      action: action,
      reason: reason,
      selected: selected,
      candidate: selected,
      candidates: ranked,
      bank: bank,
      currentCps: currentCps,
      reserve: reserve,
      spendable: spendable,
      stalled: stalled,
      stallSeconds: stallSeconds,
      hardPaybackCutoff: null,
      hardPaybackRejected: false
    };
  }

  function recoveryCostModel(building, maxQuantity) {
    var array = firstDefined(building.repurchaseCosts, building.recoveryCosts,
      building.buybackCosts);
    if (Array.isArray(array)) {
      var prefix = [0];
      for (var i = 0; i < maxQuantity; i++) {
        prefix.push(prefix[prefix.length - 1] +
          nonNegative(array[i], i ? array[i - 1] : 0));
      }
      return { known: true, cost: function (quantity) { return prefix[quantity]; } };
    }
    var costFunction = firstDefined(building.recoveryCostForQuantity,
      building.repurchaseCostForQuantity, building.buybackCostForQuantity);
    if (typeof costFunction === 'function') {
      return {
        known: true,
        cost: function (quantity) {
          return nonNegative(costFunction(quantity, building), Infinity);
        }
      };
    }
    var byQuantity = firstDefined(building.recoveryCostByQuantity,
      building.repurchaseCostByQuantity, building.buybackCostByQuantity);
    if (byQuantity && typeof byQuantity === 'object') {
      return {
        known: true,
        cost: function (quantity) {
          var exact = firstDefined(byQuantity[quantity], byQuantity[String(quantity)]);
          return nonNegative(exact, Infinity);
        }
      };
    }
    var perUnit = firstDefined(building.recoveryCostPerUnit,
      building.repurchaseCostPerUnit, building.buybackCostPerUnit,
      building.buybackUnitPrice);
    if (typeof perUnit !== 'undefined') {
      perUnit = nonNegative(perUnit, Infinity);
      return { known: true, cost: function (quantity) { return perUnit * quantity; } };
    }
    return { known: false, cost: function () { return 0; } };
  }

  function refundValueModel(building, maxQuantity) {
    var array = firstDefined(building.guaranteedRefunds, building.refunds,
      building.saleRefunds);
    if (Array.isArray(array)) {
      var prefix = [0];
      for (var i = 0; i < maxQuantity; i++) {
        prefix.push(prefix[prefix.length - 1] +
          nonNegative(array[i], i ? array[i - 1] : 0));
      }
      return { known: true, value: function (quantity) { return prefix[quantity]; } };
    }
    var valueFunction = firstDefined(building.guaranteedRefundForQuantity,
      building.refundForQuantity, building.saleRefundForQuantity);
    if (typeof valueFunction === 'function') {
      return {
        known: true,
        value: function (quantity) {
          return nonNegative(valueFunction(quantity, building), 0);
        }
      };
    }
    var byQuantity = firstDefined(building.guaranteedRefundByQuantity,
      building.refundByQuantity, building.saleRefundByQuantity);
    if (byQuantity && typeof byQuantity === 'object') {
      return {
        known: true,
        value: function (quantity) {
          var exact = firstDefined(byQuantity[quantity], byQuantity[String(quantity)]);
          return nonNegative(exact, 0);
        }
      };
    }
    var perUnit = firstDefined(building.guaranteedRefundPerUnit,
      building.refundPerUnit, building.saleRefundPerUnit);
    if (typeof perUnit !== 'undefined') {
      perUnit = nonNegative(perUnit, 0);
      return { known: true, value: function (quantity) { return perUnit * quantity; } };
    }
    /* Zero is always a safe guaranteed-refund lower bound. */
    return { known: false, value: function () { return 0; } };
  }

  function grandComboCandidateList(input) {
    var direct = firstDefined(input && input.sales, input && input.candidates,
      input && input.buildings, []);
    return Array.isArray(direct) ? direct.slice() : [];
  }

  function mergeMandatoryWizardSale(candidates, input, options) {
    var spec = firstDefined(options.mandatoryWizardSale, options.wizardTowerSale,
      input.mandatoryWizardSale, input.wizardTowerSale);
    if (typeof spec === 'undefined' || spec === null || spec === false) return candidates;
    if (typeof spec === 'number') spec = { plannedQuantity: spec };
    if (!spec || typeof spec !== 'object') return candidates;

    var wantedId = firstDefined(spec.id, spec.buildingId, 7);
    var source = candidates.filter(function (candidate) {
      return candidate && (candidate.id === wantedId ||
        normalizeName(candidate.name) === 'wizard tower');
    })[0];
    var merged = copyObject(source);
    Object.keys(spec).forEach(function (key) { merged[key] = spec[key]; });
    merged.id = firstDefined(merged.id, merged.buildingId, wantedId);
    merged.name = firstDefined(merged.name, 'Wizard tower');
    merged.mandatory = true;
    merged.plannedQuantity = firstDefined(spec.plannedQuantity, spec.quantity,
      spec.sellQuantity, spec.wizardTowersToSell, spec.amountToSell);
    if (source) merged.amount = source.amount;

    var replaced = false;
    var output = candidates.map(function (candidate) {
      if (!replaced && candidate && (candidate.id === merged.id ||
        normalizeName(candidate.name) === 'wizard tower')) {
        replaced = true;
        return merged;
      }
      return candidate;
    });
    if (!replaced) output.push(merged);
    return output;
  }

  function emptyGrandComboSalesPlan(reason, details) {
    details = details || {};
    return {
      action: 'none',
      reason: reason || 'no-combo-sales',
      sales: [],
      skipped: details.skipped || [],
      totalQuantity: 0,
      totalCpsLoss: 0,
      totalCpsShare: 0,
      gross: 0,
      refund: 0,
      netLoss: 0,
      requiredBank: nonNegative(details.emergencyReserve, 0),
      shortfall: Math.max(0, nonNegative(details.emergencyReserve, 0) -
        nonNegative(details.bank, 0)),
      grossBuyback: 0,
      guaranteedRefund: 0,
      requiredPreSaleBank: nonNegative(details.emergencyReserve, 0),
      bank: nonNegative(details.bank, 0),
      funded: false,
      targetTotalSold: details.targetTotalSold,
      targetReached: false,
      recoveryCostBuffer: details.recoveryCostBuffer,
      emergencyReserve: nonNegative(details.emergencyReserve, 0),
      confidence: 'conditional',
      limits: details.limits || {}
    };
  }

  /*
   * Plan a combined dual-cast/Godzamok sale without mutating its candidates.
   * Mandatory sales (normally Wizard towers) are placed first. Optional
   * Wizard-tower rows are always excluded so the tower sale cannot be counted
   * twice. The bank requirement deliberately applies its buffer exactly once:
   *   max(0, gross buyback * buffer - guaranteed refund) + emergency reserve.
   */
  function planGrandComboSales(input, options) {
    input = input || {};
    options = options || input.options || {};
    var candidates = mergeMandatoryWizardSale(grandComboCandidateList(input), input, options);
    var bank = nonNegative(firstDefined(options.bank, input.bank, input.cookies), 0);
    var buffer = Math.max(1, nonNegative(firstDefined(options.recoveryCostBuffer,
      options.buybackBuffer, options.buffer, input.recoveryCostBuffer,
      input.buybackBuffer), 1.05));
    var emergencyReserve = nonNegative(firstDefined(options.emergencyReserve,
      options.emergencyCookies, input.emergencyReserve, input.emergencyCookies), 0);
    var opportunitySeconds = nonNegative(firstDefined(options.cpsOpportunitySeconds,
      options.opportunitySeconds, options.saleExposureSeconds,
      input.cpsOpportunitySeconds, input.opportunitySeconds), 1);
    var inferredTotalCps = candidates.reduce(function (sum, candidate) {
      return sum + nonNegative(firstDefined(candidate && candidate.totalCps,
        candidate && candidate.cpsTotal, candidate && candidate.cps), 0);
    }, 0);
    var totalCps = nonNegative(firstDefined(options.totalCps, input.totalCps,
      input.currentCps, input.cookiesPs, inferredTotalCps), inferredTotalCps);
    var maxCpsShare = clamp(nonNegative(firstDefined(options.maxCpsShare,
      options.maxTotalCpsFraction, input.maxCpsShare), 0.05), 0, 1);
    var maxCpsLoss = totalCps * maxCpsShare;
    var defaultKeep = Math.max(0, Math.floor(nonNegative(firstDefined(
      options.minKeep, input.minKeep), 0)));
    var maxQuantityValue = firstDefined(options.maxSellQuantity, options.maxTotalSold,
      input.maxSellQuantity, input.maxTotalSold, Infinity);
    var maxQuantity = maxQuantityValue === Infinity ? Infinity :
      Math.max(0, Math.floor(finiteNumber(maxQuantityValue, 0)));
    var targetValue = firstDefined(options.targetTotalSold, options.targetSellQuantity,
      input.targetTotalSold, input.targetSellQuantity, maxQuantity);
    var targetTotalSold = targetValue === Infinity ? Infinity :
      Math.max(0, Math.floor(finiteNumber(targetValue, 0)));
    if (maxQuantity !== Infinity) targetTotalSold = Math.min(targetTotalSold, maxQuantity);
    var protectedNames = ['cursor', 'temple', 'wizard tower'];
    var extraProtected = firstDefined(options.protectedBuildings,
      input.protectedBuildings, []);
    if (!Array.isArray(extraProtected)) extraProtected = [extraProtected];
    protectedNames = protectedNames.concat(extraProtected.map(normalizeName));
    var protectedSet = {};
    protectedNames.forEach(function (name) { protectedSet[slugName(name)] = true; });
    var protectedIds = { 0: true, 6: true, 7: true };
    var extraIds = firstDefined(options.protectedIds, input.protectedIds, []);
    if (!Array.isArray(extraIds)) extraIds = [extraIds];
    extraIds.forEach(function (id) { protectedIds[id] = true; });

    var skipped = [];
    var mandatory = [];
    var optional = [];
    var mandatoryFailure = null;
    var seen = {};
    candidates.forEach(function (candidate, index) {
      if (!candidate) return;
      var id = firstDefined(candidate.id, candidate.buildingId, index);
      var name = String(firstDefined(candidate.name, id, 'building-' + index));
      var identity = String(id) + '|' + slugName(name);
      if (seen[identity]) {
        skipped.push({ id: id, name: name, reason: 'duplicate-candidate' });
        return;
      }
      seen[identity] = true;
      var isMandatory = candidate.mandatory === true;
      var isWizard = id === 7 || normalizeName(name) === 'wizard tower';
      if (isWizard && !isMandatory) {
        skipped.push({ id: id, name: name, reason: 'optional-wizard-tower-excluded' });
        return;
      }
      var amount = Math.max(0, Math.floor(nonNegative(candidate.amount, 0)));
      var keep = isMandatory
        ? Math.max(0, Math.floor(nonNegative(firstDefined(candidate.minKeep,
          options.mandatoryMinKeep, input.mandatoryMinKeep, 1), 1)))
        : Math.max(defaultKeep, Math.floor(nonNegative(firstDefined(
          candidate.minKeep, defaultKeep), defaultKeep)));
      var sellable = Math.max(0, amount - keep);
      var plannedValue = firstDefined(candidate.plannedQuantity,
        candidate.quantity, candidate.maxSellQuantity);
      var plannedQuantity = typeof plannedValue === 'undefined' ? sellable :
        Math.max(0, Math.floor(nonNegative(plannedValue, 0)));
      if (isMandatory && plannedQuantity > sellable) {
        mandatoryFailure = {
          id: id,
          name: name,
          reason: 'mandatory-sale-not-fully-sellable',
          requestedQuantity: plannedQuantity,
          sellableQuantity: sellable
        };
        skipped.push(mandatoryFailure);
        return;
      }
      var quantityLimit = Math.min(sellable, plannedQuantity);
      if (!(quantityLimit > 0)) {
        skipped.push({ id: id, name: name, reason: isMandatory ?
          'mandatory-sale-not-sellable' : 'nothing-sellable' });
        return;
      }
      if (!isMandatory && (candidate.protected === true ||
        protectedSet[slugName(name)] || protectedIds[id] === true)) {
        skipped.push({ id: id, name: name, reason: 'protected' });
        return;
      }
      var totalBuildingCps = nonNegative(firstDefined(candidate.totalCps,
        candidate.cpsTotal, candidate.cps), 0);
      var cpsPerUnit = nonNegative(firstDefined(candidate.cpsPerUnit,
        candidate.unitCps, amount > 0 ? totalBuildingCps / amount : 0), 0);
      var grossModel = recoveryCostModel(candidate, quantityLimit);
      if (!grossModel.known) {
        var unknownCost = { id: id, name: name, reason: 'unknown-buyback-cost' };
        skipped.push(unknownCost);
        if (isMandatory) mandatoryFailure = unknownCost;
        return;
      }
      var refundModel = refundValueModel(candidate, quantityLimit);
      var grossOne = grossModel.cost(1);
      var grossAtLimit = grossModel.cost(quantityLimit);
      var refundAtLimit = refundModel.value(quantityLimit);
      if (!Number.isFinite(grossOne) || !Number.isFinite(grossAtLimit)) {
        var invalidCost = { id: id, name: name, reason: 'invalid-buyback-cost' };
        skipped.push(invalidCost);
        if (isMandatory) mandatoryFailure = invalidCost;
        return;
      }
      var row = {
        candidate: candidate,
        id: id,
        name: name,
        amount: amount,
        keep: keep,
        quantityLimit: quantityLimit,
        mandatory: isMandatory,
        cpsPerUnit: cpsPerUnit,
        grossModel: grossModel,
        refundModel: refundModel,
        economicCostPerUnit: (Math.max(0, grossAtLimit - refundAtLimit) +
          cpsPerUnit * opportunitySeconds * quantityLimit) / quantityLimit
      };
      if (isMandatory) mandatory.push(row); else optional.push(row);
    });

    if (mandatoryFailure) {
      return emptyGrandComboSalesPlan(mandatoryFailure.reason, {
        skipped: skipped,
        bank: bank,
        emergencyReserve: emergencyReserve,
        recoveryCostBuffer: buffer,
        targetTotalSold: targetTotalSold,
        limits: { maxSellQuantity: maxQuantity, maxCpsShare: maxCpsShare,
          maxCpsLoss: maxCpsLoss }
      });
    }

    mandatory.sort(function (a, b) {
      var aWizard = a.id === 7 || normalizeName(a.name) === 'wizard tower';
      var bWizard = b.id === 7 || normalizeName(b.name) === 'wizard tower';
      return (bWizard ? 1 : 0) - (aWizard ? 1 : 0) ||
        String(a.id).localeCompare(String(b.id));
    });
    optional.sort(function (a, b) {
      return a.economicCostPerUnit - b.economicCostPerUnit ||
        a.cpsPerUnit - b.cpsPerUnit || String(a.id).localeCompare(String(b.id));
    });

    var sales = [];
    var totalQuantity = 0;
    var totalCpsLoss = 0;
    var gross = 0;
    var refund = 0;
    var allRefundsKnown = true;

    function appendSale(row, quantity) {
      quantity = Math.max(0, Math.floor(quantity));
      if (!(quantity > 0)) return;
      var saleGross = nonNegative(row.grossModel.cost(quantity), Infinity);
      var saleRefund = nonNegative(row.refundModel.value(quantity), 0);
      var saleNetLoss = Math.max(0, saleGross - saleRefund);
      var cpsLoss = row.cpsPerUnit * quantity;
      sales.push({
        id: row.id,
        name: row.name,
        quantity: quantity,
        amountBefore: row.amount,
        amountAfter: row.amount - quantity,
        cpsPerUnit: row.cpsPerUnit,
        cpsLoss: cpsLoss,
        cpsShare: totalCps > 0 ? cpsLoss / totalCps : 0,
        grossBuyback: saleGross,
        guaranteedRefund: saleRefund,
        netLoss: saleNetLoss,
        cpsOpportunityCost: cpsLoss * opportunitySeconds,
        economicCost: saleNetLoss + cpsLoss * opportunitySeconds,
        mandatory: row.mandatory,
        refundKnown: row.refundModel.known
      });
      totalQuantity += quantity;
      totalCpsLoss += cpsLoss;
      gross += saleGross;
      refund += saleRefund;
      if (!row.refundModel.known) allRefundsKnown = false;
    }

    for (var mandatoryIndex = 0; mandatoryIndex < mandatory.length; mandatoryIndex++) {
      var mandatoryRow = mandatory[mandatoryIndex];
      if (maxQuantity !== Infinity && totalQuantity + mandatoryRow.quantityLimit > maxQuantity) {
        return emptyGrandComboSalesPlan('mandatory-sales-exceed-cap', {
          skipped: skipped,
          bank: bank,
          emergencyReserve: emergencyReserve,
          recoveryCostBuffer: buffer,
          targetTotalSold: targetTotalSold,
          limits: { maxSellQuantity: maxQuantity, maxCpsShare: maxCpsShare,
            maxCpsLoss: maxCpsLoss }
        });
      }
      appendSale(mandatoryRow, mandatoryRow.quantityLimit);
    }

    optional.forEach(function (row) {
      if (maxQuantity !== Infinity && totalQuantity >= maxQuantity) return;
      if (targetTotalSold !== Infinity && totalQuantity >= targetTotalSold) return;
      var quantity = row.quantityLimit;
      if (maxQuantity !== Infinity) quantity = Math.min(quantity, maxQuantity - totalQuantity);
      if (targetTotalSold !== Infinity) quantity = Math.min(quantity, targetTotalSold - totalQuantity);
      if (row.cpsPerUnit > 0) {
        quantity = Math.min(quantity, Math.floor(
          Math.max(0, maxCpsLoss - totalCpsLoss) / row.cpsPerUnit + 1e-12));
      }
      if (quantity > 0) appendSale(row, quantity);
    });

    var netLoss = Math.max(0, gross - refund);
    var requiredBank = Math.max(0, gross * buffer - refund) + emergencyReserve;
    var shortfall = Math.max(0, requiredBank - bank);
    var targetReached = targetTotalSold === Infinity ? true : totalQuantity >= targetTotalSold;
    var action = !sales.length ? 'none' : (shortfall > 0 ? 'reserve' : 'sell');
    var reason = !sales.length ? 'no-combo-sales' :
      (shortfall > 0 ? 'combo-recovery-bank-shortfall' :
        (targetReached ? 'target-total-sold-reached' : 'partial-safe-sales'));
    return {
      action: action,
      reason: reason,
      sales: sales,
      skipped: skipped,
      totalQuantity: totalQuantity,
      totalCpsLoss: totalCpsLoss,
      totalCpsShare: totalCps > 0 ? totalCpsLoss / totalCps : 0,
      gross: gross,
      refund: refund,
      netLoss: netLoss,
      requiredBank: requiredBank,
      shortfall: shortfall,
      grossBuyback: gross,
      guaranteedRefund: refund,
      requiredPreSaleBank: requiredBank,
      bank: bank,
      funded: shortfall <= 0,
      targetTotalSold: targetTotalSold,
      targetReached: targetReached,
      recoveryCostBuffer: buffer,
      emergencyReserve: emergencyReserve,
      cpsOpportunitySeconds: opportunitySeconds,
      estimatedClickMultiplier: 1 + totalQuantity * nonNegative(firstDefined(
        options.godzamokRate, input.godzamokRate), 0.01),
      confidence: allRefundsKnown ? 'exact' : 'conservative',
      limits: {
        maxSellQuantity: maxQuantity,
        maxCpsShare: maxCpsShare,
        maxCpsLoss: maxCpsLoss,
        minKeep: defaultKeep
      }
    };
  }

  function planGodzamokSale(input, options) {
    input = input || {};
    options = options || input.options || {};
    var buildings = Array.isArray(input.buildings) ? input.buildings : [];
    var protectedNames = ['cursor', 'temple', 'wizard tower'];
    var extraProtected = firstDefined(options.protectedBuildings,
      input.protectedBuildings, []);
    if (!Array.isArray(extraProtected)) extraProtected = [extraProtected];
    protectedNames = protectedNames.concat(extraProtected.map(normalizeName));
    var protectedSet = {};
    protectedNames.forEach(function (name) { protectedSet[slugName(name)] = true; });
    var protectedIds = { 0: true, 6: true, 7: true };
    var extraIds = firstDefined(options.protectedIds, input.protectedIds, []);
    if (!Array.isArray(extraIds)) extraIds = [extraIds];
    extraIds.forEach(function (id) { protectedIds[id] = true; });

    var inferredTotalCps = buildings.reduce(function (sum, building) {
      return sum + nonNegative(firstDefined(building && building.totalCps,
        building && building.cpsTotal, building && building.cps), 0);
    }, 0);
    var totalCps = nonNegative(firstDefined(input.totalCps, input.currentCps,
      input.cookiesPs, inferredTotalCps), inferredTotalCps);
    var maxQuantity = firstDefined(options.maxSellQuantity, options.maxBuildings,
      input.maxSellQuantity, input.maxBuildings, Infinity);
    maxQuantity = maxQuantity === Infinity ? Infinity :
      Math.max(0, Math.floor(finiteNumber(maxQuantity, 0)));
    var maxCpsShare = clamp(nonNegative(firstDefined(options.maxCpsShare,
      options.maxTotalCpsFraction, options.maxCpsLossFraction,
      input.maxCpsShare, 0.05), 0.05), 0, 1);
    var maxCpsLoss = totalCps * maxCpsShare;
    var recoveryBudgetValue = firstDefined(options.recoveryBudget,
      options.maxRecoveryCost, input.recoveryBudget, input.maxRecoveryCost, Infinity);
    var recoveryBudget = recoveryBudgetValue === Infinity ? Infinity :
      nonNegative(recoveryBudgetValue, 0);
    var defaultKeep = Math.max(0, Math.floor(nonNegative(firstDefined(options.minKeep,
      input.minKeep), 0)));
    var skipped = [];
    var eligible = [];

    buildings.forEach(function (building, index) {
      if (!building) return;
      var name = String(firstDefined(building.name, building.id, 'building-' + index));
      var id = firstDefined(building.id, index);
      var amount = Math.max(0, Math.floor(finiteNumber(building.amount, 0)));
      var isProtected = building.protected === true || protectedSet[slugName(name)] ||
        protectedIds[id] === true;
      if (isProtected) {
        skipped.push({ id: id, name: name, reason: 'protected' });
        return;
      }
      var keep = Math.max(defaultKeep,
        Math.floor(nonNegative(firstDefined(building.minKeep, defaultKeep), defaultKeep)));
      var sellable = Math.max(0, amount - keep);
      if (!sellable) {
        skipped.push({ id: id, name: name, reason: 'nothing-sellable' });
        return;
      }
      var totalBuildingCps = nonNegative(firstDefined(building.totalCps,
        building.cpsTotal, building.cps), 0);
      var cpsPerUnit = nonNegative(firstDefined(building.cpsPerUnit,
        building.unitCps, amount > 0 ? totalBuildingCps / amount : 0), 0);
      var recovery = recoveryCostModel(building, sellable);
      if (recoveryBudget !== Infinity && !recovery.known) {
        skipped.push({ id: id, name: name, reason: 'unknown-recovery-cost' });
        return;
      }
      eligible.push({
        building: building,
        id: id,
        name: name,
        amount: amount,
        sellable: sellable,
        cpsPerUnit: cpsPerUnit,
        totalBuildingCps: totalBuildingCps,
        buildingCpsShare: totalCps > 0 ? totalBuildingCps / totalCps : 0,
        recovery: recovery
      });
    });

    eligible.sort(function (a, b) {
      return a.cpsPerUnit - b.cpsPerUnit ||
        a.buildingCpsShare - b.buildingCpsShare ||
        String(a.id).localeCompare(String(b.id));
    });

    var sales = [];
    var totalQuantity = 0;
    var totalCpsLoss = 0;
    var totalRecoveryCost = 0;
    eligible.forEach(function (entry) {
      if (totalQuantity >= maxQuantity) return;
      var quantityLimit = entry.sellable;
      if (maxQuantity !== Infinity) quantityLimit = Math.min(quantityLimit,
        maxQuantity - totalQuantity);
      if (entry.cpsPerUnit > 0) {
        quantityLimit = Math.min(quantityLimit, Math.floor(
          Math.max(0, maxCpsLoss - totalCpsLoss) / entry.cpsPerUnit + 1e-12));
      }
      if (quantityLimit <= 0) return;

      if (recoveryBudget !== Infinity) {
        var low = 0;
        var high = quantityLimit;
        while (low < high) {
          var middle = Math.ceil((low + high) / 2);
          var costAtMiddle = entry.recovery.cost(middle);
          if (totalRecoveryCost + costAtMiddle <= recoveryBudget) low = middle;
          else high = middle - 1;
        }
        quantityLimit = low;
      }
      if (quantityLimit <= 0) return;

      var cpsLoss = entry.cpsPerUnit * quantityLimit;
      var recoveryCost = entry.recovery.cost(quantityLimit);
      sales.push({
        id: entry.id,
        name: entry.name,
        quantity: quantityLimit,
        amountBefore: entry.amount,
        amountAfter: entry.amount - quantityLimit,
        cpsPerUnit: entry.cpsPerUnit,
        cpsLoss: cpsLoss,
        cpsShare: totalCps > 0 ? cpsLoss / totalCps : 0,
        recoveryCost: recoveryCost,
        recoveryCostKnown: entry.recovery.known
      });
      totalQuantity += quantityLimit;
      totalCpsLoss += cpsLoss;
      totalRecoveryCost += recoveryCost;
    });

    var godzamokRate = nonNegative(firstDefined(options.godzamokRate,
      input.godzamokRate), 0.01);
    var allRecoveryKnown = sales.every(function (sale) { return sale.recoveryCostKnown; });
    return {
      action: totalQuantity > 0 ? 'sell' : 'none',
      reason: totalQuantity > 0 ? 'low-cps-first' : 'no-safe-sales',
      sales: sales,
      totalQuantity: totalQuantity,
      totalCpsLoss: totalCpsLoss,
      totalCpsShare: totalCps > 0 ? totalCpsLoss / totalCps : 0,
      totalRecoveryCost: totalRecoveryCost,
      estimatedClickMultiplier: 1 + totalQuantity * godzamokRate,
      limits: {
        maxSellQuantity: maxQuantity,
        maxCpsShare: maxCpsShare,
        maxCpsLoss: maxCpsLoss,
        recoveryBudget: recoveryBudget
      },
      protectedBuildings: skipped.filter(function (entry) {
        return entry.reason === 'protected';
      }),
      skipped: skipped,
      confidence: allRecoveryKnown ? 'exact' : 'conditional'
    };
  }

  /* Runtime-facing signature: planGodzamokSales(buildings, config). */
  function planGodzamokSales(buildings, config) {
    if (Array.isArray(buildings)) {
      var input = copyObject(config || {});
      input.buildings = buildings;
      return planGodzamokSale(input, config || {});
    }
    return planGodzamokSale(buildings, config);
  }

  return {
    version: CORE_VERSION,
    cookieClickerVersion: COOKIE_CLICKER_VERSION,
    effects: FTHOF_EFFECTS,
    predictFtHoF: predictFtHoF,
    predictFtHoFQueue: predictFtHoFQueue,
    predictFtHoFSequence: predictFtHoFQueue,
    computeWizardTowerMaxMagic: computeWizardTowerMaxMagic,
    computeFtHoFCost: computeFtHoFCost,
    planWizardTowerDualCast: planWizardTowerDualCast,
    planFtHoFGrandComboQueue: planFtHoFGrandComboQueue,
    planGrandComboSales: planGrandComboSales,
    planComboSales: planGrandComboSales,
    findComplementaryBuff: findComplementaryBuff,
    planGrowthPurchase: planPurchaseCandidates,
    planPurchaseCandidates: planPurchaseCandidates,
    planPurchases: planPurchaseCandidates,
    planGodzamokSale: planGodzamokSale,
    planGodzamokSales: planGodzamokSales
  };
}));

/* ===== CPS Optimizer 3.0 live runtime ===== */
/*
 * CPS Optimizer 3.0 - live Cookie Clicker integration.
 *
 * This file is appended after the untouched 1.6.1 optimizer and core.js by
 * build-userscript.js.  The legacy optimizer keeps doing its full modelling;
 * this layer adds a deterministic FtHoF predictor, a transaction-safe combo
 * state machine, an idle-bank watchdog, bootstrap bulk buying, truthful click
 * accounting and Godzamok recovery.
 */
(function (root) {
  'use strict';

  var Core = root.CPSOptimizer3Core;
  var Base = root.CPSOptimizer3;
  if (!Core || !Base) {
    console.error('[CPS Optimizer 3.0] core or 1.6.1 compatibility layer is missing.');
    return;
  }

  if (Base.__runtime3 && typeof Base.__runtime3.destroy === 'function') {
    try { Base.__runtime3.destroy(); } catch (_error) {}
  }

  var DEFAULT_CONFIG = {
    enabledAtStartup: true,
    controlIntervalMs: 50,
    panelIntervalMs: 250,
    predictionIntervalMs: 200,
    sourceVersion: '2.058',

    clicker: {
      enabled: true,
      targetClicksPerSecond: 100,
      acceptedCallCap: 50,
      schedulerSafetyMs: 21,
      mode: 'official', // official or weighted-equivalent
      metricWindowMs: 5000,
      targetSelector: '#bigCookie'
    },

    goldenCookieClicker: {
      enabled: true,
      intervalMs: 25,
      includeWrathCookies: false
    },

    purchase: {
      enabled: true,
      fallbackAfterMs: 750,
      stallFallbackSeconds: 10,
      timeBudgetMs: 5,
      maxActionsPerTick: 6,
      normalMaxSpendRatio: 0.30,
      bootstrapMaxSpendRatio: 0.85,
      reserveBankRatio: 0.05,
      luckyReserveSeconds: 6000,
      bootstrapUntilBuildings: 300,
      bulkQuantities: [100, 10, 1],
      safeUpgradeBankRatio: 0.10,
      comboReserve: {
        enabled: true,
        emergencyCpsSeconds: 600,
        holdWhenQueueArmed: true
      }
    },

    fthof: {
      enabled: true,
      autoCast: true,
      autoAdvance: true,
      openGrimoire: true,
      clickSpawnedShimmer: true,
      requireNoShimmersBeforeCast: true,
      minimumBuffSeconds: 3,
      predictionDepth: 16,
      advanceCooldownMs: 1000,
      advanceSpellKeys: ["haggler's charm"],
      advanceMinMagicRatio: 0.90,
      advancePostCastMagicRatio: 0.80,
      positiveEffects: ['click frenzy', 'building special', 'blood frenzy'],
      dualCast: {
        enabled: true,
        maxAdvanceSkips: 16,
        bridgeEffects: ['frenzy', 'building special'],
        finisherEffects: ['click frenzy'],
        tailLeadSeconds: 11.5,
        minimumOverlapSeconds: 4,
        minWizardTowers: 1,
        maxWizardTowersSold: 1000,
        holdSecondShimmerUntilRecovery: true
      }
    },

    godzamok: {
      enabled: true,
      requireDiamondForMegaCombo: true,
      autoSlotTemporarily: false,
      targetSlot: 0,
      minimumSwapsForTemporarySlot: 2,
      minimumClickBuffSeconds: 4,
      maxSellQuantity: 600,
      maxCombinedSellQuantity: 1000,
      targetCombinedSellQuantity: 600,
      requireCombinedTarget: false,
      minKeep: 50,
      maxCpsShare: 0.05,
      recoveryCostBuffer: 1.05,
      recoveryCoverageRatio: 1,
      optionalCombinedSales: true,
      combineWizardTowerSale: true,
      recoverBeforeSecondShimmerPop: true,
      allowProjectedComboIncomeForRecovery: false,
      minimumPostSaleClickGainRatio: 1.25,
      clickTailSafetySeconds: 0.65,
      protectNames: ['Cursor', 'Grandma', 'Temple', 'Wizard tower', 'You'],
      protectTopCpsBuildings: 3
    },

    logging: {
      enabled: true,
      maxEntries: 160
    }
  };

  var RECOVERY_STORAGE_PREFIX = 'cps-optimizer-3.recovery.v1.';
  var SAFE_FTHOF_ADVANCE_SPELLS = {
    'haggler s charm': true
  };
  var originalMethods = {
    start: Base.start,
    stop: Base.stop,
    once: Base.once,
    configure: Base.configure,
    getConfig: Base.getConfig,
    startClicker: Base.startClicker,
    stopClicker: Base.stopClicker,
    toggleClicker: Base.toggleClicker,
    getClickerStatus: Base.getClickerStatus,
    startGoldenCookieClicker: Base.startGoldenCookieClicker,
    stopGoldenCookieClicker: Base.stopGoldenCookieClicker,
    toggleGoldenCookieClicker: Base.toggleGoldenCookieClicker,
    getGoldenCookieClickerStatus: Base.getGoldenCookieClickerStatus
  };
  var originalVersion = Base.version;
  var original = {
    start: Base.start.bind(Base),
    stop: Base.stop.bind(Base),
    once: Base.once.bind(Base),
    configure: Base.configure.bind(Base),
    getConfig: Base.getConfig.bind(Base),
    startClicker: Base.startClicker.bind(Base),
    stopClicker: Base.stopClicker.bind(Base),
    getClickerStatus: Base.getClickerStatus.bind(Base),
    startGoldenCookieClicker: Base.startGoldenCookieClicker.bind(Base),
    stopGoldenCookieClicker: Base.stopGoldenCookieClicker.bind(Base),
    getGoldenCookieClickerStatus: Base.getGoldenCookieClickerStatus.bind(Base)
  };

  var state = {
    config: deepMerge({}, DEFAULT_CONFIG),
    running: false,
    destroyed: false,
    controlTimer: null,
    clickTimer: null,
    goldenTimer: null,
    panelTimer: null,
    readyTimer: null,
    criticalLock: false,
    lockReason: '',
    suppressSubsystemStop: false,
    basePausedForTransaction: false,
    lastPredictionAt: 0,
    prediction: null,
    predictionQueue: [],
    predictionInput: null,
    runtimeAlgorithmCheck: null,
    queuePlan: null,
    megaComboPlan: null,
    comboReserve: null,
    heldSecondShimmer: null,
    lastMegaComboResult: null,
    goldenHoldForMegaCombo: false,
    baseReserveOverride: null,
    lastFtHoFAdvanceAt: 0,
    lastFtHoFAdvance: null,
    advanceMagicGate: null,
    lastPurchaseSeenAt: Date.now(),
    lastBuildingCount: null,
    lastUpgradeCount: null,
    fastPurchaseCount: 0,
    lastFastPurchase: null,
    clickAttemptCount: 0,
    clickAcceptedCount: 0,
    clickLogicalCount: 0,
    clickAcceptedTimes: [],
    clickLastAcceptedAt: 0,
    clickLastError: '',
    clickTokens: 0,
    clickTokenAt: Date.now(),
    goldenClickCount: 0,
    goldenLastError: '',
    comboPhase: 'idle',
    comboStartedAt: 0,
    comboEndsAt: 0,
    comboTrigger: null,
    lastComboKey: '',
    comboBlockUntil: 0,
    lastComboResult: null,
    recovery: null,
    pantheonTransaction: null,
    logs: [],
    lastPanelAt: 0,
    panelSection: null,
    panelMinimized: false
  };

  var addedApiSnapshot = {};
  [
    'predictFtHoF', 'castPredictedFtHoF', 'recoverComboBuildings',
    'togglePanelMinimized',
    'getAdvancedStatus', 'getAdvancedLogs', 'clearAdvancedLogs', '__runtime3'
  ].forEach(function (key) {
    addedApiSnapshot[key] = {
      owned: Object.prototype.hasOwnProperty.call(Base, key),
      value: Base[key]
    };
  });

  function deepMerge(target) {
    target = target && typeof target === 'object' ? target : {};
    for (var sourceIndex = 1; sourceIndex < arguments.length; sourceIndex++) {
      var source = arguments[sourceIndex];
      if (!source || typeof source !== 'object') continue;
      Object.keys(source).forEach(function (key) {
        var value = source[key];
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          target[key] = deepMerge(
            target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])
              ? target[key] : {},
            value
          );
        } else if (Array.isArray(value)) {
          target[key] = value.slice();
        } else {
          target[key] = value;
        }
      });
    }
    return target;
  }

  function clonePlain(value) {
    if (value === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(value)); } catch (_error) { return null; }
  }

  function finite(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  function normalize(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function nowMs() {
    return Date.now();
  }

  function gameReady() {
    var game = root.Game;
    return Boolean(game && game.ready && game.Objects && Array.isArray(game.ObjectsById));
  }

  function runIsMutable(game) {
    return Boolean(game && !game.OnAscend && finite(game.AscendTimer, 0) <= 0 &&
      String(game.seed || ''));
  }

  function orderedSourceMatch(source, fragments) {
    var cursor = 0;
    for (var index = 0; index < fragments.length; index++) {
      var tail = source.slice(cursor);
      var match = tail.match(fragments[index]);
      if (!match || match.index == null) return false;
      cursor += match.index + match[0].length;
    }
    return true;
  }

  function sourceWithoutComments(value) {
    return String(value || '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\r\n]*/g, '');
  }

  function recordLog(type, message, details) {
    var entry = {
      timestamp: new Date().toISOString(),
      type: type,
      message: message,
      details: clonePlain(details || null)
    };
    state.logs.push(entry);
    var max = Math.max(10, Math.floor(finite(state.config.logging.maxEntries, 160)));
    if (state.logs.length > max) state.logs.splice(0, state.logs.length - max);
    if (state.config.logging.enabled && (type === 'combo' || type === 'error' || type === 'recovery')) {
      var method = type === 'error' ? 'error' : 'log';
      console[method]('[CPS Optimizer 3.0] ' + message, details || '');
    }
    return entry;
  }

  function getWizardContext(game) {
    var tower = game && game.Objects && game.Objects['Wizard tower'];
    var minigame = tower && tower.minigame;
    var spell = minigame && minigame.spells && minigame.spells['hand of fate'];
    return { tower: tower || null, minigame: minigame || null, spell: spell || null };
  }

  function checkFtHoFAlgorithm(game, context) {
    var result = {
      verified: false,
      gameVersion: String(game && game.version || ''),
      expectedVersion: String(state.config.sourceVersion || '2.058'),
      reason: 'grimoire-not-ready'
    };
    if (!context || !context.minigame || !context.spell) return result;
    var castSource = sourceWithoutComments(context.minigame.castSpell);
    var winSource = sourceWithoutComments(context.spell.win);
    var failSource = sourceWithoutComments(context.spell.fail);
    var failFuncSource = sourceWithoutComments(context.spell.failFunc);
    var seedPath = /Math\.seedrandom\s*\(\s*Game\.seed\s*\+\s*['"]\/['"]\s*\+\s*M\.spellsCastTotal\s*\)/.test(castSource);
    var castDecision = /Math\.random\s*\(\s*\)\s*<\s*\(\s*1\s*-\s*failChance\s*\)/.test(castSource);
    var castIncrement = /M\.spellsCastTotal\s*\+\+/.test(castSource);
    var castReset = /Math\.seedrandom\s*\(\s*\)/.test(castSource);
    var castOrder = orderedSourceMatch(castSource, [
      /Math\.seedrandom\s*\(\s*Game\.seed\s*\+\s*['"]\/['"]\s*\+\s*M\.spellsCastTotal\s*\)/,
      /Math\.random\s*\(\s*\)\s*<\s*\(\s*1\s*-\s*failChance\s*\)/,
      /Math\.seedrandom\s*\(\s*\)/,
      /M\.spellsCastTotal\s*\+\+/
    ]);
    var successShimmer = /new\s+Game\.shimmer\s*\(\s*['"]golden['"]\s*,\s*\{\s*noWrath\s*:\s*true\s*\}\s*\)/.test(winSource);
    var successOrder = orderedSourceMatch(winSource, [
      /new\s+Game\.shimmer\s*\(\s*['"]golden['"]\s*,\s*\{\s*noWrath\s*:\s*true\s*\}\s*\)/,
      /!\s*Game\.hasBuff\s*\(\s*['"]Dragonflight['"]\s*\)/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.1(?!\d)/,
      /Game\.BuildingsOwned\s*>=\s*10[\s\S]*?Math\.random\s*\(\s*\)\s*<\s*0?\.25/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.15/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.0001/,
      /choose\s*\(\s*choices\s*\)/
    ]);
    var hasSuccessPool = successShimmer && successOrder &&
      /choices\.push\s*\(\s*['"]frenzy['"]\s*,\s*['"]multiply cookies['"]\s*\)/.test(winSource) &&
      /choices\.push\s*\(\s*['"]click frenzy['"]\s*\)/.test(winSource) &&
      /choices\.push\s*\(\s*['"]cookie storm['"]\s*,\s*['"]cookie storm['"]\s*,\s*['"]blab['"]\s*\)/.test(winSource) &&
      /choices\.push\s*\(\s*['"]building special['"]\s*\)/.test(winSource) &&
      /choices\s*=\s*\[\s*['"]cookie storm drop['"]\s*\]/.test(winSource) &&
      /choices\.push\s*\(\s*['"]free sugar lump['"]\s*\)/.test(winSource);
    var failShimmer = /new\s+Game\.shimmer\s*\(\s*['"]golden['"]\s*,\s*\{\s*wrath\s*:\s*true\s*\}\s*\)/.test(failSource);
    var failOrder = orderedSourceMatch(failSource, [
      /new\s+Game\.shimmer\s*\(\s*['"]golden['"]\s*,\s*\{\s*wrath\s*:\s*true\s*\}\s*\)/,
      /choices\.push\s*\(\s*['"]clot['"]\s*,\s*['"]ruin cookies['"]\s*\)/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.1(?!\d)/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.003/,
      /Math\.random\s*\(\s*\)\s*<\s*0?\.1(?!\d)/,
      /choose\s*\(\s*choices\s*\)/
    ]);
    var hasBackfirePool = failShimmer && failOrder &&
      /choices\.push\s*\(\s*['"]cursed finger['"]\s*,\s*['"]blood frenzy['"]\s*\)/.test(failSource) &&
      /choices\.push\s*\(\s*['"]free sugar lump['"]\s*\)/.test(failSource) &&
      /choices\s*=\s*\[\s*['"]blab['"]\s*\]/.test(failSource);
    var failFuncMatches = /return\s+fail\s*\+\s*0?\.15\s*\*\s*Game\.shimmerTypes\s*\[\s*['"]golden['"]\s*\]\.n/.test(failFuncSource);
    var versionMatches = result.gameVersion === result.expectedVersion;
    result.verified = seedPath && castDecision && castIncrement && castReset && castOrder &&
      hasSuccessPool && hasBackfirePool && failFuncMatches && versionMatches;
    result.reason = result.verified ? 'official-v2.058-source-fingerprint' :
      (!versionMatches ? 'game-version-mismatch' : 'source-fingerprint-mismatch');
    result.checks = {
      seedPath: seedPath,
      castDecision: castDecision,
      castIncrement: castIncrement,
      castReset: castReset,
      castOrder: castOrder,
      successPool: hasSuccessPool,
      backfirePool: hasBackfirePool,
      failFunc: failFuncMatches,
      versionMatches: versionMatches
    };
    return result;
  }

  function captureFtHoFInput(game) {
    var context = getWizardContext(game);
    if (!context.minigame || !context.spell) return null;
    var goldenType = game.shimmerTypes && game.shimmerTypes.golden;
    var failChance = typeof context.minigame.getFailChance === 'function'
      ? finite(context.minigame.getFailChance(context.spell), NaN) : NaN;
    var input = {
      seed: game.seed,
      spellsCastTotal: context.minigame.spellsCastTotal,
      season: game.season || '',
      buildingsOwned: game.BuildingsOwned,
      dragonflightActive: Boolean(game.hasBuff && game.hasBuff('Dragonflight')),
      magicAdept: Boolean(game.hasBuff && game.hasBuff('Magic adept')),
      magicInept: Boolean(game.hasBuff && game.hasBuff('Magic inept')),
      supremeIntellectAuraMult: typeof game.auraMult === 'function'
        ? finite(game.auraMult('Supreme Intellect'), 0) : 0,
      goldenCookies: goldenType ? finite(goldenType.n, 0) : countGoldenShimmers(game),
      bounds: game.bounds || null,
      version: String(game.version || ''),
      currentMagic: finite(context.minigame.magic, 0),
      maxMagic: finite(context.minigame.magicM, 0),
      spellCost: typeof context.minigame.getSpellCost === 'function'
        ? finite(context.minigame.getSpellCost(context.spell), Infinity) : Infinity,
      capturedFailChance: failChance
    };
    return input;
  }

  function refreshPrediction(force) {
    if (!gameReady() || !state.config.fthof.enabled || !runIsMutable(root.Game)) return null;
    var now = nowMs();
    if (!force && now - state.lastPredictionAt < state.config.predictionIntervalMs) {
      return state.prediction;
    }
    var game = root.Game;
    var context = getWizardContext(game);
    var input = captureFtHoFInput(game);
    state.lastPredictionAt = now;
    state.runtimeAlgorithmCheck = checkFtHoFAlgorithm(game, context);
    state.predictionInput = input;
    if (!input) {
      state.prediction = null;
      state.predictionQueue = [];
      state.queuePlan = null;
      return null;
    }
    try {
      var depth = Math.max(2 + Math.max(0, Math.floor(finite(
        dualCastConfig().maxAdvanceSkips, 16))),
        Math.floor(finite(state.config.fthof.predictionDepth, 18)), 2);
      state.predictionQueue = Core.predictFtHoFQueue(input, depth, 0);
      state.prediction = state.predictionQueue[0] || null;
      refreshGrandComboQueuePlan();
      if (state.prediction) {
        state.prediction.magic = input.currentMagic;
        state.prediction.maxMagic = input.maxMagic;
        state.prediction.spellCost = input.spellCost;
        state.prediction.runtimeVerified = Boolean(state.runtimeAlgorithmCheck.verified);
        state.prediction.capturedFailChance = input.capturedFailChance;
        if (Number.isFinite(input.capturedFailChance) &&
          Math.abs(state.prediction.failChance - input.capturedFailChance) > 1e-12) {
          state.runtimeAlgorithmCheck.verified = false;
          state.runtimeAlgorithmCheck.reason = 'captured-fail-chance-mismatch';
          state.runtimeAlgorithmCheck.predictedFailChance = state.prediction.failChance;
          state.runtimeAlgorithmCheck.capturedFailChance = input.capturedFailChance;
          state.prediction.runtimeVerified = false;
        }
      }
      return state.prediction;
    } catch (error) {
      state.prediction = null;
      state.predictionQueue = [];
      recordLog('error', 'FtHoF prediction failed', { message: error.message });
      return null;
    }
  }

  function dualCastConfig() {
    return state.config.fthof && state.config.fthof.dualCast || {};
  }

  function predictionEffectAllowed(prediction, configured) {
    var effect = normalize(prediction && prediction.effect);
    return Array.isArray(configured) && configured.map(normalize).indexOf(effect) !== -1;
  }

  function refreshGrandComboQueuePlan() {
    var config = dualCastConfig();
    if (!config.enabled || !Core.planFtHoFGrandComboQueue) {
      state.queuePlan = null;
      return null;
    }
    var maxBurns = Math.max(0, Math.floor(finite(config.maxAdvanceSkips, 16)));
    var plan = null;
    for (var offset = 0; offset + 1 < state.predictionQueue.length &&
      offset <= maxBurns; offset++) {
      var first = state.predictionQueue[offset];
      var second = state.predictionQueue[offset + 1];
      if (!predictionEffectAllowed(first, config.bridgeEffects) ||
        !predictionEffectAllowed(second, config.finisherEffects)) continue;
      var pair = Core.planFtHoFGrandComboQueue([first, second], { maxBurns: 0 });
      if (!pair || !pair.first || !pair.second) continue;
      pair.action = offset > 0 ? 'advance' : 'hold';
      pair.targetOffset = offset;
      pair.burnCount = offset;
      pair.adjustedScore = finite(pair.score, 0) - offset * 8;
      if (!plan || pair.adjustedScore > plan.adjustedScore ||
        (pair.adjustedScore === plan.adjustedScore && offset < plan.targetOffset)) {
        plan = pair;
      }
    }
    if (!plan) plan = {
      action: 'wait', reason: 'no-configured-grand-combo-pair',
      targetOffset: null, burnCount: 0, first: null, second: null, score: 0,
      adjustedScore: 0
    };
    if (plan) {
      plan.signature = state.predictionInput ? [
        state.predictionInput.seed,
        state.predictionInput.spellsCastTotal,
        state.predictionInput.season,
        state.predictionInput.buildingsOwned,
        state.predictionInput.goldenCookies
      ].join('|') : '';
    }
    state.queuePlan = plan;
    return plan;
  }

  function countGoldenShimmers(game) {
    return (Array.isArray(game && game.shimmers) ? game.shimmers : []).filter(function (shimmer) {
      return shimmer && normalize(shimmer.type) === 'golden' && finite(shimmer.life, 0) > 0;
    }).length;
  }

  function captureBuffs(game) {
    var fps = Math.max(1, finite(game && game.fps, 30));
    var buffs = {};
    Object.keys(game && game.buffs || {}).forEach(function (key) {
      var buff = game.buffs[key];
      if (!buff || finite(buff.time, 0) <= 0) return;
      buffs[key] = {
        key: key,
        name: buff.name || key,
        type: { name: buff.type && buff.type.name ? buff.type.name : key },
        time: finite(buff.time, 0),
        maxTime: finite(buff.maxTime, 0),
        remainingSeconds: finite(buff.time, 0) / fps,
        multCpS: finite(buff.multCpS, 1),
        multClick: finite(buff.multClick, 1),
        arg1: buff.arg1,
        arg2: buff.arg2,
        arg3: buff.arg3
      };
    });
    return { fps: fps, buffs: buffs };
  }

  function comboTriggerBuffs(game) {
    var snapshot = captureBuffs(game);
    var allowed = {
      'frenzy': true,
      'blood frenzy': true,
      'building buff': true,
      'click frenzy': true,
      'dragonflight': true,
      'dragon harvest': true
    };
    var filtered = {};
    Object.keys(snapshot.buffs).forEach(function (key) {
      var buff = snapshot.buffs[key];
      var typeName = normalize(buff.type && buff.type.name);
      var identity = normalize(key + ' ' + buff.name + ' ' + typeName);
      var negative = typeName === 'clot' || typeName === 'cursed finger' ||
        typeName === 'dragon harvest debuff' || typeName === 'loan 1 after' ||
        typeName === 'loan 2 after' || typeName === 'loan 3 after';
      var selfGenerated = typeName === 'devastation' || /(^| )devastation( |$)/.test(identity);
      var multiplicative = finite(buff.multCpS, 1) > 1 || finite(buff.multClick, 1) > 1;
      if (!negative && !selfGenerated && (allowed[typeName] || multiplicative)) filtered[key] = buff;
    });
    return { fps: snapshot.fps, buffs: filtered };
  }

  function predictionIsPositiveCombo(prediction) {
    if (!prediction || prediction.comboEligible !== true) return false;
    var allowed = state.config.fthof.positiveEffects.map(normalize);
    return allowed.indexOf(normalize(prediction.effect)) !== -1;
  }

  function getComplementaryTrigger(game, prediction) {
    if (!predictionIsPositiveCombo(prediction)) return null;
    return Core.findComplementaryBuff(
      comboTriggerBuffs(game),
      prediction,
      Math.max(0, finite(state.config.fthof.minimumBuffSeconds, 3))
    );
  }

  function shimmerId(shimmer, fallbackIndex) {
    if (shimmer && shimmer.id !== undefined && shimmer.id !== null) return String(shimmer.id);
    return 'index:' + String(fallbackIndex);
  }

  function forceMatchesPrediction(force, prediction) {
    return normalize(force) === normalize(prediction && prediction.effect);
  }

  function verifyPredictedBuff(game, prediction, beforeBuffKeys) {
    var effect = normalize(prediction && prediction.effect);
    if (effect === 'frenzy') return Boolean(game.hasBuff && game.hasBuff('Frenzy'));
    if (effect === 'click frenzy') return Boolean(game.hasBuff && game.hasBuff('Click frenzy'));
    if (effect === 'blood frenzy') return Boolean(game.hasBuff && game.hasBuff('Elder frenzy'));
    if (effect === 'building special') {
      return Object.keys(game.buffs || {}).some(function (key) {
        var buff = game.buffs[key];
        return buff && buff.type && normalize(buff.type.name) === 'building buff' &&
          beforeBuffKeys.indexOf(key) === -1;
      });
    }
    return false;
  }

  function clickAcceptedRate() {
    var windowMs = Math.max(1000, finite(state.config.clicker.metricWindowMs, 5000));
    var cutoff = nowMs() - windowMs;
    state.clickAcceptedTimes = state.clickAcceptedTimes.filter(function (timestamp) {
      return timestamp >= cutoff;
    });
    return state.clickAcceptedTimes.length * 1000 / windowMs;
  }

  function scheduleNextClick() {
    if (state.clickTimer) root.clearTimeout(state.clickTimer);
    if (!state.running || !state.config.clicker.enabled || state.destroyed) {
      state.clickTimer = null;
      return;
    }
    var game = root.Game;
    var target = Math.max(1, finite(state.config.clicker.targetClicksPerSecond, 100));
    var officialCap = Math.max(1, finite(state.config.clicker.acceptedCallCap, 50));
    var desiredInterval = 1000 / Math.min(target, officialCap);
    var safety = Math.max(20.5, finite(state.config.clicker.schedulerSafetyMs, 21));
    var interval = Math.max(desiredInterval, safety);
    var earliest = game && finite(game.lastClick, 0) > 0 ? finite(game.lastClick, 0) + safety : nowMs();
    var delay = Math.max(1, earliest - nowMs(), interval - Math.max(0, nowMs() - state.clickLastAcceptedAt));
    state.clickTimer = root.setTimeout(runClickTick, Math.ceil(delay));
  }

  function dispatchFallbackCookieClick() {
    var target = document.querySelector(state.config.clicker.targetSelector || '#bigCookie');
    if (!target) return false;
    try {
      target.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: root,
        button: 0,
        detail: 1
      }));
      return true;
    } catch (_error) {
      return false;
    }
  }

  function runClickTick() {
    state.clickTimer = null;
    if (!state.running || !state.config.clicker.enabled || state.destroyed) return;
    var game = root.Game;
    if (!game || game.OnAscend || finite(game.AscendTimer, 0) > 0 || game.T < 3) {
      scheduleNextClick();
      return;
    }

    var beforeClicks = finite(game.cookieClicks, 0);
    var beforeHandmade = finite(game.handmadeCookies, 0);
    var logicalWeight = 1;
    var mode = String(state.config.clicker.mode || 'official');
    if (mode === 'weighted-equivalent') {
      var now = nowMs();
      var targetRate = Math.max(1, finite(state.config.clicker.targetClicksPerSecond, 100));
      var elapsed = Math.max(0, now - state.clickTokenAt);
      state.clickTokenAt = now;
      state.clickTokens = Math.min(targetRate * 0.10,
        state.clickTokens + elapsed * targetRate / 1000);
      logicalWeight = Math.max(1, Math.floor(state.clickTokens));
    }

    state.clickAttemptCount += 1;
    try {
      if (typeof game.ClickCookie === 'function') {
        if (mode === 'weighted-equivalent' && logicalWeight > 1) {
          game.ClickCookie(undefined, finite(game.computedMouseCps, 0) * logicalWeight);
        } else {
          game.ClickCookie();
        }
      } else if (!dispatchFallbackCookieClick()) {
        throw new Error('Game.ClickCookie and #bigCookie are unavailable');
      }
      var accepted = finite(game.cookieClicks, 0) > beforeClicks ||
        finite(game.handmadeCookies, 0) > beforeHandmade;
      if (accepted) {
        state.clickAcceptedCount += 1;
        state.clickLogicalCount += logicalWeight;
        state.clickLastAcceptedAt = nowMs();
        state.clickAcceptedTimes.push(state.clickLastAcceptedAt);
        if (mode === 'weighted-equivalent') state.clickTokens = Math.max(0, state.clickTokens - logicalWeight);
        state.clickLastError = '';
      } else {
        state.clickLastError = 'Click rejected by the official 50/s limiter.';
      }
    } catch (error) {
      state.clickLastError = error && error.message ? error.message : String(error);
    }
    scheduleNextClick();
  }

  function startFastClicker(overrides) {
    if (overrides) deepMerge(state.config.clicker, overrides);
    state.config.clicker.enabled = true;
    state.clickTokenAt = nowMs();
    state.clickLastError = '';
    scheduleNextClick();
    renderPanel(true);
    return getFastClickerStatus();
  }

  function stopFastClicker() {
    if (state.suppressSubsystemStop) return getFastClickerStatus();
    state.config.clicker.enabled = false;
    if (state.clickTimer) root.clearTimeout(state.clickTimer);
    state.clickTimer = null;
    renderPanel(true);
    return getFastClickerStatus();
  }

  function getFastClickerStatus() {
    return {
      running: state.running && state.config.clicker.enabled,
      targetClicksPerSecond: state.config.clicker.targetClicksPerSecond,
      officialAcceptedCap: state.config.clicker.acceptedCallCap,
      mode: state.config.clicker.mode,
      attemptedCalls: state.clickAttemptCount,
      acceptedCalls: state.clickAcceptedCount,
      logicalClicks: state.clickLogicalCount,
      acceptedCallsPerSecond: clickAcceptedRate(),
      lastError: state.clickLastError
    };
  }

  function runGoldenCookieTick() {
    if (!state.running || !state.config.goldenCookieClicker.enabled || state.criticalLock ||
      state.goldenHoldForMegaCombo) return;
    var game = root.Game;
    if (!runIsMutable(game) || !Array.isArray(game.shimmers)) return;
    var includeWrath = Boolean(state.config.goldenCookieClicker.includeWrathCookies);
    var shimmers = game.shimmers.slice();
    for (var index = 0; index < shimmers.length; index++) {
      var shimmer = shimmers[index];
      if (!shimmer || normalize(shimmer.type) !== 'golden' || finite(shimmer.life, 0) <= 0) continue;
      if (shimmer.wrath && !includeWrath) continue;
      try {
        if (typeof shimmer.pop === 'function') {
          shimmer.pop();
          state.goldenClickCount += 1;
          state.goldenLastError = '';
          state.lastPredictionAt = 0;
          root.setTimeout(runControlTick, 0);
        }
      } catch (error) {
        state.goldenLastError = error && error.message ? error.message : String(error);
      }
    }
  }

  function restartGoldenTimer() {
    if (state.goldenTimer) root.clearInterval(state.goldenTimer);
    state.goldenTimer = null;
    if (!state.running || !state.config.goldenCookieClicker.enabled || state.destroyed) return;
    var interval = Math.max(10, Math.floor(finite(state.config.goldenCookieClicker.intervalMs, 25)));
    state.goldenTimer = root.setInterval(runGoldenCookieTick, interval);
    runGoldenCookieTick();
  }

  function startFastGoldenCookieClicker(overrides) {
    if (overrides) deepMerge(state.config.goldenCookieClicker, overrides);
    state.config.goldenCookieClicker.enabled = true;
    restartGoldenTimer();
    renderPanel(true);
    return getFastGoldenStatus();
  }

  function stopFastGoldenCookieClicker() {
    if (state.suppressSubsystemStop) return getFastGoldenStatus();
    state.config.goldenCookieClicker.enabled = false;
    if (state.goldenTimer) root.clearInterval(state.goldenTimer);
    state.goldenTimer = null;
    renderPanel(true);
    return getFastGoldenStatus();
  }

  function getFastGoldenStatus() {
    return {
      running: state.running && state.config.goldenCookieClicker.enabled,
      intervalMs: state.config.goldenCookieClicker.intervalMs,
      includeWrathCookies: state.config.goldenCookieClicker.includeWrathCookies,
      clickCount: state.goldenClickCount,
      lastError: state.goldenLastError
    };
  }

  function updatePurchaseObservation(game) {
    var buildings = finite(game.BuildingsOwned, 0);
    var upgrades = finite(game.UpgradesOwned, 0);
    if (state.lastBuildingCount === null) {
      state.lastBuildingCount = buildings;
      state.lastUpgradeCount = upgrades;
      state.lastPurchaseSeenAt = nowMs();
      return;
    }
    if (buildings > state.lastBuildingCount || upgrades > state.lastUpgradeCount) {
      state.lastPurchaseSeenAt = nowMs();
    }
    state.lastBuildingCount = buildings;
    state.lastUpgradeCount = upgrades;
  }

  function buildingUnitCps(building, game) {
    var amount = Math.max(0, finite(building && building.amount, 0));
    var total = finite(building && building.storedTotalCps, NaN);
    if (amount > 0 && Number.isFinite(total) && total > 0) return total / amount;
    var stored = finite(building && building.storedCps, NaN);
    if (Number.isFinite(stored) && stored > 0) {
      return stored * Math.max(1e-300, finite(game.globalCpsMult, 1));
    }
    return Math.max(1e-300, finite(game.cookiesPs, 0) * 1e-12);
  }

  function safeUpgrade(upgrade) {
    if (!upgrade || upgrade.bought || upgrade.unlocked === 0 || upgrade.vaulted) return false;
    if (finite(upgrade.priceLumps, 0) > 0 || typeof upgrade.choicesFunction === 'function') return false;
    if (typeof upgrade.clickFunction === 'function') return false;
    var pool = normalize(upgrade.pool);
    if (pool === 'toggle' || pool === 'prestige' || pool === 'debug') return false;
    var denied = {
      'chocolate egg': true,
      'elder pledge': true,
      'elder covenant': true,
      'revoke elder covenant': true
    };
    return !denied[normalize(upgrade.name)];
  }

  function upgradePrice(upgrade) {
    if (!upgrade) return Infinity;
    if (typeof upgrade.getPrice === 'function') {
      try { return Math.max(0, finite(upgrade.getPrice(), Infinity)); } catch (_error) {}
    }
    return Math.max(0, finite(upgrade.basePrice, Infinity));
  }

  function buildFastPurchaseCandidates(game, maxActionSpend) {
    var candidates = [];
    var bulks = Array.isArray(state.config.purchase.bulkQuantities)
      ? state.config.purchase.bulkQuantities : [100, 10, 1];
    (game.ObjectsById || []).forEach(function (building) {
      if (!building || building.locked) return;
      var unitGain = buildingUnitCps(building, game);
      var bulkOptions = [];
      bulks.forEach(function (quantity) {
        quantity = Math.max(1, Math.floor(finite(quantity, 1)));
        var price;
        try {
          price = typeof building.getSumPrice === 'function'
            ? finite(building.getSumPrice(quantity), Infinity)
            : finite(building.getPrice && building.getPrice(), Infinity) * quantity;
        } catch (_error) { price = Infinity; }
        if (price <= maxActionSpend && Number.isFinite(price)) {
          bulkOptions.push({ quantity: quantity, price: price, cpsGain: unitGain * quantity });
        }
      });
      if (bulkOptions.length) {
        candidates.push({
          id: 'building:' + building.id,
          name: building.name,
          type: 'building',
          buildingId: building.id,
          bulkOptions: bulkOptions
        });
      }
    });

    var currentCps = Math.max(1e-300, finite(game.cookiesPs, 0));
    (Array.isArray(game.UpgradesInStore) ? game.UpgradesInStore : []).forEach(function (upgrade) {
      if (!safeUpgrade(upgrade)) return;
      var price = upgradePrice(upgrade);
      if (!Number.isFinite(price) || price > maxActionSpend) return;
      candidates.push({
        id: 'upgrade:' + upgrade.id,
        name: upgrade.name,
        type: 'upgrade',
        upgradeId: upgrade.id,
        quantity: 1,
        price: price,
        cpsGain: Math.max(currentCps * 0.001, 1e-300),
        utilityScore: price <= finite(game.cookies, 0) * state.config.purchase.safeUpgradeBankRatio ? 1e-6 : 0
      });
    });
    return candidates;
  }

  function executeFastPurchase(game, candidate) {
    if (!candidate) return { ok: false, reason: 'missing-candidate' };
    if (candidate.type === 'building') {
      var building = game.ObjectsById && game.ObjectsById[candidate.buildingId];
      if (!building || typeof building.buy !== 'function') return { ok: false, reason: 'building-unavailable' };
      var before = finite(building.amount, 0);
      var previousMode = game.buyMode;
      try {
        game.buyMode = 1;
        building.buy(Math.max(1, Math.floor(finite(candidate.quantity, 1))));
      } finally {
        game.buyMode = previousMode;
      }
      var bought = finite(building.amount, 0) - before;
      return { ok: bought > 0, bought: bought, type: 'building', name: building.name };
    }
    if (candidate.type === 'upgrade') {
      var upgrade = game.UpgradesById && game.UpgradesById[candidate.upgradeId];
      if (!safeUpgrade(upgrade) || typeof upgrade.buy !== 'function') return { ok: false, reason: 'upgrade-unavailable' };
      var wasBought = Boolean(upgrade.bought);
      upgrade.buy();
      return { ok: !wasBought && Boolean(upgrade.bought), bought: upgrade.bought ? 1 : 0, type: 'upgrade', name: upgrade.name };
    }
    return { ok: false, reason: 'unsupported-candidate' };
  }

  function runFastPurchaseTick(game) {
    if (!state.config.purchase.enabled || state.criticalLock || state.recovery ||
      (state.basePausedForTransaction && !(state.comboReserve &&
        state.comboReserve.holdBuildings)) || !runIsMutable(game)) return;
    updatePurchaseObservation(game);
    var now = nowMs();
    var bootstrap = finite(game.BuildingsOwned, 0) < state.config.purchase.bootstrapUntilBuildings;
    var stalledMs = now - state.lastPurchaseSeenAt;
    if (!bootstrap && stalledMs < state.config.purchase.fallbackAfterMs) return;
    var bank = Math.max(0, finite(game.cookies, 0));
    var cps = Math.max(0, finite(game.cookiesPs, 0));
    if (!(bank > 0)) return;
    var luckyReserve = cps * Math.max(0, finite(state.config.purchase.luckyReserveSeconds, 6000));
    var ordinaryReserve = Math.min(luckyReserve,
      bank * clamp(state.config.purchase.reserveBankRatio, 0, 0.95));
    var hardComboReserve = state.comboReserve && state.comboReserve.active
      ? Math.max(0, finite(state.comboReserve.requiredPreSaleBank, 0)) : 0;
    var reserve = Math.max(ordinaryReserve, hardComboReserve);
    var spendable = Math.max(0, bank - reserve);
    if (!(spendable > 0)) return;
    var stalled = cps <= 0 || stalledMs / 1000 >=
      Math.max(0, finite(state.config.purchase.stallFallbackSeconds, 10));
    var ratio = bootstrap ? state.config.purchase.bootstrapMaxSpendRatio : state.config.purchase.normalMaxSpendRatio;
    var tickBudget = stalled && !(hardComboReserve > 0) ? bank :
      Math.max(0, Math.min(spendable, bank * clamp(ratio, 0.01, 1)));
    var deadline = (root.performance && typeof root.performance.now === 'function'
      ? root.performance.now() : nowMs()) + Math.max(1, finite(state.config.purchase.timeBudgetMs, 5));
    var actions = 0;

    while (actions < Math.max(1, state.config.purchase.maxActionsPerTick) && tickBudget > 0) {
      var candidates = buildFastPurchaseCandidates(game, tickBudget);
      if (state.comboReserve && state.comboReserve.holdBuildings) {
        candidates = candidates.filter(function (candidate) {
          return candidate.type !== 'building';
        });
      }
      if (!candidates.length) break;
      var plan = Core.planGrowthPurchase({
        bank: bank,
        cps: Math.max(cps, 1e-300),
        reserve: reserve,
        stallSeconds: stalledMs / 1000,
        stalled: stalled,
        candidates: candidates
      }, {
        reserve: reserve,
        stallFallbackSeconds: state.config.purchase.stallFallbackSeconds,
        allowReserveBreak: stalled && !(hardComboReserve > 0)
      });
      if (!plan || plan.action !== 'buy' || !plan.selected) break;
      var result = executeFastPurchase(game, plan.selected);
      if (!result.ok) break;
      actions += 1;
      state.fastPurchaseCount += result.bought || 1;
      state.lastFastPurchase = {
        at: new Date().toISOString(),
        name: result.name,
        type: result.type,
        quantity: result.bought || 1,
        reason: plan.reason
      };
      state.lastPurchaseSeenAt = nowMs();
      tickBudget = Math.max(0, tickBudget - finite(plan.selected.price, 0));
      bank = Math.max(0, finite(game.cookies, bank - finite(plan.selected.price, 0)));
      cps = Math.max(0, finite(game.cookiesPs, cps));
      var currentClock = root.performance && typeof root.performance.now === 'function'
        ? root.performance.now() : nowMs();
      if (currentClock >= deadline) break;
    }
  }

  function syncBaseComboReserve(required) {
    required = Math.max(0, finite(required, 0));
    var enabled = Boolean(state.config.purchase.comboReserve &&
      state.config.purchase.comboReserve.enabled && required > 0);
    if (enabled) {
      if (!state.baseReserveOverride) {
        var config = original.getConfig() || {};
        state.baseReserveOverride = {
          reserveCookiesMode: config.reserveCookiesMode,
          customReserveCookies: config.customReserveCookies
        };
      }
      original.configure({
        reserveCookiesMode: 'custom',
        customReserveCookies: required
      });
      return;
    }
    if (state.baseReserveOverride) {
      original.configure(state.baseReserveOverride);
      state.baseReserveOverride = null;
    }
  }

  function pauseBasePurchasing(reason) {
    if (state.basePausedForTransaction) return;
    state.suppressSubsystemStop = true;
    try { original.stop(); } finally { state.suppressSubsystemStop = false; }
    state.basePausedForTransaction = true;
    state.lockReason = reason || state.lockReason;
  }

  function resumeBasePurchasing() {
    if (!state.basePausedForTransaction || !state.running || state.recovery ||
      (state.comboReserve && state.comboReserve.holdBuildings)) return;
    original.start();
    state.basePausedForTransaction = false;
  }

  function withCriticalLock(reason, callback) {
    if (state.criticalLock) return { ok: false, reason: 'locked:' + state.lockReason };
    state.criticalLock = true;
    state.lockReason = reason;
    try {
      return callback();
    } finally {
      state.criticalLock = false;
      if (!state.recovery && state.comboPhase === 'idle') state.lockReason = '';
    }
  }

  function syncPantheonGodDom(minigame, god) {
    if (!minigame || !god || !document.body) return;
    var element = document.getElementById('templeGod' + god.id);
    if (!element) return;
    if (god.slot >= 0) {
      var slot = document.getElementById('templeSlot' + god.slot);
      if (slot) slot.appendChild(element);
    } else {
      var placeholder = document.getElementById('templeGodPlaceholder' + god.id);
      if (placeholder && placeholder.parentNode) {
        placeholder.parentNode.insertBefore(element, placeholder);
        placeholder.style.display = 'none';
      }
    }
  }

  function getGodzamokLevel(game) {
    if (!game || typeof game.hasGod !== 'function') return 0;
    return finite(game.hasGod('ruin'), 0);
  }

  function getPantheonContext(game) {
    var temple = game && game.Objects && game.Objects['Temple'];
    var minigame = temple && temple.minigame;
    var god = minigame && minigame.gods && minigame.gods.ruin;
    return { temple: temple || null, minigame: minigame || null, god: god || null };
  }

  function prospectiveGodzamokLevel(game) {
    var active = getGodzamokLevel(game);
    if (active > 0) return active;
    var targetSlot = clamp(Math.floor(finite(state.config.godzamok.targetSlot, 0)), 0, 2);
    return game && typeof game.hasAura === 'function' && game.hasAura('Supreme Intellect')
      ? Math.max(1, targetSlot) : targetSlot + 1;
  }

  function preparePantheonTransaction(game) {
    if (getGodzamokLevel(game) > 0) return null;
    if (!state.config.godzamok.autoSlotTemporarily) return null;
    var context = getPantheonContext(game);
    var minigame = context.minigame;
    var god = context.god;
    if (!minigame || !god || typeof minigame.slotGod !== 'function' ||
      !Array.isArray(minigame.slot)) return null;
    var targetSlot = clamp(Math.floor(finite(state.config.godzamok.targetSlot, 0)), 0, 2);
    return {
      targetSlot: targetSlot,
      occupantId: finite(minigame.slot[targetSlot], -1),
      godzamokId: god.id,
      initialSwaps: finite(minigame.swaps, 0),
      stage: 'prepared',
      slotAttempted: false,
      restoreAttempted: false,
      restored: false
    };
  }

  function actualPantheonSlot(minigame, slot) {
    return minigame && Array.isArray(minigame.slot)
      ? finite(minigame.slot[slot], -1) : -1;
  }

  function pantheonRestorationNeeded(game, transaction) {
    if (!transaction || transaction.restored) return false;
    var context = getPantheonContext(game);
    if (!context.minigame) return true;
    return actualPantheonSlot(context.minigame, transaction.targetSlot) !==
      finite(transaction.occupantId, -1);
  }

  function slotGodzamokTemporarily(game, transaction) {
    if (getGodzamokLevel(game) > 0) {
      return { ok: true, alreadySlotted: true, transaction: transaction || null };
    }
    if (!state.config.godzamok.autoSlotTemporarily) {
      return { ok: false, reason: 'godzamok-not-slotted' };
    }
    var context = getPantheonContext(game);
    var minigame = context.minigame;
    var god = context.god;
    if (!minigame || !god || typeof minigame.slotGod !== 'function' || !transaction) {
      return { ok: false, reason: 'pantheon-not-ready' };
    }
    var required = Math.max(1, finite(state.config.godzamok.minimumSwapsForTemporarySlot, 2));
    if (finite(minigame.swaps, 0) < required) return { ok: false, reason: 'not-enough-worship-swaps' };
    var targetSlot = transaction.targetSlot;
    var occupant = transaction.occupantId >= 0 && minigame.godsById
      ? minigame.godsById[transaction.occupantId] : null;
    if (actualPantheonSlot(minigame, targetSlot) !== finite(transaction.occupantId, -1)) {
      return { ok: false, reason: 'pantheon-changed-after-preflight' };
    }
    transaction.stage = 'slot-pending';
    transaction.slotAttempted = true;
    if (!persistRecovery()) return { ok: false, reason: 'recovery-journal-unavailable-before-slot' };
    try {
      minigame.useSwap(1);
      minigame.slotGod(god, targetSlot);
      syncPantheonGodDom(minigame, god);
      if (occupant) syncPantheonGodDom(minigame, occupant);
      game.recalculateGains = 1;
      if (typeof game.CalculateGains === 'function') game.CalculateGains();
    } catch (error) {
      return { ok: false, reason: 'godzamok-slot-exception', error: error.message };
    }
    if (!(getGodzamokLevel(game) > 0) || actualPantheonSlot(minigame, targetSlot) !== god.id) {
      return { ok: false, reason: 'godzamok-slot-verification-failed' };
    }
    transaction.stage = 'slotted';
    transaction.swapsAfterSlot = finite(minigame.swaps, 0);
    if (!persistRecovery()) {
      return { ok: false, reason: 'recovery-journal-update-failed-after-slot' };
    }
    recordLog('combo', 'Temporarily slotted Godzamok', transaction);
    return { ok: true, alreadySlotted: false, transaction: transaction };
  }

  function restorePantheonTransaction(game, transaction) {
    transaction = transaction || state.pantheonTransaction;
    if (!transaction || transaction.restored) return { ok: true, reason: 'nothing-to-restore' };
    if (!runIsMutable(game)) return { ok: false, reason: 'run-not-mutable' };
    var context = getPantheonContext(game);
    var minigame = context.minigame;
    if (!minigame || typeof minigame.slotGod !== 'function') return { ok: false, reason: 'pantheon-not-ready' };
    var godzamok = minigame.godsById && minigame.godsById[transaction.godzamokId];
    var occupant = transaction.occupantId >= 0 && minigame.godsById
      ? minigame.godsById[transaction.occupantId] : null;
    var desired = finite(transaction.occupantId, -1);
    var actual = actualPantheonSlot(minigame, transaction.targetSlot);
    if (actual === desired) {
      transaction.stage = 'restored';
      transaction.restored = true;
      state.pantheonTransaction = null;
      persistRecovery();
      return { ok: true, reason: 'pantheon-already-restored' };
    }
    if (!godzamok || actual !== transaction.godzamokId) {
      return { ok: false, reason: 'pantheon-slot-changed-externally', actual: actual, desired: desired };
    }
    if (!transaction.restoreAttempted && Number.isFinite(Number(transaction.swapsAfterSlot)) &&
      finite(minigame.swaps, 0) < finite(transaction.swapsAfterSlot, 0)) {
      return { ok: false, reason: 'pantheon-restore-swap-already-consumed-or-state-changed' };
    }
    if (transaction.restoreAttempted) {
      return { ok: false, reason: 'pantheon-restore-attempt-uncertain' };
    }
    transaction.stage = 'restore-pending';
    transaction.restoreAttempted = true;
    if (!persistRecovery()) {
      transaction.stage = 'slotted';
      transaction.restoreAttempted = false;
      return { ok: false, reason: 'recovery-journal-unavailable-before-pantheon-restore' };
    }
    try {
      if (occupant) {
        if (finite(minigame.swaps, 0) < 1) return { ok: false, reason: 'no-swap-left-for-pantheon-restore' };
        minigame.useSwap(1);
        minigame.slotGod(occupant, transaction.targetSlot);
        syncPantheonGodDom(minigame, occupant);
        syncPantheonGodDom(minigame, godzamok);
      } else {
        minigame.slotGod(godzamok, -1);
        syncPantheonGodDom(minigame, godzamok);
      }
      game.recalculateGains = 1;
      if (typeof game.CalculateGains === 'function') game.CalculateGains();
    } catch (error) {
      return { ok: false, reason: 'pantheon-restore-exception', error: error.message };
    }
    if (actualPantheonSlot(minigame, transaction.targetSlot) !== desired) {
      return { ok: false, reason: 'pantheon-restore-verification-failed' };
    }
    transaction.stage = 'restored';
    transaction.restored = true;
    state.pantheonTransaction = null;
    persistRecovery();
    return { ok: true, reason: 'pantheon-restored' };
  }

  function buildingCpsSnapshot(game) {
    var rows = (game.ObjectsById || []).map(function (building) {
      var amount = Math.max(0, finite(building.amount, 0));
      var storedTotal = Math.max(0, finite(building.storedTotalCps, 0));
      var totalCps = storedTotal * Math.max(0, finite(game.globalCpsMult, 1));
      var sellMultiplier = typeof building.getSellMultiplier === 'function'
        ? Math.max(1e-12, finite(building.getSellMultiplier(), 0.25)) : 0.25;
      return {
        id: building.id,
        name: building.name,
        amount: amount,
        totalCps: totalCps,
        protected: false,
        recoveryCostForQuantity: function (quantity) {
          quantity = Math.max(0, Math.floor(finite(quantity, 0)));
          if (typeof building.getReverseSumPrice !== 'function') return Infinity;
          var refund = finite(building.getReverseSumPrice(quantity), Infinity);
          return Math.ceil(refund / sellMultiplier) + quantity;
        }
      };
    });
    var protectedNames = {};
    state.config.godzamok.protectNames.forEach(function (name) { protectedNames[normalize(name)] = true; });
    rows.forEach(function (row) { if (protectedNames[normalize(row.name)]) row.protected = true; });
    rows.slice().sort(function (a, b) { return b.totalCps - a.totalCps; })
      .slice(0, Math.max(0, state.config.godzamok.protectTopCpsBuildings))
      .forEach(function (row) { row.protected = true; });
    return rows;
  }

  function createGodzamokPlan(game, levelOverride) {
    var level = finite(levelOverride, getGodzamokLevel(game));
    if (!(level > 0)) return { action: 'none', reason: 'godzamok-not-slotted' };
    var rate = level === 1 ? 0.01 : (level === 2 ? 0.005 : 0.0025);
    var budget = Math.max(0, finite(game.cookies, 0) / state.config.godzamok.recoveryCostBuffer);
    return Core.planGodzamokSales(buildingCpsSnapshot(game), {
      totalCps: Math.max(0, finite(game.cookiesPs, 0)),
      maxSellQuantity: Math.max(0, state.config.godzamok.maxSellQuantity),
      minKeep: Math.max(0, state.config.godzamok.minKeep),
      maxCpsShare: clamp(state.config.godzamok.maxCpsShare, 0, 1),
      recoveryBudget: budget,
      godzamokRate: rate
    });
  }

  function godzamokRateForLevel(level) {
    level = Math.max(0, Math.floor(finite(level, 0)));
    return level === 1 ? 0.01 : (level === 2 ? 0.005 : (level === 3 ? 0.0025 : 0));
  }

  function wizardTowerDualCastPlan(game, forecast) {
    var context = getWizardContext(game);
    if (!context.tower || !context.minigame || !context.spell ||
      !Core.planWizardTowerDualCast) return null;
    var liveMagic = Math.max(0, finite(context.minigame.magic, 0));
    var maxMagic = Math.max(0, finite(context.minigame.magicM, 0));
    var firstCost = 0;
    try {
      firstCost = forecast
        ? Math.max(0, finite(context.minigame.getSpellCost(context.spell), Infinity)) : 0;
    } catch (_error) { firstCost = Infinity; }
    var available = forecast ? Math.max(0, Math.max(liveMagic, maxMagic) - firstCost) : liveMagic;
    return Core.planWizardTowerDualCast({
      wizardTowerCount: Math.max(0, Math.floor(finite(context.tower.amount, 0))),
      wizardTowerLevel: Math.max(1, Math.floor(finite(context.tower.level, 1))),
      currentMagic: forecast ? Math.max(liveMagic, maxMagic) : liveMagic,
      firstCastCost: forecast ? firstCost : 0,
      magicAvailableForSecond: available,
      supremeIntellectAuraMult: typeof game.auraMult === 'function'
        ? Math.max(0, finite(game.auraMult('Supreme Intellect'), 0)) : 0
    }, {
      minKeep: Math.max(1, Math.floor(finite(dualCastConfig().minWizardTowers, 1))),
      maxSellQuantity: Math.max(0, Math.floor(finite(
        dualCastConfig().maxWizardTowersSold, 1000)))
    });
  }

  function comboSaleCandidateSnapshot(game, towerPlan) {
    var rows = [];
    var protectedNames = {};
    (state.config.godzamok.protectNames || []).forEach(function (name) {
      protectedNames[normalize(name)] = true;
    });
    (game.ObjectsById || []).forEach(function (building) {
      if (!building) return;
      var amount = Math.max(0, Math.floor(finite(building.amount, 0)));
      var sellMultiplier = typeof building.getSellMultiplier === 'function'
        ? Math.max(1e-12, finite(building.getSellMultiplier(), 0.25)) : 0.25;
      var row = {
        id: building.id,
        name: building.name,
        amount: amount,
        totalCps: Math.max(0, finite(building.storedTotalCps, 0)) *
          Math.max(0, finite(game.globalCpsMult, 1)),
        protected: Boolean(protectedNames[normalize(building.name)]),
        buybackCostForQuantity: function (quantity) {
          quantity = Math.max(0, Math.floor(finite(quantity, 0)));
          if (typeof building.getReverseSumPrice !== 'function') return Infinity;
          var refund = finite(building.getReverseSumPrice(quantity), Infinity);
          return Math.ceil(refund / sellMultiplier) + quantity;
        },
        refundForQuantity: function (quantity) {
          quantity = Math.max(0, Math.floor(finite(quantity, 0)));
          if (typeof building.getReverseSumPrice !== 'function') return 0;
          var quoted = Math.floor(Math.max(0,
            finite(building.getReverseSumPrice(quantity), 0)));
          return Math.max(0, quoted - quantity);
        }
      };
      if (normalize(building.name) === 'wizard tower' && towerPlan &&
        finite(towerPlan.wizardTowersToSell, 0) > 0) {
        row.mandatory = true;
        row.plannedQuantity = Math.floor(towerPlan.wizardTowersToSell);
        row.minKeep = Math.max(1, Math.floor(finite(dualCastConfig().minWizardTowers, 1)));
      }
      rows.push(row);
    });
    rows.slice().sort(function (a, b) { return b.totalCps - a.totalCps; })
      .slice(0, Math.max(0, Math.floor(finite(
        state.config.godzamok.protectTopCpsBuildings, 3))))
      .forEach(function (row) { if (!row.mandatory) row.protected = true; });
    if (!state.config.godzamok.optionalCombinedSales) {
      rows = rows.filter(function (row) { return row.mandatory; });
    }
    return rows;
  }

  function baselineComboReserveCps(game) {
    var unbuffed = finite(game && game.unbuffedCps, NaN);
    if (Number.isFinite(unbuffed) && unbuffed >= 0) return unbuffed;
    var raw = finite(game && game.cookiesPsRaw, NaN);
    if (Number.isFinite(raw) && raw >= 0) return raw;
    var live = Math.max(0, finite(game && game.cookiesPs, 0));
    var multiplier = 1;
    var snapshot = captureBuffs(game);
    Object.keys(snapshot.buffs).forEach(function (key) {
      multiplier *= Math.max(1e-12, finite(snapshot.buffs[key].multCpS, 1));
    });
    return live / Math.max(1, multiplier);
  }

  function createGrandComboSalePlan(game, towerPlan, levelOverride, emergencyOverride) {
    if (!Core.planGrandComboSales) return { action: 'none', reason: 'grand-combo-planner-unavailable' };
    var level = finite(levelOverride, prospectiveGodzamokLevel(game));
    var emergencySeconds = state.config.purchase.comboReserve
      ? Math.max(0, finite(state.config.purchase.comboReserve.emergencyCpsSeconds, 600)) : 0;
    var emergencyReserve = Number.isFinite(Number(emergencyOverride))
      ? Math.max(0, Number(emergencyOverride))
      : baselineComboReserveCps(game) * emergencySeconds;
    return Core.planGrandComboSales({
      candidates: comboSaleCandidateSnapshot(game, towerPlan),
      bank: Math.max(0, finite(game.cookies, 0)),
      totalCps: Math.max(0, finite(game.cookiesPs, 0))
    }, {
      bank: Math.max(0, finite(game.cookies, 0)),
      totalCps: Math.max(0, finite(game.cookiesPs, 0)),
      recoveryCostBuffer: Math.max(1, finite(state.config.godzamok.recoveryCostBuffer, 1.05)),
      emergencyReserve: emergencyReserve,
      cpsOpportunitySeconds: 1,
      maxSellQuantity: Math.max(0, Math.floor(finite(
        state.config.godzamok.maxCombinedSellQuantity, 1000))),
      targetTotalSold: Math.max(0, Math.floor(finite(
        state.config.godzamok.targetCombinedSellQuantity, 600))),
      minKeep: Math.max(0, Math.floor(finite(state.config.godzamok.minKeep, 50))),
      mandatoryMinKeep: Math.max(1, Math.floor(finite(dualCastConfig().minWizardTowers, 1))),
      maxCpsShare: clamp(state.config.godzamok.maxCpsShare, 0, 1),
      godzamokRate: godzamokRateForLevel(level),
      protectedBuildings: state.config.godzamok.protectNames || []
    });
  }

  function combinedSaleTargetSatisfied(plan) {
    return Boolean(plan && (!state.config.godzamok.requireCombinedTarget || plan.targetReached));
  }

  function godzamokPreflight(game) {
    if (!state.config.godzamok.enabled) {
      return { ok: false, reason: 'godzamok-disabled', level: 0 };
    }
    var activeLevel = getGodzamokLevel(game);
    if (activeLevel > 0) {
      if (state.config.godzamok.requireDiamondForMegaCombo && activeLevel !== 1) {
        return { ok: false, reason: 'diamond-godzamok-required', level: activeLevel };
      }
      return { ok: true, level: activeLevel, temporary: false };
    }
    if (!state.config.godzamok.autoSlotTemporarily) {
      return { ok: false, reason: 'godzamok-not-slotted', level: 0 };
    }
    var context = getPantheonContext(game);
    var required = Math.max(2, Math.floor(finite(
      state.config.godzamok.minimumSwapsForTemporarySlot, 2)));
    if (!context.minigame || !context.god || finite(context.minigame.swaps, 0) < required) {
      return { ok: false, reason: 'temporary-godzamok-preflight-failed', level: 0 };
    }
    var level = prospectiveGodzamokLevel(game);
    if (state.config.godzamok.requireDiamondForMegaCombo && level !== 1) {
      return { ok: false, reason: 'temporary-slot-would-not-be-diamond', level: level };
    }
    return { ok: true, level: level, temporary: true };
  }

  function clearComboReserve() {
    var wasHolding = Boolean(state.comboReserve && state.comboReserve.holdBuildings);
    state.comboReserve = null;
    syncBaseComboReserve(0);
    if (wasHolding && state.comboPhase === 'idle' && !state.recovery) resumeBasePurchasing();
  }

  function updateComboReserve(game) {
    var reserveConfig = state.config.purchase.comboReserve || {};
    var queuePlan = state.queuePlan;
    if (!reserveConfig.enabled || !state.config.fthof.enabled ||
      !state.config.fthof.autoCast || !dualCastConfig().enabled ||
      !state.config.godzamok.enabled || !queuePlan ||
      !queuePlan.first || !queuePlan.second ||
      (queuePlan.action !== 'advance' && queuePlan.action !== 'hold')) {
      clearComboReserve();
      return null;
    }
    var towerPlan = wizardTowerDualCastPlan(game, true);
    var godzamok = godzamokPreflight(game);
    var salePlan = towerPlan && towerPlan.possible
      ? createGrandComboSalePlan(game, towerPlan, godzamok.level) : null;
    var required = salePlan ? Math.max(0, finite(salePlan.requiredPreSaleBank, 0)) : 0;
    var ready = Boolean(towerPlan && towerPlan.possible && godzamok.ok && salePlan &&
      salePlan.action === 'sell' && salePlan.funded && combinedSaleTargetSatisfied(salePlan) &&
      salePlan.totalQuantity > 0 &&
      finite(salePlan.estimatedClickMultiplier, 1) >= Math.max(1,
        finite(state.config.godzamok.minimumPostSaleClickGainRatio, 1.25)));
    var reason = !towerPlan ? 'grimoire-not-ready' :
      (!towerPlan.possible ? towerPlan.reason :
        (!godzamok.ok ? godzamok.reason :
          (salePlan && salePlan.reason || 'grand-combo-sale-plan-unavailable')));
    var structurallyExecutable = Boolean(salePlan && salePlan.sales && salePlan.sales.length &&
      (salePlan.action === 'reserve' || salePlan.action === 'sell'));
    var reserveActive = Boolean(godzamok.ok && towerPlan && towerPlan.possible &&
      structurallyExecutable && required > 0);
    state.comboReserve = {
      active: reserveActive,
      ready: ready,
      reason: ready ? 'grand-combo-funded-and-armed' : reason,
      requiredPreSaleBank: reserveActive ? required : 0,
      bank: Math.max(0, finite(game.cookies, 0)),
      shortfall: reserveActive
        ? Math.max(0, required - Math.max(0, finite(game.cookies, 0))) : 0,
      holdBuildings: Boolean(reserveActive && reserveConfig.holdWhenQueueArmed),
      queueAction: queuePlan.action,
      queueOffset: queuePlan.targetOffset,
      towerPlan: clonePlain(towerPlan),
      salePlan: clonePlain(salePlan),
      godzamok: clonePlain(godzamok),
      updatedAt: new Date().toISOString()
    };
    syncBaseComboReserve(reserveActive ? required : 0);
    if (state.comboReserve.holdBuildings && !state.basePausedForTransaction) {
      pauseBasePurchasing('grand-combo-queue-armed');
    }
    return state.comboReserve;
  }

  function recoveryStorageKey(seed) {
    var locationScope = root.location
      ? String(root.location.hostname || '') + String(root.location.pathname || '')
      : 'cookie-clicker';
    return RECOVERY_STORAGE_PREFIX + encodeURIComponent(locationScope) + '.' +
      encodeURIComponent(String(seed || ''));
  }

  function persistRecovery(recovery) {
    recovery = recovery || state.recovery;
    if (!recovery || !recovery.seed || !root.localStorage) return false;
    try {
      var key = recoveryStorageKey(recovery.seed);
      var raw = JSON.stringify(recovery);
      root.localStorage.setItem(key, raw);
      return root.localStorage.getItem(key) === raw;
    } catch (_error) {
      return false;
    }
  }

  function clearPersistedRecovery(seed) {
    if (!seed || !root.localStorage) return false;
    try {
      root.localStorage.removeItem(recoveryStorageKey(seed));
      return root.localStorage.getItem(recoveryStorageKey(seed)) == null;
    } catch (_error) {
      return false;
    }
  }

  function recoveryHasBuildingDebt(game, recovery) {
    return Boolean(recovery && Array.isArray(recovery.buildings) &&
      recovery.buildings.some(function (entry) {
        var building = game.ObjectsById && game.ObjectsById[entry.id];
        return building && finite(building.amount, 0) < finite(entry.targetAmount, 0);
      }));
  }

  function detachRecoveryForDifferentRun(game) {
    if (!state.recovery || String(state.recovery.seed) === String(game && game.seed)) return false;
    var detached = clonePlain(state.recovery);
    state.recovery = null;
    state.pantheonTransaction = null;
    state.comboPhase = 'idle';
    state.comboEndsAt = 0;
    state.comboTrigger = null;
    state.megaComboPlan = null;
    state.heldSecondShimmer = null;
    state.goldenHoldForMegaCombo = false;
    clearComboReserve();
    state.basePausedForTransaction = false;
    state.lockReason = '';
    recordLog('recovery', 'Detached recovery debt from a different save seed', {
      debtSeed: detached && detached.seed,
      currentSeed: game && game.seed
    });
    if (state.running && runIsMutable(game)) original.start();
    return true;
  }

  function loadPersistedRecovery(game) {
    if (!runIsMutable(game)) return state.recovery;
    detachRecoveryForDifferentRun(game);
    if (state.recovery) return state.recovery;
    try {
      var raw = root.localStorage.getItem(recoveryStorageKey(game.seed));
      if (!raw) return null;
      var recovery = JSON.parse(raw);
      if (!recovery || recovery.seed !== game.seed || !Array.isArray(recovery.buildings)) {
        return null;
      }
      var debt = recoveryHasBuildingDebt(game, recovery);
      var pantheonDebt = pantheonRestorationNeeded(game, recovery.pantheonTransaction);
      if (!debt && !pantheonDebt) {
        clearPersistedRecovery(game.seed);
        return null;
      }
      state.recovery = recovery;
      state.pantheonTransaction = recovery.pantheonTransaction || null;
      state.comboPhase = 'recovery';
      pauseBasePurchasing('persisted-recovery-debt');
      recordLog('recovery', 'Loaded persisted building recovery debt', recovery);
      return recovery;
    } catch (_error) {
      return null;
    }
  }

  function sellForGodzamok(game, trigger, prediction) {
    if (!state.config.godzamok.enabled) return { ok: false, reason: 'godzamok-disabled' };
    if (!runIsMutable(game)) return { ok: false, reason: 'run-not-mutable' };
    var clickBuffs = captureBuffs(game);
    var clickWindow = Object.keys(clickBuffs.buffs).map(function (key) { return clickBuffs.buffs[key]; })
      .filter(function (buff) {
        var typeName = normalize(buff.type && buff.type.name);
        return (typeName === 'click frenzy' || typeName === 'dragonflight') && buff.multClick > 1;
      });
    if (!clickWindow.length) return { ok: false, reason: 'no-verified-click-buff' };
    var shortestClickSeconds = Math.min.apply(Math, clickWindow.map(function (buff) {
      return buff.remainingSeconds;
    }));
    if (shortestClickSeconds < state.config.godzamok.minimumClickBuffSeconds) {
      return { ok: false, reason: 'click-window-too-short' };
    }
    var existingDevastation = game.hasBuff && game.hasBuff('Devastation');
    if (existingDevastation && finite(existingDevastation.time, 0) / Math.max(1, finite(game.fps, 30)) < 2) {
      return { ok: false, reason: 'existing-devastation-too-short' };
    }

    if (!(getGodzamokLevel(game) > 0) && !state.config.godzamok.autoSlotTemporarily) {
      return { ok: false, reason: 'godzamok-not-slotted' };
    }
    var prospectiveLevel = prospectiveGodzamokLevel(game);
    var preflightPlan = createGodzamokPlan(game, prospectiveLevel);
    var minimumGain = Math.max(1, finite(state.config.godzamok.minimumPostSaleClickGainRatio, 1.25));
    if (!preflightPlan || preflightPlan.action !== 'sell' || !preflightPlan.sales.length) {
      return { ok: false, reason: preflightPlan && preflightPlan.reason || 'no-safe-sales', plan: preflightPlan };
    }
    if (finite(preflightPlan.estimatedClickMultiplier, 1) < minimumGain) {
      return { ok: false, reason: 'estimated-click-gain-too-small', plan: preflightPlan };
    }

    var pantheonTransaction = preparePantheonTransaction(game);
    var preparedEntries = preflightPlan.sales.map(function (sale) {
      var building = game.ObjectsById && game.ObjectsById[sale.id];
      return {
        id: sale.id,
        name: building && building.name || sale.name,
        sold: 0,
        plannedQuantity: sale.quantity,
        targetAmount: Math.max(0, finite(building && building.amount, sale.amountBefore)),
        expectedRecoveryCost: sale.recoveryCost
      };
    });
    state.recovery = {
      version: 2,
      seed: String(game.seed),
      createdAt: new Date().toISOString(),
      phase: 'prepared',
      buildings: preparedEntries,
      pantheonTransaction: pantheonTransaction,
      attempts: 0
    };
    state.pantheonTransaction = pantheonTransaction;
    if (!persistRecovery()) {
      state.recovery = null;
      state.pantheonTransaction = null;
      return { ok: false, reason: 'recovery-journal-unavailable' };
    }

    var slot = slotGodzamokTemporarily(game, pantheonTransaction);
    if (!slot.ok) {
      var slotRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: slot.reason, slot: slot, rollback: slotRollback };
    }
    var plan = createGodzamokPlan(game);
    if (!plan || plan.action !== 'sell' || !plan.sales.length ||
      finite(plan.estimatedClickMultiplier, 1) < minimumGain) {
      var planRollback = recoverSoldBuildings(game, true);
      return {
        ok: false,
        reason: plan && plan.action === 'sell' ? 'estimated-click-gain-too-small-after-slot' :
          plan && plan.reason || 'no-safe-sales-after-slot',
        plan: plan,
        rollback: planRollback
      };
    }

    state.recovery.buildings = plan.sales.map(function (sale) {
      var building = game.ObjectsById && game.ObjectsById[sale.id];
      return {
        id: sale.id,
        name: building && building.name || sale.name,
        sold: 0,
        plannedQuantity: sale.quantity,
        targetAmount: Math.max(0, finite(building && building.amount, sale.amountBefore)),
        expectedRecoveryCost: sale.recoveryCost
      };
    });
    state.recovery.phase = 'ready-to-sell';
    if (!persistRecovery()) {
      var journalRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: 'recovery-journal-update-failed-before-sales', rollback: journalRollback };
    }

    var beforeClickValue = finite(game.computedMouseCps, 0);
    var saleFailure = null;
    for (var index = 0; index < plan.sales.length; index++) {
      var sale = plan.sales[index];
      var building = game.ObjectsById && game.ObjectsById[sale.id];
      if (!building || typeof building.sell !== 'function') continue;
      var recoveryEntry = state.recovery.buildings.filter(function (entry) {
        return entry.id === sale.id;
      })[0];
      if (!recoveryEntry) continue;
      state.recovery.phase = 'selling';
      state.recovery.currentSaleId = sale.id;
      if (!persistRecovery()) {
        saleFailure = { reason: 'recovery-journal-unavailable-before-sale', sale: sale };
        break;
      }
      var beforeAmount = finite(building.amount, 0);
      try {
        building.sell(sale.quantity);
      } catch (error) {
        saleFailure = { reason: 'building-sale-exception', sale: sale, error: error.message };
      }
      recoveryEntry.targetAmount = Math.max(recoveryEntry.targetAmount, beforeAmount);
      recoveryEntry.sold = Math.max(0,
        Math.floor(recoveryEntry.targetAmount - finite(building.amount, 0)));
      if (!persistRecovery() && !saleFailure) {
        saleFailure = { reason: 'recovery-journal-update-failed-after-sale', sale: sale };
      }
      if (saleFailure) break;
    }
    try {
      game.recalculateGains = 1;
      if (typeof game.CalculateGains === 'function') game.CalculateGains();
    } catch (error) {
      if (!saleFailure) saleFailure = { reason: 'post-sale-recalculation-failed', error: error.message };
    }
    var soldEntries = state.recovery.buildings.filter(function (entry) {
      return finite(entry.sold, 0) > 0;
    });
    if (saleFailure) {
      var saleRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: saleFailure.reason, failure: saleFailure, rollback: saleRollback };
    }
    var afterClickValue = finite(game.computedMouseCps, 0);
    if (!soldEntries.length) {
      var emptyRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: 'no-buildings-sold', rollback: emptyRollback };
    }

    var gainRatio = beforeClickValue > 0 ? afterClickValue / beforeClickValue : Infinity;
    if (gainRatio < state.config.godzamok.minimumPostSaleClickGainRatio) {
      var rollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: 'post-sale-click-gain-too-small', gainRatio: gainRatio, rollback: rollback };
    }
    var devastation = game.hasBuff && game.hasBuff('Devastation');
    var devastationSeconds = devastation
      ? finite(devastation.time, 0) / Math.max(1, finite(game.fps, 30)) : 0;
    var burstSeconds = Math.max(0, Math.min(
      shortestClickSeconds,
      devastationSeconds || 10
    ) - state.config.godzamok.clickTailSafetySeconds);
    if (!(burstSeconds > 0)) {
      var windowRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: 'verified-click-window-ended', rollback: windowRollback };
    }
    state.recovery.phase = 'burst';
    delete state.recovery.currentSaleId;
    if (!persistRecovery()) {
      var burstRollback = recoverSoldBuildings(game, true);
      return { ok: false, reason: 'recovery-journal-update-failed-before-burst', rollback: burstRollback };
    }
    state.comboPhase = 'godzamok-clicking';
    state.comboStartedAt = nowMs();
    state.comboEndsAt = nowMs() + burstSeconds * 1000;
    state.comboTrigger = {
      activeBuff: trigger && trigger.name,
      predicted: prediction && prediction.name,
      sold: soldEntries.reduce(function (sum, entry) { return sum + entry.sold; }, 0),
      clickGainRatio: gainRatio
    };
    recordLog('combo', 'Godzamok sale verified; click burst active', state.comboTrigger);
    return {
      ok: true,
      reason: 'godzamok-click-burst-active',
      plan: plan,
      sold: soldEntries,
      gainRatio: gainRatio,
      burstSeconds: burstSeconds
    };
  }

  function rebuildRecoveryBuildingsOnly(game, phase) {
    if (!state.recovery) return { ok: true, reason: 'nothing-to-rebuild' };
    if (!runIsMutable(game)) return { ok: false, reason: 'run-not-mutable' };
    var previousMode = game.buyMode;
    var remaining = [];
    try {
      game.buyMode = 1;
      (state.recovery.buildings || []).forEach(function (entry) {
        var building = game.ObjectsById && game.ObjectsById[entry.id];
        if (!building || typeof building.buy !== 'function') {
          remaining.push(entry);
          return;
        }
        var needed = Math.max(0, Math.floor(
          finite(entry.targetAmount, 0) - finite(building.amount, 0)));
        if (needed > 0) {
          try { building.buy(needed); } catch (error) { entry.lastError = error.message; }
        }
        var stillNeeded = Math.max(0, Math.floor(
          finite(entry.targetAmount, 0) - finite(building.amount, 0)));
        entry.sold = stillNeeded;
        if (stillNeeded > 0) remaining.push(entry);
      });
    } finally {
      game.buyMode = previousMode;
    }
    try {
      game.recalculateGains = 1;
      if (typeof game.CalculateGains === 'function') game.CalculateGains();
    } catch (_error) {}
    state.recovery.phase = remaining.length ? 'recovery' : (phase || 'rebuilt-before-pop');
    var saved = persistRecovery();
    return {
      ok: remaining.length === 0 && saved,
      reason: remaining.length ? 'recovery-pending' :
        (saved ? 'buildings-rebuilt-journal-retained' : 'rebuilt-journal-unavailable'),
      remaining: clonePlain(remaining)
    };
  }

  function recoverSoldBuildings(game, immediate) {
    if (!state.recovery) return { ok: true, reason: 'nothing-to-recover' };
    if (!runIsMutable(game)) return { ok: false, reason: 'run-not-mutable' };
    if (String(state.recovery.seed) !== String(game.seed)) {
      detachRecoveryForDifferentRun(game);
      return { ok: false, reason: 'recovery-save-seed-mismatch' };
    }
    state.comboPhase = 'recovery';
    state.recovery.attempts = finite(state.recovery.attempts, 0) + 1;
    state.recovery.phase = 'recovery';
    var pantheon = { ok: true, reason: 'nothing-to-restore' };
    if (state.recovery.pantheonTransaction && !state.recovery.pantheonTransaction.restored) {
      pantheon = restorePantheonTransaction(game, state.recovery.pantheonTransaction);
    }
    var previousMode = game.buyMode;
    var remaining = [];
    try {
      game.buyMode = 1;
      for (var index = 0; index < state.recovery.buildings.length; index++) {
        var entry = state.recovery.buildings[index];
        var building = game.ObjectsById && game.ObjectsById[entry.id];
        if (!building || typeof building.buy !== 'function') {
          remaining.push(entry);
          continue;
        }
        var needed = Math.max(0, Math.floor(finite(entry.targetAmount, 0) - finite(building.amount, 0)));
        if (needed > 0) {
          try { building.buy(needed); } catch (error) { entry.lastError = error.message; }
        }
        var stillNeeded = Math.max(0, Math.floor(finite(entry.targetAmount, 0) - finite(building.amount, 0)));
        if (stillNeeded > 0) {
          entry.sold = stillNeeded;
          remaining.push(entry);
        }
      }
    } finally {
      game.buyMode = previousMode;
    }
    state.recovery.buildings = remaining;
    if (!remaining.length && pantheon.ok) {
      var completed = clonePlain(state.recovery);
      var completedSeed = state.recovery.seed;
      state.recovery = null;
      state.pantheonTransaction = null;
      state.megaComboPlan = null;
      neutralizeHeldSecondShimmer();
      state.heldSecondShimmer = null;
      state.goldenHoldForMegaCombo = false;
      state.comboPhase = 'idle';
      state.comboEndsAt = 0;
      state.comboTrigger = null;
      clearPersistedRecovery(completedSeed);
      clearComboReserve();
      if (completed && completed.kind === 'mega-combo') {
        state.lastMegaComboResult = deepMerge({}, state.lastMegaComboResult || {}, {
          recovered: true,
          recoveryCompletedAt: new Date().toISOString()
        });
      }
      resumeBasePurchasing();
      recordLog('recovery', 'Godzamok buildings and Pantheon restored', completed);
      return { ok: true, reason: 'recovery-complete', recovered: completed };
    }
    var journalSaved = persistRecovery();
    if (immediate) recordLog('recovery', 'Immediate recovery remains incomplete', { remaining: remaining, pantheon: pantheon });
    return {
      ok: false,
      reason: journalSaved ? 'recovery-pending' : 'recovery-pending-journal-unavailable',
      remaining: clonePlain(remaining),
      pantheon: pantheon
    };
  }

  function predictionsMatchForExecution(planned, fresh) {
    if (!planned || !fresh) return false;
    return String(planned.seedKey || '') === String(fresh.seedKey || '') &&
      normalize(planned.effect) === normalize(fresh.effect) &&
      Boolean(planned.backfire) === Boolean(fresh.backfire);
  }

  function castFtHoFSpawnOnly(game, plannedPrediction) {
    var context = getWizardContext(game);
    var fresh = refreshPrediction(true);
    if (!context.minigame || !context.spell) return { ok: false, reason: 'grimoire-not-ready' };
    if (!runIsMutable(game)) return { ok: false, reason: 'run-became-non-mutable-before-cast' };
    if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) {
      return { ok: false, reason: 'prediction-source-not-verified', details: state.runtimeAlgorithmCheck };
    }
    if (!fresh || plannedPrediction && !predictionsMatchForExecution(plannedPrediction, fresh)) {
      return { ok: false, reason: 'prediction-changed-before-cast', details: {
        planned: clonePlain(plannedPrediction), fresh: clonePlain(fresh)
      } };
    }
    var liveCost = finite(context.minigame.getSpellCost(context.spell), Infinity);
    if (finite(context.minigame.magic, 0) < liveCost) {
      return { ok: false, reason: 'insufficient-magic', details: {
        magic: finite(context.minigame.magic, 0), cost: liveCost
      } };
    }
    if (state.config.fthof.requireNoShimmersBeforeCast && countGoldenShimmers(game) > 0) {
      return { ok: false, reason: 'golden-shimmer-still-on-screen' };
    }
    if (state.config.fthof.openGrimoire && context.tower &&
      typeof context.tower.switchMinigame === 'function') context.tower.switchMinigame(1);

    var beforeSpellCount = finite(context.minigame.spellsCastTotal, -1);
    var beforeBuffKeys = Object.keys(game.buffs || {});
    var beforeIds = {};
    (game.shimmers || []).forEach(function (shimmer, index) {
      beforeIds[shimmerId(shimmer, index)] = true;
    });
    var castReturn;
    var castError = null;
    try { castReturn = context.minigame.castSpell(context.spell); }
    catch (error) { castError = error; }
    var newShimmer = null;
    (game.shimmers || []).some(function (shimmer, index) {
      if (!beforeIds[shimmerId(shimmer, index)] && normalize(shimmer.type) === 'golden') {
        newShimmer = shimmer;
        return true;
      }
      return false;
    });
    var afterSpellCount = finite(context.minigame.spellsCastTotal, -1);
    var committed = afterSpellCount === beforeSpellCount + 1 || Boolean(newShimmer);
    var castRecord = {
      ok: false,
      prediction: fresh,
      shimmer: newShimmer,
      shimmerId: newShimmer ? shimmerId(newShimmer,
        (game.shimmers || []).indexOf(newShimmer)) : null,
      beforeBuffKeys: beforeBuffKeys,
      beforeSpellCount: beforeSpellCount,
      afterSpellCount: afterSpellCount,
      magicCost: liveCost,
      committed: committed
    };
    if (castError) {
      castRecord.reason = committed ? 'fthof-cast-exception-after-commit' : 'fthof-cast-exception';
      castRecord.details = { message: castError.message };
      return castRecord;
    }
    if (castReturn === false && !committed) {
      return { ok: false, reason: 'game-rejected-fthof-cast' };
    }
    if (!newShimmer) {
      castRecord.reason = 'spawned-fthof-shimmer-not-found';
      castRecord.details = { beforeSpellCount: beforeSpellCount, afterSpellCount: afterSpellCount };
      return castRecord;
    }
    if (afterSpellCount !== beforeSpellCount + 1) {
      castRecord.reason = 'spell-count-did-not-advance';
      castRecord.details = { before: beforeSpellCount, after: afterSpellCount };
      return castRecord;
    }
    if (!forceMatchesPrediction(newShimmer.force, fresh)) {
      castRecord.reason = 'spawned-shimmer-force-mismatch';
      castRecord.details = { expected: fresh.effect, actual: newShimmer.force };
      return castRecord;
    }
    castRecord.ok = true;
    castRecord.reason = 'fthof-shimmer-spawned';
    return castRecord;
  }

  function popSpawnedFtHoF(game, castRecord) {
    if (!castRecord || !castRecord.ok || !castRecord.shimmer) {
      return { ok: false, reason: 'missing-held-fthof-shimmer' };
    }
    var shimmer = castRecord.shimmer;
    if (finite(shimmer.life, 1) <= 0 || typeof shimmer.pop !== 'function') {
      return { ok: false, reason: 'held-fthof-shimmer-expired' };
    }
    if (!forceMatchesPrediction(shimmer.force, castRecord.prediction)) {
      return { ok: false, reason: 'held-shimmer-force-changed' };
    }
    shimmer.pop();
    if (!verifyPredictedBuff(game, castRecord.prediction, castRecord.beforeBuffKeys || [])) {
      return { ok: false, reason: 'predicted-buff-not-observed',
        prediction: clonePlain(castRecord.prediction) };
    }
    var addedBuffKeys = Object.keys(game.buffs || {}).filter(function (key) {
      return (castRecord.beforeBuffKeys || []).indexOf(key) === -1;
    });
    return {
      ok: true,
      reason: 'fthof-shimmer-popped-and-verified',
      prediction: clonePlain(castRecord.prediction),
      addedBuffKeys: addedBuffKeys
    };
  }

  function castPredictedFtHoF(game, plannedPrediction, trigger, manual) {
    if (!runIsMutable(game)) return { ok: false, reason: 'run-not-mutable' };
    try {
      return withCriticalLock('casting-fthof', function () {
      pauseBasePurchasing('casting-fthof');
      var context = getWizardContext(game);
      var fresh = refreshPrediction(true);
      var freshTrigger = getComplementaryTrigger(game, fresh);
      var fail = function (reason, details, committed) {
        state.comboPhase = 'idle';
        if (committed) {
          state.lastPredictionAt = 0;
          state.comboBlockUntil = nowMs() + Math.max(5000,
            finite((freshTrigger || trigger || {}).remainingSeconds, 0) * 1000);
        }
        if (!state.recovery) resumeBasePurchasing();
        var result = { ok: false, reason: reason, details: details || null };
        state.lastComboResult = result;
        recordLog('combo', 'FtHoF transaction blocked: ' + reason, details);
        return result;
      };

      if (!context.minigame || !context.spell) return fail('grimoire-not-ready');
      if (!runIsMutable(game)) return fail('run-became-non-mutable-before-cast');
      if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) {
        return fail('prediction-source-not-verified', state.runtimeAlgorithmCheck);
      }
      if (!fresh || !predictionIsPositiveCombo(fresh)) return fail('prediction-not-combo-positive', fresh);
      if (!manual && !freshTrigger) return fail('complementary-buff-ended');
      if (plannedPrediction && fresh.cacheKey !== plannedPrediction.cacheKey) {
        return fail('prediction-changed-before-cast', { planned: plannedPrediction, fresh: fresh });
      }
      if (finite(context.minigame.magic, 0) < finite(context.minigame.getSpellCost(context.spell), Infinity)) {
        return fail('insufficient-magic');
      }
      if (state.config.fthof.requireNoShimmersBeforeCast && countGoldenShimmers(game) > 0) {
        return fail('golden-shimmer-still-on-screen');
      }
      if (state.config.fthof.openGrimoire && context.tower && typeof context.tower.switchMinigame === 'function') {
        context.tower.switchMinigame(1);
      }

      var beforeSpellCount = finite(context.minigame.spellsCastTotal, -1);
      var beforeBuffKeys = Object.keys(game.buffs || {});
      var beforeIds = {};
      (game.shimmers || []).forEach(function (shimmer, index) { beforeIds[shimmerId(shimmer, index)] = true; });
      state.comboPhase = 'casting-fthof';
      var castOk = context.minigame.castSpell(context.spell);
      var newShimmer = null;
      (game.shimmers || []).some(function (shimmer, index) {
        if (!beforeIds[shimmerId(shimmer, index)] && normalize(shimmer.type) === 'golden') {
          newShimmer = shimmer;
          return true;
        }
        return false;
      });
      var committedSpellCount = finite(context.minigame.spellsCastTotal, -1);
      var castCommitted = committedSpellCount === beforeSpellCount + 1 || Boolean(newShimmer);
      if (castOk === false && !castCommitted) return fail('game-rejected-fthof-cast');
      if (!newShimmer) return fail('spawned-fthof-shimmer-not-found', {
        castReturn: castOk,
        beforeSpellCount: beforeSpellCount,
        afterSpellCount: committedSpellCount
      }, castCommitted);
      if (!forceMatchesPrediction(newShimmer.force, fresh)) {
        return fail('spawned-shimmer-force-mismatch', { expected: fresh.effect, actual: newShimmer.force }, true);
      }
      if (!state.config.fthof.clickSpawnedShimmer || typeof newShimmer.pop !== 'function') {
        return fail('spawned-shimmer-click-disabled', null, true);
      }
      newShimmer.pop();
      var afterSpellCount = finite(context.minigame.spellsCastTotal, -1);
      if (afterSpellCount !== beforeSpellCount + 1) {
        return fail('spell-count-did-not-advance', { before: beforeSpellCount, after: afterSpellCount }, true);
      }
      if (!verifyPredictedBuff(game, fresh, beforeBuffKeys)) {
        return fail('predicted-buff-not-observed', fresh, true);
      }

      state.lastPredictionAt = 0;
      var comboKey = fresh.seedKey + '|' + String((freshTrigger || trigger || {}).key || 'manual');
      state.lastComboKey = comboKey;
      state.comboTrigger = {
        activeBuff: (freshTrigger || trigger || {}).name || null,
        activeBuffType: (freshTrigger || trigger || {}).typeName || null,
        predicted: fresh.name,
        seedKey: fresh.seedKey
      };
      state.comboPhase = 'buff-combo-active';
      state.comboStartedAt = nowMs();
      state.lastComboResult = {
        ok: true,
        reason: 'fthof-combo-created',
        trigger: clonePlain(state.comboTrigger),
        prediction: clonePlain(fresh)
      };
      recordLog('combo', 'FtHoF complementary buff verified', state.comboTrigger);

      var godzamok = sellForGodzamok(game, freshTrigger || trigger, fresh);
      state.lastComboResult.godzamok = clonePlain(godzamok);
      if (!godzamok.ok) {
        state.comboPhase = 'idle';
        state.comboEndsAt = 0;
        if (!state.recovery) resumeBasePurchasing();
      }
        return clonePlain(state.lastComboResult);
      });
    } catch (error) {
      state.comboBlockUntil = nowMs() + 5000;
      state.lastPredictionAt = 0;
      state.lastComboResult = {
        ok: false,
        reason: 'fthof-transaction-exception',
        details: { message: error && error.message ? error.message : String(error) }
      };
      if (state.recovery) {
        state.comboPhase = 'recovery';
        try { pauseBasePurchasing('fthof-exception-recovery'); } catch (_pauseError) {}
      } else {
        state.comboPhase = 'idle';
        state.comboEndsAt = 0;
        state.comboTrigger = null;
        try {
          if (state.basePausedForTransaction) resumeBasePurchasing();
          else if (state.running) original.start();
        } catch (_resumeError) {}
      }
      recordLog('error', 'FtHoF transaction failed safely', state.lastComboResult.details);
      return clonePlain(state.lastComboResult);
    }
  }

  function maybeStartAutomaticCombo(game) {
    if (!state.config.fthof.enabled || !state.config.fthof.autoCast || state.criticalLock ||
      state.recovery || state.comboPhase !== 'idle' || !runIsMutable(game)) return null;
    if (nowMs() < state.comboBlockUntil) return null;
    var prediction = refreshPrediction(false);
    if (!prediction || !predictionIsPositiveCombo(prediction)) return null;
    if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) return null;
    var trigger = getComplementaryTrigger(game, prediction);
    if (!trigger) return null;
    var comboKey = prediction.seedKey + '|' + trigger.key;
    if (comboKey === state.lastComboKey) return null;
    return castPredictedFtHoF(game, prediction, trigger, false);
  }

  function getGrandComboTrigger(game, prediction) {
    if (!prediction || prediction.comboEligible !== true) return null;
    return Core.findComplementaryBuff(
      comboTriggerBuffs(game),
      prediction,
      Math.max(0, finite(state.config.fthof.minimumBuffSeconds, 3))
    );
  }

  function megaComboBuffRemaining(game, plan) {
    if (!plan || !Array.isArray(plan.longBuffKeys) || !plan.longBuffKeys.length) return 0;
    var fps = Math.max(1, finite(game && game.fps, 30));
    var remaining = plan.longBuffKeys.map(function (key) {
      var buff = game.buffs && game.buffs[key];
      return buff ? finite(buff.time, 0) / fps : 0;
    });
    return remaining.length ? Math.min.apply(Math, remaining) : 0;
  }

  function clearMegaCombo(reason, details) {
    var prior = state.megaComboPlan;
    neutralizeHeldSecondShimmer();
    state.megaComboPlan = null;
    state.heldSecondShimmer = null;
    state.goldenHoldForMegaCombo = false;
    state.comboPhase = 'idle';
    state.comboEndsAt = 0;
    state.comboTrigger = null;
    state.comboBlockUntil = nowMs() + 5000;
    state.lastPredictionAt = 0;
    clearComboReserve();
    state.lastMegaComboResult = {
      ok: false,
      reason: reason || 'mega-combo-cleared',
      details: clonePlain(details || null),
      plan: clonePlain(prior)
    };
    if (!state.recovery) resumeBasePurchasing();
    recordLog('combo', 'Mega combo stopped: ' + state.lastMegaComboResult.reason,
      state.lastMegaComboResult.details);
    return clonePlain(state.lastMegaComboResult);
  }

  function maybeStartMegaCombo(game) {
    var config = dualCastConfig();
    var queuePlan = state.queuePlan;
    if (!state.config.fthof.enabled || !state.config.fthof.autoCast ||
      !state.config.godzamok.enabled || !config.enabled || state.criticalLock ||
      state.recovery || state.megaComboPlan ||
      state.comboPhase !== 'idle' || !runIsMutable(game)) return null;
    if (nowMs() < state.comboBlockUntil) return null;
    if (!queuePlan || queuePlan.action !== 'hold' || !queuePlan.first || !queuePlan.second) return null;
    if (!state.comboReserve || !state.comboReserve.ready) return null;
    if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) return null;
    var trigger = getGrandComboTrigger(game, queuePlan.first);
    if (!trigger) return null;
    var context = getWizardContext(game);
    var liveFirstCost = Infinity;
    try { liveFirstCost = finite(context.minigame.getSpellCost(context.spell), Infinity); }
    catch (_costError) { liveFirstCost = Infinity; }
    if (!context.minigame || !context.spell || finite(context.minigame.magic, 0) < liveFirstCost) {
      return null;
    }
    var firstFeasibility = Core.planWizardTowerDualCast({
      wizardTowerCount: Math.max(0, Math.floor(finite(context.tower && context.tower.amount, 0))),
      wizardTowerLevel: Math.max(1, Math.floor(finite(context.tower && context.tower.level, 1))),
      currentMagic: Math.max(0, finite(context.minigame.magic, 0)),
      firstCastCost: Math.max(0, liveFirstCost),
      supremeIntellectAuraMult: typeof game.auraMult === 'function'
        ? Math.max(0, finite(game.auraMult('Supreme Intellect'), 0)) : 0
    }, {
      minKeep: Math.max(1, Math.floor(finite(config.minWizardTowers, 1))),
      maxSellQuantity: Math.max(0, Math.floor(finite(config.maxWizardTowersSold, 1000)))
    });
    if (!firstFeasibility || !firstFeasibility.possible) {
      state.comboReserve.ready = false;
      state.comboReserve.reason = 'waiting-for-dual-cast-magic';
      state.comboReserve.liveTowerPlan = clonePlain(firstFeasibility);
      return null;
    }
    var frozenEmergency = state.comboReserve.salePlan
      ? Math.max(0, finite(state.comboReserve.salePlan.emergencyReserve, 0)) : 0;
    var firstFeasibilitySales = createGrandComboSalePlan(game, firstFeasibility,
      state.comboReserve.godzamok && state.comboReserve.godzamok.level, frozenEmergency);
    var firstSaleReady = Boolean(firstFeasibilitySales &&
      firstFeasibilitySales.action === 'sell' && firstFeasibilitySales.funded &&
      combinedSaleTargetSatisfied(firstFeasibilitySales) && firstFeasibilitySales.sales.length &&
      finite(firstFeasibilitySales.estimatedClickMultiplier, 1) >= Math.max(1,
        finite(state.config.godzamok.minimumPostSaleClickGainRatio, 1.25)));
    state.comboReserve.towerPlan = clonePlain(firstFeasibility);
    state.comboReserve.salePlan = clonePlain(firstFeasibilitySales);
    state.comboReserve.requiredPreSaleBank = firstFeasibilitySales
      ? Math.max(0, finite(firstFeasibilitySales.requiredPreSaleBank, 0)) : 0;
    state.comboReserve.bank = Math.max(0, finite(game.cookies, 0));
    state.comboReserve.shortfall = Math.max(0,
      state.comboReserve.requiredPreSaleBank - state.comboReserve.bank);
    state.comboReserve.ready = firstSaleReady;
    state.comboReserve.reason = firstSaleReady ? 'grand-combo-funded-and-cast-feasible' :
      (firstFeasibilitySales && firstFeasibilitySales.reason || 'first-cast-dual-cast-not-funded');
    syncBaseComboReserve(state.comboReserve.requiredPreSaleBank);
    if (!firstSaleReady) return null;

    try {
      return withCriticalLock('mega-combo-first-cast', function () {
        pauseBasePurchasing('mega-combo-first-cast');
        var firstCast = castFtHoFSpawnOnly(game, queuePlan.first);
        if (!firstCast.ok) {
          if (firstCast.shimmer) state.heldSecondShimmer = firstCast;
          return clearMegaCombo(firstCast.reason, firstCast);
        }
        var firstPop = popSpawnedFtHoF(game, firstCast);
        if (!firstPop.ok) {
          state.heldSecondShimmer = firstCast;
          return clearMegaCombo(firstPop.reason, firstPop);
        }
        state.lastPredictionAt = 0;
        var secondFresh = refreshPrediction(true);
        if (!predictionsMatchForExecution(queuePlan.second, secondFresh)) {
          return clearMegaCombo('second-prediction-changed-after-first-cast', {
            planned: queuePlan.second, fresh: secondFresh
          });
        }
        var longBuffKeys = [trigger.key].concat(firstPop.addedBuffKeys || []).filter(function (key, index, values) {
          return key && values.indexOf(key) === index;
        });
        state.megaComboPlan = {
          id: 'mega-' + nowMs() + '-' + firstCast.beforeSpellCount,
          phase: 'waiting-tail',
          seed: String(game.seed),
          startedAt: nowMs(),
          first: clonePlain(firstCast.prediction),
          second: clonePlain(secondFresh),
          expectedSecondSpellCount: firstCast.afterSpellCount,
          trigger: clonePlain(trigger),
          longBuffKeys: longBuffKeys,
          tailLeadSeconds: Math.max(1, finite(config.tailLeadSeconds, 11.5)),
          reserve: clonePlain(state.comboReserve)
        };
        state.comboPhase = 'dualcast-waiting-tail';
        state.comboTrigger = {
          activeBuff: trigger.name,
          activeBuffType: trigger.typeName,
          predicted: firstCast.prediction.name + ' → ' + secondFresh.name,
          seedKey: firstCast.prediction.seedKey
        };
        state.goldenHoldForMegaCombo = true;
        state.lastMegaComboResult = {
          ok: true,
          reason: 'mega-combo-first-cast-verified',
          plan: clonePlain(state.megaComboPlan)
        };
        recordLog('combo', 'Mega combo armed; waiting for the long-buff tail', state.megaComboPlan);
        return clonePlain(state.lastMegaComboResult);
      });
    } catch (error) {
      return clearMegaCombo('mega-combo-first-cast-exception', { message: error.message });
    }
  }

  function maybeRunMegaComboTail(game) {
    var plan = state.megaComboPlan;
    if (!plan || state.comboPhase !== 'dualcast-waiting-tail' || state.recovery) return null;
    if (!state.config.fthof.enabled || !state.config.fthof.autoCast ||
      !dualCastConfig().enabled || !state.config.godzamok.enabled) {
      return clearMegaCombo('mega-combo-disabled-while-waiting');
    }
    if (String(plan.seed) !== String(game.seed)) return clearMegaCombo('mega-combo-save-seed-changed');
    var remaining = megaComboBuffRemaining(game, plan);
    plan.longBuffRemainingSeconds = remaining;
    var minimum = Math.max(1, finite(dualCastConfig().minimumOverlapSeconds, 4));
    if (remaining < minimum) return clearMegaCombo('mega-combo-long-buff-ended', { remaining: remaining });
    if (remaining > Math.max(minimum, finite(plan.tailLeadSeconds, 11.5))) return null;
    return executeMegaComboTail(game, plan);
  }

  function neutralizeHeldSecondShimmer() {
    var record = state.heldSecondShimmer;
    var shimmer = record && record.shimmer;
    if (!shimmer) return;
    try {
      if (typeof shimmer.die === 'function') shimmer.die();
      else shimmer.life = 0;
    } catch (_error) {
      try { shimmer.life = 0; } catch (_ignored) {}
    }
  }

  function failMegaCombo(game, reason, details) {
    neutralizeHeldSecondShimmer();
    var rollback = null;
    if (state.recovery && runIsMutable(game)) {
      try { rollback = recoverSoldBuildings(game, true); }
      catch (error) {
        rollback = { ok: false, reason: 'mega-combo-rollback-exception', error: error.message };
      }
    }
    state.megaComboPlan = null;
    state.heldSecondShimmer = null;
    state.goldenHoldForMegaCombo = false;
    state.comboEndsAt = 0;
    state.comboTrigger = null;
    state.comboBlockUntil = nowMs() + 5000;
    clearComboReserve();
    if (state.recovery) {
      state.comboPhase = 'recovery';
      pauseBasePurchasing('mega-combo-recovery-pending');
    } else {
      state.comboPhase = 'idle';
      resumeBasePurchasing();
    }
    state.lastMegaComboResult = {
      ok: false,
      reason: reason || 'mega-combo-failed',
      details: clonePlain(details || null),
      rollback: clonePlain(rollback)
    };
    recordLog('combo', 'Mega combo failed safely: ' + state.lastMegaComboResult.reason,
      state.lastMegaComboResult);
    return clonePlain(state.lastMegaComboResult);
  }

  function exactLiveBuybackCost(game, recovery) {
    var total = 0;
    var rows = [];
    (recovery && recovery.buildings || []).forEach(function (entry) {
      var building = game.ObjectsById && game.ObjectsById[entry.id];
      var needed = Math.max(0, Math.floor(
        finite(entry.targetAmount, 0) - finite(building && building.amount, 0)));
      var cost = Infinity;
      if (building && typeof building.getSumPrice === 'function') {
        try {
          cost = Math.max(0, finite(building.getSumPrice(needed), Infinity)) + needed;
        }
        catch (_error) { cost = Infinity; }
      }
      rows.push({ id: entry.id, name: entry.name, quantity: needed, cost: cost });
      total += cost;
    });
    return { total: total, rows: rows };
  }

  function executeMegaComboTail(game, armedPlan) {
    try {
      return withCriticalLock('mega-combo-tail', function () {
        pauseBasePurchasing('mega-combo-tail');
        if (!runIsMutable(game)) return failMegaCombo(game, 'run-not-mutable-at-tail');
        if (!armedPlan || armedPlan !== state.megaComboPlan ||
          String(armedPlan.seed) !== String(game.seed)) {
          return failMegaCombo(game, 'mega-combo-plan-changed-at-tail');
        }
        var remaining = megaComboBuffRemaining(game, armedPlan);
        var minimumOverlap = Math.max(1, finite(dualCastConfig().minimumOverlapSeconds, 4));
        if (remaining < minimumOverlap) {
          return failMegaCombo(game, 'mega-combo-long-buff-too-short-at-tail', { remaining: remaining });
        }
        if (countGoldenShimmers(game) > 0) {
          return failMegaCombo(game, 'golden-shimmer-present-at-tail');
        }
        var context = getWizardContext(game);
        if (!context.minigame || !context.spell) {
          return failMegaCombo(game, 'grimoire-not-ready-at-tail');
        }
        if (finite(context.minigame.spellsCastTotal, -1) !==
          finite(armedPlan.expectedSecondSpellCount, -2)) {
          return failMegaCombo(game, 'spell-count-changed-before-second-cast');
        }
        var freshSecond = refreshPrediction(true);
        if (!predictionsMatchForExecution(armedPlan.second, freshSecond)) {
          return failMegaCombo(game, 'second-prediction-changed-at-tail', {
            planned: armedPlan.second, fresh: freshSecond
          });
        }
        var godzamok = godzamokPreflight(game);
        if (!godzamok.ok) return failMegaCombo(game, godzamok.reason, godzamok);
        if (game.hasBuff && game.hasBuff('Devastation')) {
          return failMegaCombo(game, 'existing-devastation-would-not-refresh');
        }

        var towerPlan = wizardTowerDualCastPlan(game, false);
        if (!towerPlan || !towerPlan.possible) {
          return failMegaCombo(game, towerPlan && towerPlan.reason ||
            'wizard-tower-dual-cast-unavailable-at-tail', towerPlan);
        }
        var frozenEmergency = armedPlan.reserve && armedPlan.reserve.salePlan
          ? Math.max(0, finite(armedPlan.reserve.salePlan.emergencyReserve, 0)) : 0;
        var preflightSales = createGrandComboSalePlan(game, towerPlan, godzamok.level,
          frozenEmergency);
        var minimumGain = Math.max(1, finite(
          state.config.godzamok.minimumPostSaleClickGainRatio, 1.25));
        if (!preflightSales || preflightSales.action !== 'sell' || !preflightSales.funded ||
          !combinedSaleTargetSatisfied(preflightSales) || !preflightSales.sales.length) {
          return failMegaCombo(game, preflightSales && preflightSales.reason ||
            'grand-combo-sales-unavailable-at-tail', preflightSales);
        }
        if (finite(preflightSales.estimatedClickMultiplier, 1) < minimumGain) {
          return failMegaCombo(game, 'grand-combo-click-gain-too-small', preflightSales);
        }
        if (finite(game.BuildingsOwned, 0) - finite(preflightSales.totalQuantity, 0) < 10) {
          return failMegaCombo(game, 'building-special-pool-would-change-after-sales');
        }

        var pantheonTransaction = preparePantheonTransaction(game);
        state.recovery = {
          version: 3,
          kind: 'mega-combo',
          seed: String(game.seed),
          createdAt: new Date().toISOString(),
          phase: 'prepared',
          buildingsOwnedBefore: finite(game.BuildingsOwned, 0),
          bankBefore: Math.max(0, finite(game.cookies, 0)),
          spellCountBeforeSecond: finite(context.minigame.spellsCastTotal, 0),
          expectedSecondPrediction: clonePlain(freshSecond),
          emergencyReserve: frozenEmergency,
          buildings: preflightSales.sales.map(function (sale) {
            var building = game.ObjectsById && game.ObjectsById[sale.id];
            return {
              id: sale.id,
              name: building && building.name || sale.name,
              sold: 0,
              plannedQuantity: sale.quantity,
              targetAmount: Math.max(0, finite(building && building.amount, sale.amountBefore)),
              expectedGrossBuyback: sale.grossBuyback,
              expectedRefund: sale.guaranteedRefund,
              mandatory: Boolean(sale.mandatory)
            };
          }),
          pantheonTransaction: pantheonTransaction,
          attempts: 0
        };
        state.pantheonTransaction = pantheonTransaction;
        if (!persistRecovery()) {
          state.recovery = null;
          state.pantheonTransaction = null;
          return failMegaCombo(game, 'recovery-journal-unavailable-before-mega-sales');
        }

        var slot = slotGodzamokTemporarily(game, pantheonTransaction);
        if (!slot.ok) return failMegaCombo(game, slot.reason, slot);
        var actualLevel = getGodzamokLevel(game);
        if (!(actualLevel > 0)) return failMegaCombo(game, 'godzamok-not-active-after-slot');

        towerPlan = wizardTowerDualCastPlan(game, false);
        var salesPlan = towerPlan && towerPlan.possible
          ? createGrandComboSalePlan(game, towerPlan, actualLevel, frozenEmergency) : null;
        if (!towerPlan || !towerPlan.possible || !salesPlan ||
          salesPlan.action !== 'sell' || !salesPlan.funded ||
          !combinedSaleTargetSatisfied(salesPlan) ||
          !salesPlan.sales.length || finite(salesPlan.estimatedClickMultiplier, 1) < minimumGain) {
          return failMegaCombo(game, salesPlan && salesPlan.reason ||
            towerPlan && towerPlan.reason || 'grand-combo-replan-failed-after-slot', {
            towerPlan: towerPlan, salePlan: salesPlan
          });
        }
        if (finite(game.BuildingsOwned, 0) - finite(salesPlan.totalQuantity, 0) < 10) {
          return failMegaCombo(game, 'building-special-pool-would-change-after-replan');
        }

        state.recovery.buildings = salesPlan.sales.map(function (sale) {
          var building = game.ObjectsById && game.ObjectsById[sale.id];
          return {
            id: sale.id,
            name: building && building.name || sale.name,
            sold: 0,
            plannedQuantity: sale.quantity,
            targetAmount: Math.max(0, finite(building && building.amount, sale.amountBefore)),
            expectedGrossBuyback: sale.grossBuyback,
            expectedRefund: sale.guaranteedRefund,
            mandatory: Boolean(sale.mandatory)
          };
        });
        state.recovery.phase = 'ready-to-sell';
        if (!persistRecovery()) {
          return failMegaCombo(game, 'recovery-journal-update-failed-before-mega-sales');
        }

        var saleFailure = null;
        for (var saleIndex = 0; saleIndex < salesPlan.sales.length; saleIndex++) {
          var sale = salesPlan.sales[saleIndex];
          var building = game.ObjectsById && game.ObjectsById[sale.id];
          var entry = state.recovery.buildings[saleIndex];
          if (!building || typeof building.sell !== 'function') {
            saleFailure = { reason: 'mega-sale-building-unavailable', sale: sale };
            break;
          }
          state.recovery.phase = 'selling';
          state.recovery.currentSaleId = sale.id;
          if (!persistRecovery()) {
            saleFailure = { reason: 'recovery-journal-unavailable-before-mega-sale', sale: sale };
            break;
          }
          var beforeAmount = Math.max(0, Math.floor(finite(building.amount, 0)));
          try { building.sell(sale.quantity); }
          catch (error) {
            saleFailure = { reason: 'mega-building-sale-exception', sale: sale, error: error.message };
          }
          var actualSold = Math.max(0, beforeAmount - Math.floor(finite(building.amount, 0)));
          entry.targetAmount = Math.max(entry.targetAmount, beforeAmount);
          entry.sold = actualSold;
          if (actualSold !== sale.quantity && !saleFailure) {
            saleFailure = {
              reason: 'mega-building-sale-quantity-mismatch', sale: sale,
              expected: sale.quantity, actual: actualSold
            };
          }
          if (!persistRecovery() && !saleFailure) {
            saleFailure = { reason: 'recovery-journal-update-failed-after-mega-sale', sale: sale };
          }
          if (saleFailure) break;
        }
        delete state.recovery.currentSaleId;
        if (saleFailure) return failMegaCombo(game, saleFailure.reason, saleFailure);

        state.recovery.phase = 'sold-awaiting-magic-recompute';
        if (!persistRecovery()) {
          return failMegaCombo(game, 'recovery-journal-update-failed-after-all-sales');
        }
        try {
          game.recalculateGains = 1;
          if (typeof game.CalculateGains === 'function') game.CalculateGains();
          context = getWizardContext(game);
          if (!context.minigame || typeof context.minigame.computeMagicM !== 'function') {
            throw new Error('Grimoire computeMagicM unavailable');
          }
          context.minigame.computeMagicM();
        } catch (error) {
          return failMegaCombo(game, 'post-sale-magic-recompute-failed', { message: error.message });
        }
        context = getWizardContext(game);
        var wizardAfter = context.tower ? Math.floor(finite(context.tower.amount, 0)) : -1;
        var liveSecondCost = Infinity;
        try { liveSecondCost = finite(context.minigame.getSpellCost(context.spell), Infinity); }
        catch (_costError) { liveSecondCost = Infinity; }
        if (wizardAfter !== finite(towerPlan.targetWizardTowersAfterSell, -2) ||
          Math.floor(finite(context.minigame.magicM, -1)) !== Math.floor(finite(towerPlan.maxMagicAfter, -2)) ||
          finite(context.minigame.magic, 0) < liveSecondCost ||
          finite(context.minigame.spellsCastTotal, -1) !== finite(armedPlan.expectedSecondSpellCount, -2)) {
          return failMegaCombo(game, 'post-sale-dual-cast-verification-failed', {
            wizardAfter: wizardAfter,
            towerPlan: towerPlan,
            magic: context.minigame.magic,
            magicM: context.minigame.magicM,
            liveSecondCost: liveSecondCost
          });
        }
        var exactBuyback = exactLiveBuybackCost(game, state.recovery);
        if (!Number.isFinite(exactBuyback.total) ||
          Math.max(0, finite(game.cookies, 0)) < exactBuyback.total + frozenEmergency) {
          return failMegaCombo(game, 'exact-live-buyback-bank-insufficient', {
            bank: game.cookies, buyback: exactBuyback, emergencyReserve: frozenEmergency
          });
        }
        freshSecond = refreshPrediction(true);
        if (!predictionsMatchForExecution(armedPlan.second, freshSecond)) {
          return failMegaCombo(game, 'second-prediction-changed-after-sales', {
            planned: armedPlan.second, fresh: freshSecond
          });
        }

        var totalActuallySold = state.recovery.buildings.reduce(function (sum, item) {
          return sum + Math.max(0, finite(item.sold, 0));
        }, 0);
        var devastation = game.hasBuff && game.hasBuff('Devastation');
        var expectedDevastation = 1 + totalActuallySold * godzamokRateForLevel(actualLevel);
        var devastationSeconds = devastation
          ? finite(devastation.time, 0) / Math.max(1, finite(game.fps, 30)) : 0;
        if (!devastation || Math.abs(finite(devastation.multClick, 1) - expectedDevastation) > 1e-6 ||
          devastationSeconds <= minimumOverlap + finite(
            state.config.godzamok.clickTailSafetySeconds, 0.65)) {
          return failMegaCombo(game, 'godzamok-devastation-verification-failed', {
            expectedMultClick: expectedDevastation,
            actualMultClick: devastation && devastation.multClick,
            remainingSeconds: devastationSeconds,
            totalActuallySold: totalActuallySold
          });
        }

        var secondCast = castFtHoFSpawnOnly(game, freshSecond);
        if (!secondCast.ok) {
          if (secondCast.shimmer) state.heldSecondShimmer = secondCast;
          return failMegaCombo(game, secondCast.reason, secondCast);
        }
        state.heldSecondShimmer = secondCast;
        state.recovery.phase = 'second-shimmer-held';
        state.recovery.heldShimmerId = secondCast.shimmerId;
        state.recovery.secondCastSpellCount = secondCast.afterSpellCount;
        if (!persistRecovery()) {
          return failMegaCombo(game, 'recovery-journal-update-failed-with-held-shimmer');
        }

        var rebuilt = rebuildRecoveryBuildingsOnly(game, 'rebuilt-before-pop');
        if (!rebuilt.ok) {
          return failMegaCombo(game, rebuilt.reason, rebuilt);
        }
        var held = state.heldSecondShimmer;
        remaining = megaComboBuffRemaining(game, armedPlan);
        if (!held || !held.shimmer || finite(held.shimmer.life, 0) <= 0 ||
          !forceMatchesPrediction(held.shimmer.force, held.prediction) ||
          remaining < minimumOverlap) {
          return failMegaCombo(game, 'held-second-shimmer-or-long-buff-invalid-before-pop', {
            longBuffRemainingSeconds: remaining
          });
        }
        var secondPop = popSpawnedFtHoF(game, held);
        if (!secondPop.ok) return failMegaCombo(game, secondPop.reason, secondPop);

        var clickBuffs = captureBuffs(game);
        var clickWindows = Object.keys(clickBuffs.buffs).map(function (key) {
          return clickBuffs.buffs[key];
        }).filter(function (buff) {
          var typeName = normalize(buff.type && buff.type.name);
          return (typeName === 'click frenzy' || typeName === 'dragonflight') &&
            finite(buff.multClick, 1) > 1;
        });
        var clickSeconds = clickWindows.length ? Math.min.apply(Math,
          clickWindows.map(function (buff) { return buff.remainingSeconds; })) : 0;
        devastation = game.hasBuff && game.hasBuff('Devastation');
        devastationSeconds = devastation
          ? finite(devastation.time, 0) / Math.max(1, finite(game.fps, 30)) : 0;
        remaining = megaComboBuffRemaining(game, armedPlan);
        var burstSeconds = Math.min(remaining, clickSeconds, devastationSeconds) -
          Math.max(0, finite(state.config.godzamok.clickTailSafetySeconds, 0.65));
        if (burstSeconds < minimumOverlap) {
          return failMegaCombo(game, 'verified-mega-click-window-too-short', {
            longBuffSeconds: remaining,
            clickSeconds: clickSeconds,
            devastationSeconds: devastationSeconds
          });
        }

        state.recovery.phase = 'burst';
        state.recovery.burstStartedAt = new Date().toISOString();
        state.recovery.totalSold = totalActuallySold;
        if (!persistRecovery()) {
          return failMegaCombo(game, 'recovery-journal-update-failed-before-mega-burst');
        }
        armedPlan.phase = 'burst';
        armedPlan.towerPlan = clonePlain(towerPlan);
        armedPlan.salePlan = clonePlain(salesPlan);
        state.comboPhase = 'godzamok-clicking';
        state.comboStartedAt = nowMs();
        state.comboEndsAt = nowMs() + burstSeconds * 1000;
        state.comboTrigger = {
          activeBuff: armedPlan.trigger && armedPlan.trigger.name,
          predicted: armedPlan.first.name + ' → ' + freshSecond.name,
          sold: totalActuallySold,
          clickMultiplier: expectedDevastation,
          wizardTowersSold: towerPlan.wizardTowersToSell
        };
        state.heldSecondShimmer = null;
        state.goldenHoldForMegaCombo = false;
        state.lastPredictionAt = 0;
        clearComboReserve();
        state.lastMegaComboResult = {
          ok: true,
          reason: 'mega-combo-click-burst-active',
          burstSeconds: burstSeconds,
          trigger: clonePlain(state.comboTrigger),
          towerPlan: clonePlain(towerPlan),
          salePlan: clonePlain(salesPlan),
          secondPop: clonePlain(secondPop)
        };
        recordLog('combo', 'Grand dual-cast Godzamok click burst verified',
          state.lastMegaComboResult);
        return clonePlain(state.lastMegaComboResult);
      });
    } catch (error) {
      return failMegaCombo(game, 'mega-combo-tail-exception', {
        message: error && error.message ? error.message : String(error)
      });
    }
  }

  function chooseFtHoFAdvanceSpell(context) {
    if (!context || !context.minigame || typeof context.minigame.getSpellCost !== 'function') {
      return null;
    }
    var configured = Array.isArray(state.config.fthof.advanceSpellKeys)
      ? state.config.fthof.advanceSpellKeys.map(normalize) : [];
    var candidates = [];
    Object.keys(context.minigame.spells || {}).forEach(function (key) {
      var normalizedKey = normalize(key);
      if (!SAFE_FTHOF_ADVANCE_SPELLS[normalizedKey] || configured.indexOf(normalizedKey) === -1) return;
      var spell = context.minigame.spells[key];
      var cost;
      try { cost = finite(context.minigame.getSpellCost(spell), Infinity); } catch (_error) { cost = Infinity; }
      if (!spell || !Number.isFinite(cost) || cost < 0) return;
      candidates.push({ key: key, spell: spell, cost: cost });
    });
    candidates.sort(function (a, b) { return a.cost - b.cost || a.key.localeCompare(b.key); });
    return candidates[0] || null;
  }

  function computeFtHoFAdvanceMagicGate(game, context, choice, queuePlan) {
    if (!context || !context.minigame || !choice) return null;
    var currentMagic = Math.max(0, finite(context.minigame.magic, 0));
    var maxMagic = Math.max(0, finite(context.minigame.magicM, 0));
    var minRatio = clamp(state.config.fthof.advanceMinMagicRatio, 0, 1);
    var postCastRatio = clamp(state.config.fthof.advancePostCastMagicRatio, 0, 1);
    var remainingBurns = queuePlan && queuePlan.action === 'advance'
      ? Math.max(1, Math.floor(finite(queuePlan.targetOffset, 1))) : 1;

    // Under the official sqrt(magic / maxMagic) regeneration curve, keeping
    // repeated burns in the high-magic band is faster than casting at cost.
    var throughputTarget = choice.cost * remainingBurns * remainingBurns /
      Math.max(1, 2 * remainingBurns - 1);
    var requestedThreshold = Math.max(
      choice.cost,
      maxMagic * minRatio,
      choice.cost + maxMagic * postCastRatio,
      throughputTarget
    );

    var firstFtHoFCost = null;
    var minimumSecondCost = null;
    if (queuePlan && queuePlan.action === 'advance' && context.spell) {
      try {
        firstFtHoFCost = Math.max(0, finite(
          context.minigame.getSpellCost(context.spell), Infinity));
      } catch (_error) { firstFtHoFCost = Infinity; }
      var tower = context.tower;
      if (tower && Number.isFinite(firstFtHoFCost) && Core.computeWizardTowerMaxMagic &&
        Core.computeFtHoFCost) {
        var towerAmount = Math.max(1, Math.floor(finite(tower.amount, 1)));
        var minKeep = Math.max(1, Math.floor(finite(dualCastConfig().minWizardTowers, 1)));
        var maxSell = Math.max(0, Math.floor(finite(
          dualCastConfig().maxWizardTowersSold, towerAmount)));
        var minimumTowerCount = Math.max(minKeep, towerAmount - maxSell);
        var minimumMaxMagic = Core.computeWizardTowerMaxMagic({
          wizardTowerCount: minimumTowerCount,
          wizardTowerLevel: Math.max(1, Math.floor(finite(tower.level, 1)))
        });
        minimumSecondCost = Core.computeFtHoFCost({
          maxMagic: minimumMaxMagic,
          supremeIntellectAuraMult: typeof game.auraMult === 'function'
            ? Math.max(0, finite(game.auraMult('Supreme Intellect'), 0)) : 0
        });
        requestedThreshold = Math.max(requestedThreshold,
          choice.cost + firstFtHoFCost + minimumSecondCost);
      }
    }

    var threshold = Math.min(maxMagic, requestedThreshold);
    return {
      strategy: 'high-magic-reserve',
      currentMagic: currentMagic,
      maxMagic: maxMagic,
      spellKey: choice.key,
      spellName: choice.spell && choice.spell.name || choice.key,
      spellCost: choice.cost,
      threshold: threshold,
      requestedThreshold: requestedThreshold,
      postCastMagic: Math.max(0, currentMagic - choice.cost),
      targetPostCastMagic: Math.max(0, threshold - choice.cost),
      minimumMagicRatio: minRatio,
      postCastMagicRatio: postCastRatio,
      remainingBurns: remainingBurns,
      throughputTarget: throughputTarget,
      firstFtHoFCost: firstFtHoFCost,
      minimumSecondCost: minimumSecondCost,
      ready: currentMagic + 1e-9 >= threshold
    };
  }

  function maybeAdvanceFtHoFQueue(game) {
    if (!state.config.fthof.enabled || !state.config.fthof.autoCast ||
      !state.config.fthof.autoAdvance || state.criticalLock || state.recovery ||
      state.comboPhase !== 'idle' || !runIsMutable(game)) {
      state.advanceMagicGate = null;
      return null;
    }
    var now = nowMs();
    if (now < state.comboBlockUntil || now - state.lastFtHoFAdvanceAt <
      Math.max(250, finite(state.config.fthof.advanceCooldownMs, 1000))) return null;
    var planned = refreshPrediction(false);
    var queuePlan = state.queuePlan;
    var advancingToPair = Boolean(queuePlan && queuePlan.action === 'advance' &&
      finite(queuePlan.targetOffset, 0) > 0);
    var holdingPair = Boolean(queuePlan && queuePlan.action === 'hold' &&
      finite(queuePlan.targetOffset, -1) === 0);
    if (!planned || holdingPair || (!advancingToPair && predictionIsPositiveCombo(planned))) {
      state.advanceMagicGate = null;
      return null;
    }
    if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) return null;
    if (countGoldenShimmers(game) > 0) return null;
    var initialContext = getWizardContext(game);
    var initialChoice = chooseFtHoFAdvanceSpell(initialContext);
    if (!initialChoice) {
      state.advanceMagicGate = null;
      return null;
    }
    var initialMagicGate = computeFtHoFAdvanceMagicGate(
      game, initialContext, initialChoice, queuePlan);
    state.advanceMagicGate = clonePlain(initialMagicGate);
    if (!initialMagicGate || !initialMagicGate.ready) return null;

    state.lastFtHoFAdvanceAt = now;
    try {
      return withCriticalLock('advancing-fthof-queue', function () {
        pauseBasePurchasing('advancing-fthof-queue');
        try {
          var fresh = refreshPrediction(true);
          var context = getWizardContext(game);
          var fail = function (reason, details) {
            var result = { ok: false, reason: reason, details: clonePlain(details || null) };
            state.lastFtHoFAdvance = result;
            return result;
          };
          var freshQueuePlan = state.queuePlan;
          var stillAdvancingToPair = Boolean(freshQueuePlan &&
            freshQueuePlan.action === 'advance' && finite(freshQueuePlan.targetOffset, 0) > 0);
          var nowHoldingPair = Boolean(freshQueuePlan && freshQueuePlan.action === 'hold' &&
            finite(freshQueuePlan.targetOffset, -1) === 0);
          if (!fresh || nowHoldingPair || (!stillAdvancingToPair && predictionIsPositiveCombo(fresh))) {
            return fail('fthof-advance-no-longer-needed', fresh);
          }
          if (planned.cacheKey !== fresh.cacheKey) {
            return fail('fthof-advance-prediction-changed', { planned: planned, fresh: fresh });
          }
          if (!context.minigame || !context.spell) return fail('grimoire-not-ready');
          if (!state.runtimeAlgorithmCheck || !state.runtimeAlgorithmCheck.verified) {
            return fail('prediction-source-not-verified', state.runtimeAlgorithmCheck);
          }
          if (countGoldenShimmers(game) > 0) return fail('golden-shimmer-on-screen');
          var choice = chooseFtHoFAdvanceSpell(context);
          if (!choice) return fail('no-safe-fthof-advance-spell');
          var magicGate = computeFtHoFAdvanceMagicGate(
            game, context, choice, freshQueuePlan);
          state.advanceMagicGate = clonePlain(magicGate);
          if (!magicGate || !magicGate.ready) {
            return fail('waiting-for-high-magic-before-fthof-advance', magicGate);
          }
          if (state.config.fthof.openGrimoire && context.tower &&
            typeof context.tower.switchMinigame === 'function') context.tower.switchMinigame(1);

          var beforeSpellCount = finite(context.minigame.spellsCastTotal, -1);
          var castReturn = context.minigame.castSpell(choice.spell);
          var afterSpellCount = finite(context.minigame.spellsCastTotal, -1);
          if (afterSpellCount !== beforeSpellCount + 1) {
            return fail('fthof-advance-spell-count-did-not-advance', {
              spellKey: choice.key,
              castReturn: castReturn,
              beforeSpellCount: beforeSpellCount,
              afterSpellCount: afterSpellCount
            });
          }

          state.lastPredictionAt = 0;
          var next = refreshPrediction(true);
          var result = {
            ok: true,
            reason: 'fthof-queue-advanced',
            spellKey: choice.key,
            spellName: choice.spell.name || choice.key,
            magicCost: choice.cost,
            magicGate: clonePlain(magicGate),
            beforeSpellCount: beforeSpellCount,
            afterSpellCount: afterSpellCount,
            skipped: clonePlain(fresh),
            next: clonePlain(next)
          };
          state.lastFtHoFAdvance = result;
          state.advanceMagicGate = null;
          recordLog('combo', 'Skipped an unwanted FtHoF outcome with a safe low-cost spell', result);
          return clonePlain(result);
        } finally {
          if (!state.recovery) resumeBasePurchasing();
        }
      });
    } catch (error) {
      state.comboBlockUntil = nowMs() + 5000;
      state.lastFtHoFAdvance = {
        ok: false,
        reason: 'fthof-advance-exception',
        details: { message: error && error.message ? error.message : String(error) }
      };
      try { if (!state.recovery) resumeBasePurchasing(); } catch (_resumeError) {}
      recordLog('error', 'FtHoF queue advance failed safely', state.lastFtHoFAdvance.details);
      return clonePlain(state.lastFtHoFAdvance);
    }
  }

  function runControlTickUnsafe() {
    if (!state.running || state.destroyed || !gameReady()) return;
    var game = root.Game;
    if (!runIsMutable(game)) {
      pauseBasePurchasing('run-not-mutable');
      renderPanel(false);
      return;
    }
    loadPersistedRecovery(game);
    if (state.basePausedForTransaction && !state.recovery && state.comboPhase === 'idle') {
      resumeBasePurchasing();
    }
    refreshPrediction(false);

    if (!state.recovery && !state.megaComboPlan && state.comboPhase === 'idle') {
      updateComboReserve(game);
    }

    if (state.recovery) {
      if (state.comboPhase !== 'godzamok-clicking' || nowMs() >= state.comboEndsAt) {
        withCriticalLock('recovering-buildings', function () {
          pauseBasePurchasing('recovering-buildings');
          return recoverSoldBuildings(game, false);
        });
      }
      renderPanel(false);
      return;
    }

    if (state.comboPhase === 'dualcast-waiting-tail') {
      maybeRunMegaComboTail(game);
      renderPanel(false);
      return;
    }

    if (state.comboPhase === 'godzamok-clicking') {
      if (nowMs() >= state.comboEndsAt) {
        withCriticalLock('recovering-buildings', function () {
          pauseBasePurchasing('recovering-buildings');
          return recoverSoldBuildings(game, false);
        });
      }
      renderPanel(false);
      return;
    }

    if (!state.criticalLock) {
      var megaResult = maybeStartMegaCombo(game);
      if (megaResult || state.comboPhase !== 'idle' || state.recovery) {
        renderPanel(false);
        return;
      }
      var reservedPair = Boolean(state.comboReserve && state.comboReserve.active &&
        state.config.fthof.autoCast && dualCastConfig().enabled &&
        state.config.godzamok.enabled && state.queuePlan && state.queuePlan.first &&
        state.queuePlan.second && (state.queuePlan.action === 'hold' ||
          state.queuePlan.action === 'advance'));
      var comboResult = reservedPair ? null : maybeStartAutomaticCombo(game);
      if (!comboResult && !state.criticalLock && !state.recovery && state.comboPhase === 'idle') {
        var advanceResult = maybeAdvanceFtHoFQueue(game);
        if (advanceResult) {
          refreshPrediction(true);
          updateComboReserve(game);
        }
      }
      if (!state.criticalLock && !state.recovery && state.comboPhase === 'idle') runFastPurchaseTick(game);
    }
    renderPanel(false);
  }

  function runControlTick() {
    try {
      return runControlTickUnsafe();
    } catch (error) {
      state.comboBlockUntil = nowMs() + 5000;
      recordLog('error', 'Control tick failed safely', {
        message: error && error.message ? error.message : String(error),
        phase: state.comboPhase,
        hasRecovery: Boolean(state.recovery)
      });
      if (state.recovery) {
        state.comboPhase = 'recovery';
        try { pauseBasePurchasing('control-error-recovery'); } catch (_pauseError) {}
      } else if (state.megaComboPlan) {
        try { failMegaCombo(root.Game, 'control-tick-error-during-mega-combo', {
          message: error && error.message ? error.message : String(error)
        }); } catch (_megaError) {
          state.megaComboPlan = null;
          state.heldSecondShimmer = null;
          state.goldenHoldForMegaCombo = false;
          state.comboPhase = 'idle';
        }
      } else {
        state.comboPhase = 'idle';
        state.comboEndsAt = 0;
        try { resumeBasePurchasing(); } catch (_resumeError) {}
      }
      try { renderPanel(true); } catch (_renderError) {}
      return { ok: false, reason: 'control-tick-error' };
    }
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatNumber(value) {
    value = finite(value, 0);
    if (Math.abs(value) >= 1000 || (Math.abs(value) > 0 && Math.abs(value) < 0.01)) return value.toExponential(2);
    return value.toFixed(value < 10 ? 2 : 0);
  }

  function findPanelRole(panel, role) {
    if (!panel) return null;
    var selector = '[data-role="' + role + '"]';
    var match = typeof panel.querySelector === 'function' ? panel.querySelector(selector) : null;
    if (match) return match;
    var queue = Array.prototype.slice.call(panel.children || []);
    while (queue.length) {
      var child = queue.shift();
      if (child && typeof child.getAttribute === 'function' && child.getAttribute('data-role') === role) {
        return child;
      }
      Array.prototype.push.apply(queue, Array.prototype.slice.call(child && child.children || []));
    }
    return null;
  }

  function applyPanelMinimized(panel, chrome) {
    if (!panel) return;
    chrome = chrome || {};
    var header = chrome.header || findPanelRole(panel, 'v3-header');
    var toggle = chrome.toggle || findPanelRole(panel, 'v3-minimize');
    var status = findPanelRole(panel, 'status');
    Array.prototype.forEach.call(panel.children || [], function (child) {
      if (child !== header) child.style.display = state.panelMinimized ? 'none' : '';
    });
    panel.style.width = state.panelMinimized ? '178px' : '360px';
    panel.style.padding = state.panelMinimized ? '7px 9px' : '10px';
    if (header) header.style.marginBottom = state.panelMinimized ? '0' : '8px';
    if (status) status.style.display = state.panelMinimized ? 'none' : '';
    if (toggle) {
      toggle.textContent = state.panelMinimized ? '+' : '\u2212';
      toggle.title = state.panelMinimized ? 'Expand panel' : 'Minimize panel';
      toggle.setAttribute('aria-expanded', state.panelMinimized ? 'false' : 'true');
    }
  }

  function togglePanelMinimized(force) {
    state.panelMinimized = typeof force === 'boolean' ? force : !state.panelMinimized;
    var panel = document.getElementById('cps-optimizer-v3-panel');
    if (panel) applyPanelMinimized(panel);
    renderPanel(true);
    return state.panelMinimized;
  }

  function ensurePanelChrome(panel) {
    var header = findPanelRole(panel, 'v3-header');
    var status = findPanelRole(panel, 'status');
    if (!header && status && status.parentNode) header = status.parentNode;
    if (!header) {
      header = document.createElement('div');
      header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;';
      var label = document.createElement('strong');
      label.textContent = 'CPS Optimizer 3.0';
      header.appendChild(label);
      if (panel.firstChild && typeof panel.insertBefore === 'function') panel.insertBefore(header, panel.firstChild);
      else panel.appendChild(header);
    }
    header.setAttribute('data-role', 'v3-header');
    var toggle = findPanelRole(panel, 'v3-minimize');
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.setAttribute('data-role', 'v3-minimize');
      toggle.style.cssText = 'flex:0 0 auto;min-width:28px;padding:2px 7px;border:1px solid rgba(255,255,255,.28);border-radius:5px;background:#2f3137;color:#fff;cursor:pointer;font:inherit;font-size:15px;line-height:18px;';
      toggle.addEventListener('click', function (event) {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        togglePanelMinimized();
      });
      header.appendChild(toggle);
    }
    var title = typeof panel.querySelector === 'function' ? panel.querySelector('strong') : null;
    if (title) title.textContent = 'CPS Optimizer 3.0';
    var chrome = { header: header, toggle: toggle };
    applyPanelMinimized(panel, chrome);
    return chrome;
  }

  function ensurePanelSection() {
    var panel = document.getElementById('cps-optimizer-v3-panel');
    if (!panel || !document.body) return null;
    var chrome = ensurePanelChrome(panel);
    var section = panel.querySelector('[data-role="v3-advanced"]');
    if (section) {
      state.panelSection = section;
      applyPanelMinimized(panel, chrome);
      return section;
    }
    section = document.createElement('div');
    section.setAttribute('data-role', 'v3-advanced');
    section.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.18);color:#ddd;';
    panel.appendChild(section);
    section.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-v3-action]');
      if (!button) return;
      var action = button.getAttribute('data-v3-action');
      if (action === 'predict') refreshPrediction(true);
      if (action === 'cast') castManualFtHoF();
      if (action === 'combo-toggle') state.config.fthof.autoCast = !state.config.fthof.autoCast;
      if (action === 'dualcast-toggle') {
        state.config.fthof.dualCast.enabled = !state.config.fthof.dualCast.enabled;
        if (!state.config.fthof.dualCast.enabled && !state.recovery && !state.megaComboPlan) {
          clearComboReserve();
        }
      }
      if (action === 'godzamok-toggle') state.config.godzamok.enabled = !state.config.godzamok.enabled;
      if (action === 'autoslot-toggle') state.config.godzamok.autoSlotTemporarily = !state.config.godzamok.autoSlotTemporarily;
      if (action === 'recover') recoverNow();
      renderPanel(true);
    });
    state.panelSection = section;
    applyPanelMinimized(panel, chrome);
    return section;
  }

  function renderPanel(force) {
    if (!document.body) return;
    var now = nowMs();
    if (!force && now - state.lastPanelAt < state.config.panelIntervalMs) return;
    state.lastPanelAt = now;
    var section = ensurePanelSection();
    if (!section) return;

    var clickStatus = getFastClickerStatus();
    var prediction = state.prediction;
    var queueText = state.predictionQueue.slice(0, 4).map(function (item) {
      return item.spellsCastTotal + ':' + item.name + (item.backfire ? '!' : '');
    }).join(' → ');
    var verified = state.runtimeAlgorithmCheck && state.runtimeAlgorithmCheck.verified;
    var recoveryCount = state.recovery && state.recovery.buildings
      ? state.recovery.buildings.reduce(function (sum, item) { return sum + finite(item.sold, 0); }, 0) : 0;
    var remaining = state.comboEndsAt > now ? (state.comboEndsAt - now) / 1000 : 0;
    var queuePlan = state.queuePlan;
    var queuePlanText = queuePlan && queuePlan.first && queuePlan.second
      ? (queuePlan.action === 'hold' ? 'ARMED' : 'advance ' + queuePlan.targetOffset) +
        ' | ' + queuePlan.first.name + ' → ' + queuePlan.second.name
      : 'waiting';
    var reserve = state.comboReserve;
    var towerSale = reserve && reserve.towerPlan
      ? Math.max(0, finite(reserve.towerPlan.wizardTowersToSell, 0)) : 0;
    var advanceGate = state.advanceMagicGate;
    section.innerHTML = [
      '<div><strong>3.0 Runtime</strong> | ', state.running ? 'On' : 'Off',
      ' | lock: ', escapeHtml(state.lockReason || 'none'), '</div>',
      '<div>Clicker: ', formatNumber(clickStatus.acceptedCallsPerSecond),
      '/s accepted (official cap 50) | target ', escapeHtml(clickStatus.targetClicksPerSecond),
      ' | mode ', escapeHtml(clickStatus.mode),
      ' | attempts ', escapeHtml(clickStatus.attemptedCalls),
      ' / accepted ', escapeHtml(clickStatus.acceptedCalls),
      clickStatus.mode === 'weighted-equivalent' ? ' / logical ' + escapeHtml(clickStatus.logicalClicks) : '',
      '</div>',
      '<div>Golden: ', state.config.goldenCookieClicker.enabled ? 'On' : 'Off',
      ' | ', escapeHtml(state.goldenClickCount), ' clicked',
      state.config.goldenCookieClicker.includeWrathCookies ? ' + wrath' : '', '</div>',
      '<div>FtHoF: ', prediction ? escapeHtml(prediction.spellsCastTotal + ' ' + prediction.name +
        (prediction.backfire ? ' (backfire)' : '') + ' | magic ' +
        formatNumber(prediction.magic) + '/' + formatNumber(prediction.spellCost)) : 'unavailable',
      ' | source ', verified ? 'exact' : 'unsafe',
      ' | advance ', state.config.fthof.autoAdvance ? 'On' : 'Off', '</div>',
      '<div style="font-size:10px;color:#aaa;white-space:normal;">', escapeHtml(queueText || 'No prediction queue'), '</div>',
      '<div>Dual cast: ', state.config.fthof.dualCast.enabled ? 'On' : 'Off',
      ' | ', escapeHtml(queuePlanText), '</div>',
      reserve ? '<div>Reserve: ' + (reserve.ready ? 'READY' : 'building') +
        ' | bank ' + formatNumber(reserve.bank) + ' / ' +
        formatNumber(reserve.requiredPreSaleBank) +
        (reserve.shortfall > 0 ? ' | short ' + formatNumber(reserve.shortfall) : '') +
        ' | Wizard sell ' + escapeHtml(towerSale) + '</div>' : '',
      state.lastFtHoFAdvance ? '<div style="font-size:10px;color:#aaa;white-space:normal;">Last skip: ' +
        escapeHtml(state.lastFtHoFAdvance.ok
          ? state.lastFtHoFAdvance.spellName + ' ' + state.lastFtHoFAdvance.beforeSpellCount + '\u2192' +
            state.lastFtHoFAdvance.afterSpellCount
          : state.lastFtHoFAdvance.reason) + '</div>' : '',
      advanceGate ? '<div>Advance magic: ' +
        (advanceGate.ready ? 'READY' : 'recovering') + ' | ' +
        formatNumber(advanceGate.currentMagic) + ' / ' + formatNumber(advanceGate.threshold) +
        ' | keep ' + formatNumber(advanceGate.targetPostCastMagic) +
        (advanceGate.remainingBurns > 1 ? ' | skips ' + escapeHtml(advanceGate.remainingBurns) : '') +
        '</div>' : '',
      '<div>Combo: ', escapeHtml(state.comboPhase), remaining > 0 ? ' | ' + remaining.toFixed(1) + 's' : '',
      recoveryCount ? ' | recovery debt ' + recoveryCount : '', '</div>',
      '<div>Fast buys: ', escapeHtml(state.fastPurchaseCount), state.lastFastPurchase
        ? ' | ' + escapeHtml(state.lastFastPurchase.name + ' x' + state.lastFastPurchase.quantity) : '', '</div>',
      '<div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap;">',
      '<button type="button" data-v3-action="predict">Predict</button>',
      '<button type="button" data-v3-action="cast">Safe cast</button>',
      '<button type="button" data-v3-action="combo-toggle">Auto combo ', state.config.fthof.autoCast ? 'Off' : 'On', '</button>',
      '<button type="button" data-v3-action="dualcast-toggle">Dual cast ', state.config.fthof.dualCast.enabled ? 'Off' : 'On', '</button>',
      '<button type="button" data-v3-action="godzamok-toggle">Godzamok ', state.config.godzamok.enabled ? 'Off' : 'On', '</button>',
      '<button type="button" data-v3-action="autoslot-toggle">Temp slot ', state.config.godzamok.autoSlotTemporarily ? 'Off' : 'On', '</button>',
      '<button type="button" data-v3-action="recover">Recover</button>',
      '</div>'
    ].join('');
    section.querySelectorAll('button').forEach(function (button) {
      button.style.cssText = 'padding:4px 6px;border:1px solid rgba(255,255,255,.28);border-radius:5px;background:#2f3137;color:#fff;cursor:pointer;font:inherit;';
    });
    applyPanelMinimized(document.getElementById('cps-optimizer-v3-panel'));

    var baseClicker = document.querySelector('#cps-optimizer-v3-panel [data-role="clicker"]');
    if (baseClicker) baseClicker.textContent = 'Clicker: ' + (clickStatus.running ? 'On' : 'Off') +
      ' | ' + clickStatus.acceptedCallsPerSecond.toFixed(1) + '/s accepted | ' + clickStatus.logicalClicks + ' logical';
    var baseGolden = document.querySelector('#cps-optimizer-v3-panel [data-role="golden-cookie"]');
    if (baseGolden) baseGolden.textContent = 'Golden: ' + (state.config.goldenCookieClicker.enabled ? 'On' : 'Off') +
      ' | ' + state.goldenClickCount + ' clicked';
  }

  function castManualFtHoF() {
    if (!gameReady() || !runIsMutable(root.Game)) return { ok: false, reason: 'game-not-mutable' };
    var prediction = refreshPrediction(true);
    if (!prediction || !predictionIsPositiveCombo(prediction)) {
      return { ok: false, reason: 'next-prediction-is-not-a-positive-combo-buff', prediction: clonePlain(prediction) };
    }
    var trigger = getComplementaryTrigger(root.Game, prediction);
    if (!trigger) return { ok: false, reason: 'no-complementary-active-buff', prediction: clonePlain(prediction) };
    return castPredictedFtHoF(root.Game, prediction, trigger, true);
  }

  function recoverNow() {
    if (!gameReady() || !runIsMutable(root.Game)) return { ok: false, reason: 'game-not-mutable' };
    return withCriticalLock('manual-recovery', function () {
      pauseBasePurchasing('manual-recovery');
      return recoverSoldBuildings(root.Game, true);
    });
  }

  function configureRuntime(overrides) {
    overrides = overrides || {};
    if (overrides.v3) deepMerge(state.config, overrides.v3);
    if (overrides.clicker) deepMerge(state.config.clicker, overrides.clicker);
    if (overrides.autoClicker) {
      if (overrides.autoClicker.clicksPerSecond != null) {
        state.config.clicker.targetClicksPerSecond = overrides.autoClicker.clicksPerSecond;
      }
      if (overrides.autoClicker.enabledAtStartup != null) {
        state.config.clicker.enabled = Boolean(overrides.autoClicker.enabledAtStartup);
      }
    }
    if (overrides.goldenCookieClicker) {
      var golden = clonePlain(overrides.goldenCookieClicker) || {};
      if (golden.enabledAtStartup != null) state.config.goldenCookieClicker.enabled = Boolean(golden.enabledAtStartup);
      delete golden.enabledAtStartup;
      deepMerge(state.config.goldenCookieClicker, golden);
    }
    var baseOverrides = clonePlain(overrides) || {};
    delete baseOverrides.v3;
    delete baseOverrides.clicker;
    if (state.baseReserveOverride) {
      if (Object.prototype.hasOwnProperty.call(baseOverrides, 'reserveCookiesMode')) {
        state.baseReserveOverride.reserveCookiesMode = baseOverrides.reserveCookiesMode;
        delete baseOverrides.reserveCookiesMode;
      }
      if (Object.prototype.hasOwnProperty.call(baseOverrides, 'customReserveCookies')) {
        state.baseReserveOverride.customReserveCookies = baseOverrides.customReserveCookies;
        delete baseOverrides.customReserveCookies;
      }
    }
    baseOverrides.autoClicker = deepMerge({}, baseOverrides.autoClicker || {}, { enabledAtStartup: false });
    baseOverrides.goldenCookieClicker = deepMerge({}, baseOverrides.goldenCookieClicker || {}, { enabledAtStartup: false });
    original.configure(baseOverrides);
    restartGoldenTimer();
    scheduleNextClick();
    renderPanel(true);
    return getCombinedConfig();
  }

  function getCombinedConfig() {
    var base = original.getConfig();
    base.v3 = clonePlain(state.config);
    base.autoClicker = deepMerge({}, base.autoClicker || {}, {
      enabledAtStartup: state.config.clicker.enabled,
      clicksPerSecond: state.config.clicker.targetClicksPerSecond,
      runtimeMode: state.config.clicker.mode
    });
    base.goldenCookieClicker = deepMerge({}, base.goldenCookieClicker || {}, {
      enabledAtStartup: state.config.goldenCookieClicker.enabled,
      intervalMs: state.config.goldenCookieClicker.intervalMs,
      includeWrathCookies: state.config.goldenCookieClicker.includeWrathCookies
    });
    return base;
  }

  function startRuntime(overrides) {
    if (overrides) configureRuntime(overrides);
    if (state.running) return getAdvancedStatus();
    state.running = true;
    state.destroyed = false;
    state.clickTokenAt = nowMs();
    state.clickAcceptedTimes = [];
    if (gameReady()) loadPersistedRecovery(root.Game);
    if (!state.recovery && runIsMutable(root.Game)) original.start();
    else if (!runIsMutable(root.Game)) state.basePausedForTransaction = true;
    if (state.controlTimer) root.clearInterval(state.controlTimer);
    state.controlTimer = root.setInterval(runControlTick,
      Math.max(20, Math.floor(finite(state.config.controlIntervalMs, 50))));
    scheduleNextClick();
    restartGoldenTimer();
    runControlTick();
    renderPanel(true);
    return getAdvancedStatus();
  }

  function stopRuntime() {
    var stopRecovery = null;
    if (state.recovery && gameReady() && runIsMutable(root.Game)) {
      state.comboEndsAt = 0;
      try {
        pauseBasePurchasing('stopping-with-recovery');
        stopRecovery = recoverSoldBuildings(root.Game, true);
      } catch (error) {
        stopRecovery = { ok: false, reason: 'stop-recovery-exception', error: error.message };
      }
      if (state.recovery) {
        persistRecovery();
        recordLog('recovery', 'Runtime stopped with recovery debt still pending', stopRecovery);
      }
    }
    neutralizeHeldSecondShimmer();
    state.heldSecondShimmer = null;
    state.goldenHoldForMegaCombo = false;
    state.megaComboPlan = null;
    if (!state.recovery) {
      state.comboPhase = 'idle';
      state.comboEndsAt = 0;
      state.comboTrigger = null;
    }
    clearComboReserve();
    state.running = false;
    if (state.controlTimer) root.clearInterval(state.controlTimer);
    if (state.clickTimer) root.clearTimeout(state.clickTimer);
    if (state.goldenTimer) root.clearInterval(state.goldenTimer);
    if (state.panelTimer) root.clearInterval(state.panelTimer);
    state.controlTimer = null;
    state.clickTimer = null;
    state.goldenTimer = null;
    state.panelTimer = null;
    state.suppressSubsystemStop = true;
    try { original.stop(); } finally { state.suppressSubsystemStop = false; }
    renderPanel(true);
    var status = getAdvancedStatus();
    status.stopRecovery = clonePlain(stopRecovery);
    return status;
  }

  function getAdvancedStatus() {
    return {
      version: '3.1.0',
      running: state.running,
      criticalLock: state.criticalLock,
      lockReason: state.lockReason,
      clicker: getFastClickerStatus(),
      goldenCookieClicker: getFastGoldenStatus(),
      prediction: clonePlain(state.prediction),
      predictionQueue: clonePlain(state.predictionQueue),
      runtimeAlgorithmCheck: clonePlain(state.runtimeAlgorithmCheck),
      queuePlan: clonePlain(state.queuePlan),
      comboReserve: clonePlain(state.comboReserve),
      megaComboPlan: clonePlain(state.megaComboPlan),
      heldSecondShimmer: state.heldSecondShimmer ? {
        shimmerId: state.heldSecondShimmer.shimmerId,
        prediction: clonePlain(state.heldSecondShimmer.prediction)
      } : null,
      lastMegaComboResult: clonePlain(state.lastMegaComboResult),
      comboPhase: state.comboPhase,
      comboEndsAt: state.comboEndsAt,
      comboTrigger: clonePlain(state.comboTrigger),
      lastComboResult: clonePlain(state.lastComboResult),
      lastFtHoFAdvance: clonePlain(state.lastFtHoFAdvance),
      advanceMagicGate: clonePlain(state.advanceMagicGate),
      recovery: clonePlain(state.recovery),
      fastPurchaseCount: state.fastPurchaseCount,
      lastFastPurchase: clonePlain(state.lastFastPurchase),
      panelMinimized: state.panelMinimized
    };
  }

  function destroyRuntime() {
    stopRuntime();
    state.destroyed = true;
    if (state.readyTimer) root.clearTimeout(state.readyTimer);
    state.readyTimer = null;
    Object.keys(originalMethods).forEach(function (key) {
      Base[key] = originalMethods[key];
    });
    Base.version = originalVersion;
    Object.keys(addedApiSnapshot).forEach(function (key) {
      var snapshot = addedApiSnapshot[key];
      if (snapshot.owned) Base[key] = snapshot.value;
      else delete Base[key];
    });
    var panel = document.getElementById('cps-optimizer-v3-panel');
    if (panel && panel.parentNode && typeof panel.parentNode.removeChild === 'function') {
      panel.parentNode.removeChild(panel);
    } else if (panel && typeof panel.remove === 'function') {
      panel.remove();
    }
    state.panelSection = null;
  }

  function runBaseOnce() {
    if (state.criticalLock || state.recovery || state.basePausedForTransaction ||
      !gameReady() || !runIsMutable(root.Game)) {
      return { action: 'none', reason: 'v3-transaction-or-run-locked' };
    }
    return original.once.apply(null, arguments);
  }

  Base.version = '3.1.0';
  Base.start = startRuntime;
  Base.stop = stopRuntime;
  Base.once = runBaseOnce;
  Base.configure = configureRuntime;
  Base.getConfig = getCombinedConfig;
  Base.startClicker = startFastClicker;
  Base.stopClicker = stopFastClicker;
  Base.toggleClicker = function () {
    return state.config.clicker.enabled ? stopFastClicker() : startFastClicker();
  };
  Base.getClickerStatus = getFastClickerStatus;
  Base.startGoldenCookieClicker = startFastGoldenCookieClicker;
  Base.stopGoldenCookieClicker = stopFastGoldenCookieClicker;
  Base.toggleGoldenCookieClicker = function () {
    return state.config.goldenCookieClicker.enabled
      ? stopFastGoldenCookieClicker() : startFastGoldenCookieClicker();
  };
  Base.getGoldenCookieClickerStatus = getFastGoldenStatus;
  Base.predictFtHoF = function (count) {
    refreshPrediction(true);
    return clonePlain(count ? state.predictionQueue.slice(0, count) : state.prediction);
  };
  Base.castPredictedFtHoF = castManualFtHoF;
  Base.recoverComboBuildings = recoverNow;
  Base.togglePanelMinimized = togglePanelMinimized;
  Base.getAdvancedStatus = getAdvancedStatus;
  Base.getAdvancedLogs = function () { return clonePlain(state.logs); };
  Base.clearAdvancedLogs = function () { state.logs = []; return []; };
  var runtimeHandle = {
    state: state,
    original: original,
    start: startRuntime,
    stop: stopRuntime,
    destroy: destroyRuntime,
    runControlTick: runControlTick,
    refreshPrediction: refreshPrediction,
    togglePanelMinimized: togglePanelMinimized
  };
  Base.__runtime3 = runtimeHandle;

  original.configure({
    intervalMs: 250,
    purchaseCooldownMs: 100,
    buyAffordablePositiveCps: true,
    maxAffordablePaybackSeconds: 365 * 24 * 60 * 60,
    efficiencyWaitTargetMaxSeconds: 20,
    efficiencyWaitSeriousDelaySeconds: 10,
    maxBetterCandidateWaitSeconds: 10,
    maxPurchaseDelayForBetterCandidateSeconds: 30,
    autoClicker: { enabledAtStartup: false },
    goldenCookieClicker: { enabledAtStartup: false }
  });

  function startWhenReady() {
    if (state.destroyed) return;
    if (!document.body || !gameReady()) {
      state.readyTimer = root.setTimeout(startWhenReady, 250);
      return;
    }
    state.readyTimer = null;
    ensurePanelSection();
    if (state.config.enabledAtStartup) startRuntime();
    else renderPanel(true);
  }

  startWhenReady();
}(typeof unsafeWindow !== 'undefined' ? unsafeWindow : window));
