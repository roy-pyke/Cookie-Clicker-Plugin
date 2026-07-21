# Cookie Clicker CPS Optimizer v3.1.0

Version **3.1.0** is an autonomous Cookie Clicker growth and combo engine delivered as a single userscript. It does far more than click quickly: it models purchases, predicts the Grimoire's private random stream, routes future spells, reserves combo capital, executes dual casts, coordinates Godzamok, and treats every building sale as a recoverable transaction.

## Release artifact

Install [`cookie-clicker-optimizer-3.0.user.js`](cookie-clicker-optimizer-3.0.user.js). The stable filename and userscript identity allow in-place Tampermonkey updates; the metadata and runtime version are both `3.1.0`.

The public browser API is:

```js
window.CPSOptimizer3
```

The runtime starts automatically when Cookie Clicker and the page body are ready.

## What v3.1.0 does

### Economic purchase optimization

The buyer evaluates every recognizable building and upgrade as a next-action candidate. It combines immediate efficiency with a longer planning model instead of following a single payback rule.

The model considers:

- Current cookies, spendable cookies, baseline CpS, live CpS, and temporary buffs
- Passive, click, Golden Cookie, combo, wrinkler, season, ascension, minigame, and offline value
- Building `buy 1`, `buy 10`, configured bulk purchases, and useful ownership thresholds
- Price, marginal CpS, waiting time, payback, confidence, risk, reserve pressure, and planning-horizon value
- Automatic, Lucky, custom, or disabled reserves
- `growth` and `cps-rush` optimization goals
- Idle, active, or hybrid play styles
- Segmented ETA projections across expiring buffs

The fast purchase layer adds several practical guarantees:

- An affordable positive-CpS building is not rejected merely because its long-term payback exceeds a fixed horizon.
- A purchase is delayed only when a materially more efficient target is genuinely close.
- A bank that has stopped producing progress is released into the best safe growth candidate.
- Fresh ascensions bootstrap with efficient `100 / 10 / 1` building batches.
- Each tick has a strict time and action budget.
- Upgrades use the game's official `upgrade.buy()` path.
- Toggles, choice upgrades, vault entries, sugar-lump purchases, Chocolate Egg, Elder Pledge, and Elder Covenant are excluded from the fast safe-upgrade path.
- Buyer execution is suspended during critical spell, sale, and recovery transactions.

An optional selector-driven generic DOM adapter is also present for compatible incremental games, but Cookie Clicker integration is the enabled default.

### Deterministic Force the Hand of Fate prediction

The predictor recreates Cookie Clicker's private ARC4 `seedrandom` instance and official random-call order. It never patches `Math.random` and never consumes the game's live random stream.

Prediction input includes:

- `Game.version`
- Save seed
- `spellsCastTotal`
- Current season
- Whether at least 10 buildings are owned
- Active Dragonflight state
- Magic adept and Magic inept
- Supreme Intellect aura contribution, including Reality Bending
- Visible golden and wrath shimmer count
- Shimmer bounds for exact coordinates when available

Each cast is preceded by a fresh capture and comparison. The runtime also fingerprints critical Grimoire source operations. If the live implementation cannot be verified against the supported `2.058` algorithm, prediction remains visible but automatic casting is disabled.

The regression vector below is covered by tests:

```text
seed = nmoqq
season = none
BuildingsOwned = 11840
Supreme Intellect auraMult = 0.1
failChance = 0.1515

spell 25 -> Ruin (backfire)
spell 26 -> Frenzy
spell 27 -> Click Frenzy
```

Inspect predictions at any time:

```js
CPSOptimizer3.predictFtHoF();
CPSOptimizer3.predictFtHoF(8);
```

### Automatic queue advancement

Unwanted FtHoF outcomes do not permanently block automation. When the screen is clear and the transaction is safe, the runtime can cast Haggler's Charm to advance `spellsCastTotal` exactly once and then recompute the queue.

Haggler's Charm is used because its effect is narrowly limited to upgrade-price movement and its mana cost is far lower than FtHoF. Gambler's Fever Dream is intentionally excluded because it can asynchronously cast an uncontrolled spell.

Queue advancement searches ahead for the best adjacent bridge-and-finisher pair:

