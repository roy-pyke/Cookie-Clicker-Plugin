# Cookie Clicker CPS Optimizer v3.1.0

> A full-stack Cookie Clicker automation engine for players who want ruthless growth, exact spell planning, and spectacular combo execution without gambling their save on fragile macros.

Version **3.1.0** is the current and only documented release. It combines an economic purchase optimizer, deterministic Force the Hand of Fate prediction, automatic dual-cast routing, transaction-safe Godzamok bursts, a truthful high-speed clicker, Golden Cookie automation, and a live control panel in one userscript.

## Install

The ready-to-use userscript is:

- [`3.0/cookie-clicker-optimizer-3.0.user.js`](3.0/cookie-clicker-optimizer-3.0.user.js)

Despite the stable filename, the userscript metadata version is **3.1.0**. Keeping the filename, namespace, and script identity stable lets Tampermonkey update an existing installation in place.

### Tampermonkey or Violentmonkey

1. Install Tampermonkey or Violentmonkey.
2. Create a new userscript.
3. Copy the complete contents of [`cookie-clicker-optimizer-3.0.user.js`](3.0/cookie-clicker-optimizer-3.0.user.js) into the editor.
4. Save it and open [Cookie Clicker](https://orteil.dashnet.org/cookieclicker/).

The optimizer starts automatically when the game is ready. Run only one optimizer copy in a game tab.

## Complete feature set

### Intelligent purchasing

- Continuously evaluates buildings, upgrades, building bundles, and threshold bundles.
- Combines marginal `CpS / cost` efficiency with long-horizon value, payback, wait time, reserve pressure, confidence, and strategic utility.
- Models passive production, clicking, Golden Cookie expected value, combos, wrinklers, seasons, ascension, minigames, and offline value.
- Uses segmented ETA calculations so temporary buffs are not treated as permanent income.
- Buys affordable positive-CpS growth instead of freezing behind an arbitrary long-payback cutoff.
- Waits only when a clearly stronger target is close enough and the current purchase would materially delay it.
- Detects stalled banks and deploys the best safe growth candidate automatically.
- Bootstraps fresh ascensions with efficient `100 / 10 / 1` bulk purchases.
- Filters dangerous or non-economic upgrades, including toggles, choices, vault entries, sugar-lump purchases, Chocolate Egg, Elder Pledge, and Elder Covenant.
- Supports automatic, Lucky, custom, or disabled reserves plus `growth` and `cps-rush` optimization goals.
- Pauses purchasing during critical combo transactions and while recovery debt exists.
- Includes an optional generic DOM adapter for compatible incremental games; it is disabled by default.

### Exact Force the Hand of Fate prediction

- Reproduces Cookie Clicker's private ARC4 `seedrandom` sequence without replacing or disturbing the game's `Math.random`.
- Tracks the save seed, total spells cast, season, building count, Dragonflight, Magic adept/inept, Supreme Intellect aura contribution, and visible golden/wrath shimmers.
- Predicts a queue of future FtHoF outcomes, including backfires and exact shimmer coordinates when bounds are available.
- Revalidates every prediction immediately before a cast.
- Fingerprints the live Grimoire implementation and disables automatic casting if the supported algorithm cannot be verified.
- Still exposes conditional predictions when automatic execution is blocked, making version drift visible instead of silently unsafe.

### Automatic spell routing and complementary buffs

- Detects active buffs from structured game data such as `buff.type.name`, `multCpS`, and `multClick`; it does not depend on localized display text.
- Automatically targets Click Frenzy, Building Special, and Elder Frenzy by default.
- Rejects duplicate buffs that would only extend duration instead of multiplying output.
- Uses Haggler's Charm to advance unwanted queue entries safely.
- Searches ahead for the best adjacent `Frenzy or Building Special -> Click Frenzy` pair and stops advancing at the bridge spell.
- Uses a high-magic recovery gate before queue advancement to avoid repeatedly draining the slowest part of the mana bar.
- Rechecks seed, cast count, magic, season, shimmers, Dragonflight, building state, and source verification at transaction boundaries.
- Identifies and verifies only the shimmer created by the current cast before accepting the result.

### Dual-cast mega combos

- Plans adjacent FtHoF bridge-and-finisher pairs automatically.
- Calculates the minimum Wizard tower sale needed to lower maximum magic and make the second cast affordable.
- Models the post-sale magic clamp and the exact second-cast cost instead of assuming tower sales create mana.
- Arms a combo reserve while a valuable pair is approaching and freezes building state when required.
- Coordinates natural buffs, the first FtHoF result, tail timing, Wizard tower reduction, the second cast, complete building repurchase, and the final shimmer pop.
- Holds the Click Frenzy finisher until every sold building has been repurchased and verified.
- Neutralizes an orphaned second shimmer if an exception makes the transaction unsafe.

The reserve is deliberately conservative:

```text
required bank = max(0, gross buyback * 1.05 - guaranteed sale refunds)
                + 600 seconds of baseline unbuffed CpS
```

Temporary Frenzy or Building Special income is never mistaken for baseline emergency income, and projected combo winnings are not used to justify a repurchase that must happen before the finisher is clicked.

### Godzamok automation with durable recovery

- Activates only after a verified Click Frenzy or Dragonflight window.
- Supports an already-slotted Godzamok and an optional temporary Diamond-slot transaction.
- Requires two worship swaps before a temporary slot is attempted, then restores the original spirit after the burst.
- Protects Cursor, Grandma, Temple, Wizard tower outside mandatory dual-cast reductions, You, and the top three CpS-producing building types.
- Sells low-CpS buildings first while enforcing quantity, minimum-kept, and total CpS-loss limits.
- Targets up to 600 combo sales with a hard combined ceiling of 1,000 buildings.
- Requires full repurchase coverage, sale-refund-aware budgeting, a 5% price buffer, and 600 seconds of baseline CpS emergency cash.
- Verifies the live Devastation multiplier and the remaining click-buff window before the click burst proceeds.
- Writes and reads back a save-scoped recovery journal before any destructive action.
- Updates the journal after every sale and keeps recovery debt durable until buildings and Pantheon state are restored.
- Rolls back on sale errors, storage errors, state drift, cast failures, failed repurchases, stop, hot reload, or interrupted combo execution.
- Refuses to apply recovery data to a different save seed and performs no spending while ascending.
- Provides a manual emergency recovery command.

### High-throughput clicker with honest metrics

- Calls the official `Game.ClickCookie()` path with drift-corrected scheduling.
- Counts accepted clicks from actual game-state changes rather than timer attempts.
- Shows attempted calls, accepted calls, logical clicks, and rolling five-second accepted Hz.
- Defaults to `official` mode and respects the game's approximately 50 accepted-calls-per-second limit.
- Offers an optional `weighted-equivalent` mode that combines 100 logical clicks into fewer official calls without modifying `Game.lastClick`.

### Golden Cookie automation

- Scans for Golden Cookies every 25 ms by default.
- Ignores wrath cookies by default and can include them through configuration.
- Coordinates with spell and mega-combo locks so automation cannot race a critical transaction.
- Feeds newly observed buffs directly into the complementary-combo planner.

### Live panel, controls, and observability

- Auto-start status plus Start, Stop, buyer, clicker, and Golden Cookie controls.
- Collapsible panel that can shrink to a single header row.
- Live FtHoF prediction queue and source-verification status.
- Dual-cast route, reserve progress, bank shortfall, planned Wizard tower sale, and queue-advance mana gate.
- Combo phase, remaining burst time, recovery debt, fast-purchase totals, and last purchase.
- One-click Predict, Safe cast, Auto combo, Dual cast, Godzamok, Temporary slot, and Recover controls.
- Detailed base decision logs, advanced transaction logs, last-decision inspection, and time-window decision statistics.

## Default behavior

The current release starts the runtime, purchase optimizer, clicker, Golden Cookie clicker, FtHoF predictor, automatic queue advancement, automatic complementary combos, dual-cast planner, and Godzamok planner by default.

These higher-risk or preference-sensitive options remain off by default:

- Wrath-cookie clicking
- Temporary Godzamok slotting
- Weighted-equivalent clicking
- Unknown-upgrade purchasing
- Generic DOM mode

Every destructive combo step is fail-closed: if the journal, source fingerprint, bank, magic, save state, buff window, or repurchase path cannot be verified, the script does not sell.

## Console API

The global API is `window.CPSOptimizer3`.

| Command | Purpose |
| --- | --- |
| `CPSOptimizer3.start(overrides)` | Start the complete v3.1 runtime. |
| `CPSOptimizer3.stop()` | Stop automation and attempt immediate safe recovery. |
| `CPSOptimizer3.once(overrides)` | Run one purchase decision when no transaction is locked. |
| `CPSOptimizer3.configure(options)` | Merge live base and `v3` configuration. |
| `CPSOptimizer3.getConfig()` | Return the complete effective configuration. |
| `CPSOptimizer3.startClicker(options)` | Start or reconfigure the fast clicker. |
| `CPSOptimizer3.stopClicker()` | Stop the clicker. |
| `CPSOptimizer3.toggleClicker()` | Toggle the clicker. |
| `CPSOptimizer3.getClickerStatus()` | Return click target, mode, attempts, accepted calls, and Hz. |
| `CPSOptimizer3.startGoldenCookieClicker(options)` | Start Golden Cookie scanning. |
| `CPSOptimizer3.stopGoldenCookieClicker()` | Stop Golden Cookie scanning. |
| `CPSOptimizer3.toggleGoldenCookieClicker()` | Toggle Golden Cookie scanning. |
| `CPSOptimizer3.getGoldenCookieClickerStatus()` | Return scanner settings, count, and errors. |
| `CPSOptimizer3.predictFtHoF(count)` | Predict the next spell or a future queue. |
| `CPSOptimizer3.castPredictedFtHoF()` | Safely cast a verified complementary prediction. |
| `CPSOptimizer3.recoverComboBuildings()` | Force an immediate recovery attempt. |
| `CPSOptimizer3.togglePanelMinimized(force)` | Collapse, expand, or toggle the panel. |
| `CPSOptimizer3.getAdvancedStatus()` | Return prediction, combo, reserve, purchase, clicker, and recovery state. |
| `CPSOptimizer3.getAdvancedLogs()` | Return v3 transaction logs. |
| `CPSOptimizer3.clearAdvancedLogs()` | Clear v3 transaction logs. |
| `CPSOptimizer3.getLastDecision()` | Return the latest economic decision. |
| `CPSOptimizer3.getLogs()` | Return base optimizer decision logs. |
| `CPSOptimizer3.getDecisionStats(minutes)` | Summarize recent decision outcomes. |
| `CPSOptimizer3.clearLogs()` | Clear base decision logs. |

Useful examples:

```js
// Inspect the next eight FtHoF outcomes.
CPSOptimizer3.predictFtHoF(8);

// Include wrath cookies.
CPSOptimizer3.configure({
  goldenCookieClicker: { includeWrathCookies: true }
});

// Enable temporary Diamond Godzamok slotting.
CPSOptimizer3.configure({
  v3: {
    godzamok: {
      enabled: true,
      autoSlotTemporarily: true,
      targetSlot: 0
    }
  }
});

// Use weighted-equivalent logical clicking.
CPSOptimizer3.configure({
  v3: {
    clicker: {
      targetClicksPerSecond: 100,
      mode: 'weighted-equivalent'
    }
  }
});

// Disable automatic dual casting while keeping prediction available.
CPSOptimizer3.configure({
  v3: { fthof: { dualCast: { enabled: false } } }
});
```

## Build and test

Requirements: Node.js and npm.

```bash
cd "3.0"
npm test
```

The test command runs 20 deterministic core tests and 25 mocked runtime transaction tests, rebuilds the final userscript, and performs a JavaScript syntax check.

Coverage includes prediction vectors, random-call ordering, exact coordinates, Dragonflight and season branches, purchase fallback, Wizard tower mana reduction, queue routing, reserve math, source fingerprint rejection, storage failure, sell and repurchase rollback, Pantheon restoration, ascension locks, hot reload cleanup, strict dual-cast ordering, orphan shimmer neutralization, and durable recovery debt.

## Project layout

- [`3.0/cookie-clicker-optimizer-3.0.user.js`](3.0/cookie-clicker-optimizer-3.0.user.js) - installable v3.1.0 userscript
- [`3.0/core.js`](3.0/core.js) - deterministic prediction and planning engine
- [`3.0/runtime.js`](3.0/runtime.js) - live game integration and transaction state machine
- [`3.0/build-userscript.js`](3.0/build-userscript.js) - reproducible userscript builder
- [`3.0/core.test.js`](3.0/core.test.js) - pure core regression suite
- [`3.0/runtime.test.js`](3.0/runtime.test.js) - mocked runtime and recovery suite
- [`3.0/README.md`](3.0/README.md) - detailed release documentation

## Compatibility and safety

- Targeted at the official Cookie Clicker web game and Grimoire source version `2.058`.
- Uses public game methods for buying, selling, casting, clicking, and gain recalculation.
- Does not modify cookies, magic, building counts, `Math.random`, or server traffic directly.
- Automatic FtHoF casting is disabled if the live algorithm fingerprint does not match.
- Recovery journals are isolated by page origin and save seed.
- Do not run multiple optimizer copies in one tab or run the same save concurrently in multiple tabs.

This is not a tiny autoclicker with a fancy panel. It is a deterministic, state-aware automation stack built to turn Cookie Clicker's most valuable mechanics into one coordinated growth machine.

## Official source references

- [Cookie Clicker](https://orteil.dashnet.org/cookieclicker/)
- [Main game source](https://orteil.dashnet.org/cookieclicker/main.js)
- [Grimoire source](https://orteil.dashnet.org/cookieclicker/minigameGrimoire.js)
- [Pantheon source](https://orteil.dashnet.org/cookieclicker/minigamePantheon.js)
