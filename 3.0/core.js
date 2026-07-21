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