```text
Frenzy or Building Special -> Click Frenzy
```

The bridge is never burned. Advancement stops and holds the queue as soon as the pair is armed.

Mana recovery is optimized across the whole route. A skip normally waits until magic reaches at least 90% of maximum and aims to retain 80% after casting. The gate becomes stricter for multiple remaining skips and also reserves enough mana for an armed dual-cast sequence.

```js
CPSOptimizer3.configure({
  v3: {
    fthof: {
      autoAdvance: true,
      advanceMinMagicRatio: 0.90,
      advancePostCastMagicRatio: 0.80
    }
  }
});
```

### Complementary buff automation

Buff identity comes from structured game properties such as `buff.type.name`, `multCpS`, and `multClick`; localized display strings are never used for combo logic.

The default automatic FtHoF targets are:

- Click Frenzy
- Building Special
- Elder Frenzy, represented by `blood frenzy`

A cast is allowed only when the prediction and an active natural buff are different positive effects that can multiply each other. Casting the same Frenzy or Click Frenzy type again would only extend time, so the runtime skips it.

The single-cast transaction is:

1. Capture the active natural buff and current game state.
2. Refresh the prediction.
3. Confirm that the predicted effect is complementary.
4. Pause purchasing and Golden Cookie scanning.
5. Revalidate seed, cast count, magic, shimmers, Dragonflight, season, source fingerprint, and mutable game state.
6. Cast through the official Grimoire `M.castSpell()` API.
7. Identify only the newly created shimmer and verify its forced result.
8. Click it and verify that the expected buff appeared.
9. Release the lock or safely roll back the transaction state.

Building Special chooses its building through the normal live random stream when the shimmer is opened. If the result duplicates an already active building buff, the post-click verification prevents an unsafe Godzamok continuation.

Custom target list:

```js
CPSOptimizer3.configure({
  v3: {
    fthof: {
      positiveEffects: [
        'frenzy',
        'click frenzy',
        'building special',
        'blood frenzy'
      ]
    }
  }
});
```

### Dual-cast mega-combo engine

The dual-cast planner turns an adjacent bridge-and-finisher pair into one coordinated transaction.

The complete route is:

1. Find and arm `Frenzy or Building Special -> Click Frenzy`.
2. Reserve the recovery bank and freeze building ownership when the route requires it.
3. Cast and verify the bridge during a complementary natural buff.
4. Wait until the long buff approaches the configured 11.5-second tail.
5. Revalidate seed, spell count, live mana, predictions, buildings, bank, Godzamok, shimmers, and recovery storage.
6. Persist and read back a recovery journal.
7. Sell the minimum required Wizard towers plus any approved low-CpS Godzamok buildings.
8. Recompute Grimoire maximum magic and verify the second-cast price.
9. Cast the Click Frenzy finisher but hold its shimmer unopened.
10. Repurchase and verify every sold building.
11. Click the held finisher only after recovery is complete.
12. Run the click burst while the long CpS buff, Click Frenzy, and Devastation overlap.
13. Restore Pantheon state, clear the journal, and resume purchasing.

The Wizard tower planner models the mechanics correctly: selling towers does not create mana. It lowers maximum magic, clamps current magic, and reduces the FtHoF price. The engine enumerates legal tower counts to find the minimum sale that makes cast two payable.

Disable dual casting without disabling prediction:

```js
CPSOptimizer3.configure({
  v3: { fthof: { dualCast: { enabled: false } } }
});
```

### Refund-aware combo banking

The combo reserve guarantees that recovery does not depend on winnings that have not happened yet:

```text
required bank = max(0, gross buyback * 1.05 - guaranteed sale refunds)
                + 600 seconds of baseline unbuffed CpS
```

Important details:

- Buyback and refund estimates use conservative per-building rounding.
- The 5% factor is a price-safety buffer, not partial recovery.
- Temporary buffed CpS is excluded from emergency cash.
- The finisher shimmer is not clicked until 100% repurchase is complete.
- Projected combo income is disabled as a recovery funding source by default.

The panel shows reserve progress, bank shortfall, queue status, and the planned Wizard tower sale.

### Godzamok planning and execution

Godzamok sales are permitted only inside a verified Click Frenzy or Dragonflight window.

