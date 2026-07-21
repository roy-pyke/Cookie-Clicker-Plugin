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