Default protection includes:

- Cursor
- Grandma
- Temple
- Wizard tower, except the mandatory dual-cast reduction
- You
- The three building types currently responsible for the most CpS

The planner sells the cheapest low-CpS contribution first while enforcing:

- At least 50 of an eligible building remain
- At most 5% estimated total CpS sacrifice
- A 600-building combo target
- A 1,000-building absolute combined cap
- A minimum estimated 1.25x post-sale click gain
- Full sale-refund-aware repurchase funding
- A 600-second baseline CpS emergency reserve

Diamond Godzamok is required for the mega-combo path. If Godzamok is already slotted, the engine uses it directly. Optional temporary slotting is disabled by default; when enabled, it requires at least two worship swaps, journals the original occupant, slots Godzamok into the configured slot, and restores the original spirit after the burst.

```js
CPSOptimizer3.configure({
  v3: {
    godzamok: {
      enabled: true,
      autoSlotTemporarily: true,
      targetSlot: 0
    }
  }
});
```

### Durable recovery and fail-closed safety

Before slotting a spirit or selling a building, the runtime writes a recovery journal to `localStorage` and immediately reads it back. The key is isolated by page origin and save seed.

The journal records sold quantities, original building counts, Pantheon state, recovery phase, and pending work. It is updated after every destructive step. If any update cannot be verified, the engine immediately attempts rollback and retains durable recovery debt when full restoration is not yet possible.

Recovery safeguards include:

- No sale when durable storage is unavailable
- No recovery spending during ascension or other non-mutable game states
- No journal reuse across different save seeds
- Idempotent building repurchase and Pantheon restoration
- Immediate rollback after sale, journal, gain-recalculation, or second-cast exceptions
- Orphan second-shimmer neutralization after failed dual-cast execution
- Automatic recovery on Stop, runtime error, and script hot reload
- Purchase and one-shot decision locks while recovery debt remains
- Manual emergency recovery

```js
CPSOptimizer3.recoverComboBuildings();
```

This recovery layer is the difference between an aggressive combo bot and a reckless one: the optimizer can sell hard because it has already proved how it will put everything back.

### Truthful fast clicking

The clicker uses `Game.ClickCookie()` and schedules against `Game.lastClick` with a 21 ms safety interval. Accepted clicks are counted from real changes to `Game.cookieClicks` or `handmadeCookies`, not from timer callbacks.

The live panel reports:

- Attempted official calls
- Accepted official calls
- Rolling five-second accepted calls per second
- Logical clicks
- Current mode and target rate

`official` mode respects the game's approximately 50 accepted-call-per-second ceiling. `weighted-equivalent` mode can represent 100 logical clicks through fewer official calls without modifying `Game.lastClick`; it is optional because one weighted call is not identical to multiple click hooks.

```js
CPSOptimizer3.configure({
  v3: {
    clicker: {
      targetClicksPerSecond: 100,
      mode: 'weighted-equivalent'
    }
  }
});
```

### Golden Cookie automation

The scanner runs every 25 ms by default and clicks natural Golden Cookies. Wrath cookies are excluded by default.

```js
CPSOptimizer3.configure({
  goldenCookieClicker: {
    includeWrathCookies: true
  }
});
```

During critical spell and mega-combo phases, the scanner is held so it cannot consume or confuse a transaction shimmer. Newly observed natural buffs are captured and sent directly to the complementary-combo planner.

### Control panel and diagnostics

The in-game panel provides:

- Runtime, optimizer, clicker, and Golden Cookie status
- Accepted click Hz and counters
- Current FtHoF prediction and source-verification state
- Upcoming prediction queue
- Queue-advance result and mana gate
- Armed dual-cast route
- Combo reserve, bank shortfall, and Wizard tower sale count
- Combo phase, remaining time, and recovery debt
- Fast-purchase count and latest purchase
- Predict, Safe cast, Auto combo, Dual cast, Godzamok, Temporary slot, and Recover buttons
- A minimize button that collapses the panel to one line

The optimizer also keeps detailed economic and transaction logs. Use `getAdvancedStatus()` for a complete machine-readable snapshot.

## Default configuration highlights

| Subsystem | Default |
| --- | --- |
| Runtime | On at startup |
| Purchase optimizer | On |
| Control interval | 50 ms |
| Fast purchase fallback | 750 ms |
| Clicker | On, 100 logical/s target, official mode |
| Golden Cookie scanner | On, 25 ms |
| Wrath cookies | Off |
| FtHoF prediction | On, depth 16 |
| Automatic complementary casting | On |
| Queue advancement | On |
| Dual casting | On |
| Godzamok planner | On |
| Temporary Godzamok slot | Off |
| Weighted-equivalent click mode | Off |
| Recovery price buffer | 5% |
| Emergency reserve | 600 seconds of baseline CpS |

## Console reference

```js
// Runtime
CPSOptimizer3.start();
CPSOptimizer3.stop();
CPSOptimizer3.once();
CPSOptimizer3.configure({});
CPSOptimizer3.getConfig();

// Clicker
CPSOptimizer3.startClicker();
CPSOptimizer3.stopClicker();
CPSOptimizer3.toggleClicker();
CPSOptimizer3.getClickerStatus();

// Golden Cookies
CPSOptimizer3.startGoldenCookieClicker();
CPSOptimizer3.stopGoldenCookieClicker();
CPSOptimizer3.toggleGoldenCookieClicker();
CPSOptimizer3.getGoldenCookieClickerStatus();

// Prediction, combos, and recovery
CPSOptimizer3.predictFtHoF(8);
CPSOptimizer3.castPredictedFtHoF();
CPSOptimizer3.recoverComboBuildings();
CPSOptimizer3.getAdvancedStatus();
CPSOptimizer3.getAdvancedLogs();
CPSOptimizer3.clearAdvancedLogs();

// Economic diagnostics
CPSOptimizer3.getLastDecision();
CPSOptimizer3.getLogs();
CPSOptimizer3.getDecisionStats(30);
CPSOptimizer3.clearLogs();

// Panel
CPSOptimizer3.togglePanelMinimized();
CPSOptimizer3.togglePanelMinimized(true);
CPSOptimizer3.togglePanelMinimized(false);
```

## Build and validation

```bash
cd "3.0"
npm test
```

The command:

1. Runs 20 deterministic core prediction and planning tests.
2. Runs 25 mocked runtime, transaction, rollback, and recovery tests.
3. Rebuilds the installable userscript.
4. Performs a final JavaScript syntax check.

The suite covers ARC4 prediction vectors, season and Dragonflight branches, exact coordinates, source fingerprinting, purchase fallback, the 613-Wizard-tower reduction vector, high-magic queue gating, refund-aware reserves, combined sale planning, strict `journal -> sell -> recompute -> cast -> buyback -> pop` ordering, Pantheon idempotence, ascension locks, hot reload cleanup, exception rollback, orphan shimmer removal, and durable recovery after failed buyback.

## Source layout

- [`core.js`](core.js) - pure prediction and planning logic
- [`runtime.js`](runtime.js) - live Cookie Clicker adapter and state machine
- [`build-userscript.js`](build-userscript.js) - deterministic userscript assembly
- [`core.test.js`](core.test.js) - core regression suite
- [`runtime.test.js`](runtime.test.js) - runtime and recovery suite
- [`package.json`](package.json) - version and test scripts
- [`cookie-clicker-optimizer-3.0.user.js`](cookie-clicker-optimizer-3.0.user.js) - generated installable release

## Compatibility and operating rules

- Supported official Grimoire source version: `2.058`.
- Do not enable multiple optimizer userscripts in the same game tab.
- Do not run the same save concurrently in multiple tabs.
- Keep wrath-cookie clicking off if your strategy requires selective wrath outcomes.
- Automatic casting fails closed when the live source fingerprint changes.
- The runtime uses official game methods for casting, buying, selling, clicking, and gain recalculation.
- It does not directly edit cookies, magic, building counts, the live random generator, or server traffic.

## Official source references

- [Cookie Clicker](https://orteil.dashnet.org/cookieclicker/)
- [Main game source](https://orteil.dashnet.org/cookieclicker/main.js)
- [Grimoire source](https://orteil.dashnet.org/cookieclicker/minigameGrimoire.js)
- [Pantheon source](https://orteil.dashnet.org/cookieclicker/minigamePantheon.js)
