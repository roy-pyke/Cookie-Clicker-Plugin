# Cookie Clicker 2.0 Optimizer

This folder now contains both the math modeling layer and the browser runtime layer.

## File Structure

- `math-modeling-layer.js`: pure math/modeling layer that consumes a complete `gameState`.
- `math-modeling-layer.test.js`: Node tests for the math layer.
- `state-schema.v2.json`: state schema used by capture and modeling.
- `STATE_SCHEMA.md`: schema field notes.
- `MATH_MODELING_LAYER.md`: math-layer design notes.
- `runtime-adapter.js`: browser runtime source for capture, navigation, execution, panel, auto loop, and console API.
- `cookie-clicker-v2.user.js`: installable Tampermonkey/Violentmonkey userscript. It contains the math layer plus runtime adapter in one file.
- `build-userscript.js`: rebuilds `cookie-clicker-v2.user.js` from `math-modeling-layer.js` and `runtime-adapter.js`.
- `runtime-capture.test.js`: runtime capture tests.
- `runtime-executor.test.js`: runtime executor tests.
- `package.json`: test script.
- `RUNTIME_IMPLEMENTATION_DECISIONS.md`: implementation choices and rationale.

## Run Tests

From this folder:

```bash
npm test
```

Equivalent direct commands:

```bash
node math-modeling-layer.test.js
node runtime-capture.test.js
node runtime-executor.test.js
node runtime-audit.test.js
```

## Build Userscript

```bash
node build-userscript.js
```

This writes `cookie-clicker-v2.user.js`.

## Install Userscript

1. Open Tampermonkey or Violentmonkey.
2. Create a new script.
3. Paste the full contents of `cookie-clicker-v2.user.js`.
4. Save it.
5. Open `https://orteil.dashnet.org/cookieclicker/` or `https://orteil.dashnet.org/experiments/cookie/`.

The userscript metadata matches Cookie Clicker pages and uses `@grant none`.

## Default Safety

Default config has `dryRun=true`.

With `dryRun=true`, runtime capture, model evaluation, target opening, panel rendering, and logging are allowed. The runtime does not buy buildings, buy upgrades, click shimmers, cast spells, harvest garden plants, take stock loans, switch dragon aura, sell buildings, spend sugar lumps, or ascend.

The runtime also defaults to:

- `autoEnabled=false`
- `autoSpellEnabled=false`
- `autoGardenEnabled=false`
- `autoPantheonEnabled=false`
- `autoStockMarketEnabled=false`
- `autoDragonEnabled=false`
- `comboAutomationEnabled=false`
- `comboPlanningEnabled=true`
- `comboManualArmRequired=true`
- `comboAutoExecuteEnabled=false`
- `allowFtHoFCast=false`
- `allowFtHoFDualCast=false`
- `allowWizardTowerSellForDualCast=false`
- `allowGodzamokSell=false`
- `allowComboBuildingQuantityActions=false`
- `allowHighFrequencyClickBurst=false`
- `allowBulkBuildingBuyExecution=false`
- `allowSugarLumpSpend=false`
- `allowAscension=false`

Combo planning defaults:

```js
comboDecisionIntervalMs = 250
comboClickPollIntervalMs = 25
comboMaxClicksPerSecond = 80
comboMaxBurstSeconds = 15
comboAbortOnUnexpectedBuffChange = true
comboAbortOnPredictionMismatch = true
comboMinimumScoreToArm = 250
comboMinimumScoreToExecute = 500
godzamokDefaultSellAmount = 100
godzamokMaxTotalBuildingsSold = 600
godzamokMaxCpsContributionPerSoldBuilding = 0.05
godzamokMaxTotalCpsContributionSold = 0.20
godzamokProtectKeyBuildings = true
godzamokRebuildAfterBurst = true
wizardTowerMinKeep = 1
wizardTowerRestoreAfterDualCast = true
wizardTowerMaxSellForDualCast = 1000
goldenCookieNormalPolicy = "click_immediately"
goldenCookieComboPolicy = "smart_combo_timing"
goldenCookieHoldDuringComboSetup = true
goldenCookieAllowWrathDuringCombo = false
```

## Panel UI

The page shows a floating dark runtime panel. The header has three controls:

- `-`: collapse the panel into a `CC V2` pill with `dry` or `live` and the current non-idle combo phase.
- `▣`: toggle compact mode.
- `×`: hide the panel without stopping runtime activity.

When hidden, a `CC V2 hidden` restore pill remains visible. Clicking either pill restores the full panel. Collapse, hide, compact mode, selected tab, and drag position are persisted in `localStorage` under `CookieClickerV2Runtime.panelUiState`.

Tabs:

- `Main`: runtime, cookie economy, best candidate, and safety flags.
- `Combo`: combo phase, safe FtHoF readiness, active plan steps, and recovery status.
- `FtHoF`: prediction, magic, spell count, warnings, and `Refresh FtHoF`.
- `Actions`: grouped buttons for basic actions, automation, combo controls, and Active Combo Controls.
- `Audit`: compact decision audit, top candidates, warnings, and why-selected details.
- `Logs`: recent logs, action ledger, combo ledger, and copy/clear-log buttons.

Active Combo Controls:

- `Check FtHoF`: refresh non-mutating FtHoF prediction and open the FtHoF tab.
- `Check Buffs`: capture active buffs and open the Combo tab.
- `Click GC + Refresh`: click allowed golden-cookie-channel shimmers and refresh capture; wrath cookies remain blocked unless explicitly enabled.
- `Setup FtHoF-only`: enable only the conservative FtHoF-only flags while keeping `dryRun=true`.
- `Plan Safe FtHoF`: build a one-cast FtHoF-only plan only when a useful CpS buff, valuable exact/high FtHoF prediction, enough magic, and a clean plan are present.
- `Arm Safe FtHoF`: arm the safe FtHoF-only plan after revalidation.
- `Cast Armed FtHoF`: recapture, revalidate prediction, require a useful CpS buff, and reject Wizard Tower sells, Godzamok sells, click bursts, recovery, buys, and dual-cast plans.
- `Copy Combo Status`: copy current combo status JSON.
- `Export Ledgers`: copy action and combo ledgers and open the Logs tab.

`Safe Mode` is the panic button. It sets `dryRun=true`, stops the auto loop, stops any click burst, and disables risky combo/action flags.

Suggested workflow:

1. Click `Click GC + Refresh`.
2. Open `FtHoF` and check the next prediction.
3. Open `Combo` and confirm a useful CpS buff.
4. Click `Setup FtHoF-only`.
5. Click `Plan Safe FtHoF`.
6. Click `Arm Safe FtHoF`.
7. Click `Cast Armed FtHoF`.
8. Click `Export Ledgers`.
9. If anything looks wrong, click `Safe Mode`.

## Console API

Open browser devtools on the Cookie Clicker page and use:

```js
window.CookieClickerV2Runtime
```

Exposed API:

```js
window.CookieClickerV2Runtime.config
window.CookieClickerV2Runtime.config.allowBulkBuildingBuyExecution // false
window.CookieClickerV2Runtime.captureGameStateV2()
window.CookieClickerV2Runtime.runOnce()
window.CookieClickerV2Runtime.stop()
window.CookieClickerV2Runtime.getLastGameState()
window.CookieClickerV2Runtime.getLastModelResult()
window.CookieClickerV2Runtime.getLastExecutionResult()
window.CookieClickerV2Runtime.getRuntimeStatus()
window.CookieClickerV2Runtime.runComboPlannerOnce()
window.CookieClickerV2Runtime.armCombo()
window.CookieClickerV2Runtime.disarmCombo()
window.CookieClickerV2Runtime.abortCombo("manual abort")
window.CookieClickerV2Runtime.getComboStatus()
window.CookieClickerV2Runtime.getComboLedger()
window.CookieClickerV2Runtime.clearComboLedger()
window.CookieClickerV2Runtime.exportComboLedgerJSON()
window.CookieClickerV2Runtime.WebNavigator
window.CookieClickerV2Runtime.ActionExecutor
window.CookieClickerV2Runtime.logs
```

`allowBulkBuildingBuyExecution` is reserved for a future verified bulk-buy executor. It defaults to `false` and should not be enabled in this stage.

## Runtime Readiness And CpS Capture Notes

Runtime readiness accepts any of these Cookie Clicker states:

- `Game.ready === true`
- `Game.ready === 1`
- `Game.ObjectsById` is available with at least 20 building entries

If the Cookie Clicker `Game` object is not ready within 30 seconds, the runtime sets status to `error`, writes this message to logs, and shows it in the panel:

```text
Cookie Clicker Game object not ready after 30 seconds
```

`baseCps` is intended to represent long-term unbuffed CpS. `liveCps` represents current actual CpS and can include active buffs. `rawCps` uses explicit raw fields when available, otherwise it is estimated from building CpS or falls back to `Game.cookiesPs`.

When the runtime cannot determine an exact value and must fallback, it writes warning strings into `environmentState.captureWarnings`, including:

- `baseCps_fallback_to_Game.cookiesPs`
- `rawCps_estimated_from_buildings`
- `rawCps_fallback_to_Game.cookiesPs`

`lockedKnownUpgrades` capture is still heuristic-limited in this runtime step. It returns an empty array and adds a capture warning.

## Decision Audit

After `Run Model` or `Run Once`, the runtime builds a decision audit from the math model output. The panel shows:

- total candidate counts
- building / upgrade / wait / combo / chain counts
- top candidates
- why the best candidate was selected
- model warnings
- capture warnings

The console API returns the last audit:

```js
window.CookieClickerV2Runtime.getLastDecisionAudit()
```

Decision Audit does not rerun the math model. It only summarizes the latest model result.

## Action Ledger

The runtime records the most recent 100 decisions and execution results. Entries include source, dry-run state, action, candidate summary, expected cost/gain, before/after summaries, execution result, and diagnostics.

For building candidates, `candidateSummary` also includes `buyAmount`, `candidateKind`, `isBulkBuildingBuy`, and `realExecutionBlockedReason`.

Console API:

```js
window.CookieClickerV2Runtime.getActionLedger()
window.CookieClickerV2Runtime.clearActionLedger()
window.CookieClickerV2Runtime.exportActionLedgerJSON()
```

The panel shows the latest 5 ledger entries.

## Combo Orchestration Layer

The Combo Orchestration Layer adds active-play planning for third-ascension-style combo windows. It recognizes current buff windows, scores combo strength, exposes FtHoF prediction diagnostics, plans theoretical Wizard Tower dual-casts, builds protected Godzamok sell plans, recommends bounded click bursts, and records recovery plans for sold buildings.

Default safety:

- planning is enabled
- execution is disabled
- manual arm is required
- FtHoF casting is disabled
- Godzamok selling is disabled
- Wizard Tower selling is disabled
- high-frequency click burst is disabled

Console examples:

```js
window.CookieClickerV2Runtime.runComboPlannerOnce()
window.CookieClickerV2Runtime.getComboStatus()
window.CookieClickerV2Runtime.armCombo()
window.CookieClickerV2Runtime.abortCombo("manual abort")
window.CookieClickerV2Runtime.getComboLedger()
window.CookieClickerV2Runtime.exportComboLedgerJSON()
```

Exact flags needed for real combo execution:

```js
const runtime = window.CookieClickerV2Runtime
runtime.config.dryRun = false
runtime.config.comboAutomationEnabled = true
runtime.config.comboAutoExecuteEnabled = true
runtime.config.allowFtHoFCast = true
runtime.config.allowFtHoFDualCast = true
runtime.config.allowWizardTowerSellForDualCast = true
runtime.config.allowGodzamokSell = true
runtime.config.allowComboBuildingQuantityActions = true
runtime.config.allowHighFrequencyClickBurst = true
```

Enable these flags one at a time during real game verification. FtHoF automatic casting requires exact or high-confidence prediction. If seed or total spell count is missing, prediction confidence remains `"unknown"` and automatic casting stays blocked.

## Real FtHoF Prediction

`predictForceTheHandOfFate()` now simulates Cookie Clicker's Grimoire RNG path for Force the Hand of Fate. Exact prediction requires:

- `seed`
- `totalSpellsCast`
- `currentSeason`
- golden and wrath cookies on screen
- current magic and max magic
- Wizard Tower count and level
- FtHoF spell cost
- captured total building count for the Building Special branch

Diagnostic command:

```js
window.CookieClickerV2Runtime.debugPredictFtHoF()
```

This captures state, predicts the next and second FtHoF outcomes, and returns warnings without casting or mutating the game. `debugCompareFtHoFPredictionNonMutating()` intentionally reports that no non-mutating live comparison API is available; real comparison requires casting in an imported test save only.

## Combo Pipeline

`runComboPlannerOnce()` builds an ordered active combo plan. It does not cast, sell, click-burst, or recover by itself unless the combo is already armed and `comboAutoExecuteEnabled=true`.

Plan phases:

```text
IDLE
OBSERVING
READY_TO_ARM
ARMED
CASTING_FTHOF
CLICKING_FTHOF_SHIMMER
DUALCAST_TOWER_SELL
CASTING_SECOND_FTHOF
CLICKING_SECOND_FTHOF_SHIMMER
GODZAMOK_SELL
CLICK_BURST
RECOVERY
ABORTED
COMPLETE
```

Useful inspection commands:

```js
window.CookieClickerV2Runtime.runComboPlannerOnce()
window.CookieClickerV2Runtime.getActiveComboPlan()
window.CookieClickerV2Runtime.exportActiveComboPlanJSON()
window.CookieClickerV2Runtime.getComboStatus()
```

Each FtHoF cast step records `expectedSpellCountBeforeCast`, `expectedOutcome`, `expectedBackfire`, `expectedPredictionConfidence`, and `plannedPredictionOffset`. Immediately before any real cast, the runtime recaptures game state and compares the planned cast against recaptured `prediction.next`. This is intentional for the second cast: after the first cast advances `spellsCastTotal`, the planned second cast is the recaptured `prediction.next`; recaptured `prediction.second` is already the third cast. A wrong spell count blocks with `spell_count_mismatch_before_cast`, a wrong outcome/backfire blocks with `prediction_mismatch_before_cast`, and low confidence blocks with `prediction_confidence_too_low_before_cast`.

The runtime aborts before casting if the FtHoF prediction changes between arm and cast when `comboAbortOnPredictionMismatch=true`. It aborts if the active buff snapshot changes unexpectedly when `comboAbortOnUnexpectedBuffChange=true`. `abortCombo(reason)` stops click burst and runs recovery when a recovery plan exists.

## Chrome Canary Imported Save Testing

### Chrome Canary Verification Boundary

Destructive browser verification uses Chrome Canary only, with an isolated temporary profile and an imported copy of the save. Do not use Safari for destructive verification. Create a fresh timestamped `cookie-clicker-save-backup-YYYYMMDD-HHMMSS.txt` before each destructive Canary run.

Label browser artifacts by scope:

- `natural imported save` when the save is imported and not runtime-modified beyond userscript loading/configuration
- `Chrome Canary imported-copy runtime-assisted setup` when the imported copy is modified to make a specific runtime path testable
- `disposable controlled save` when the browser state is intentionally synthetic and not representative of the user's current save

FtHoF Canary result exports should include `wizardTowerCountTrace` from the execution result and action ledger. The trace records Wizard Tower count before candidate execution, after minigame navigation, before cast, after spell cast, after spawned shimmer click, and after the final snapshot.

Verification run: 2026-07-02 18:26 PDT.

Backup used:

```text
cookie-clicker-save-backup-20260702-182602.txt
```

The backup was extracted from the current regular Chrome Cookie Clicker local storage record because Chrome had `Allow JavaScript from Apple Events` disabled for direct `Game.WriteSave(1)` export. The selected save was 5,413 characters, started with the Cookie Clicker 2.058 save marker, ended with the encoded `!END!` marker, and imported successfully into Chrome Canary.

Chrome Canary was launched with an isolated temporary profile:

```bash
open -na "Google Chrome Canary" --args --remote-debugging-port=9223 --user-data-dir="/tmp/cookie-clicker-canary-profile-20260702-182602" --no-first-run --disable-sync https://orteil.dashnet.org/cookieclicker/
```

Userscript load method: Chrome DevTools Protocol console-equivalent evaluation of the rebuilt `cookie-clicker-v2.user.js`.

Command sequence used in the Canary imported copy:

```js
Game.ImportSaveCode(saveFromBackup)
// CDP evaluated cookie-clicker-v2.user.js
window.CookieClickerV2Runtime.captureGameStateV2()
window.CookieClickerV2Runtime.debugPredictFtHoF()
window.CookieClickerV2Runtime.runComboPlannerOnce()
window.CookieClickerV2Runtime.getActiveComboPlan()
window.CookieClickerV2Runtime.ActionExecutor.execute(fthofOnlyCandidate, beforeState, modelResult, fthofOnlyConfig)
window.CookieClickerV2Runtime.exportActionLedgerJSON()
window.CookieClickerV2Runtime.exportComboLedgerJSON()
```

Imported-copy confirmation:

- Chrome Canary loaded `0 cookies` before import.
- After import, Chrome Canary showed about `3.7 sextillion` cookies.
- Runtime capture had seed present, `totalSpellsCast=13`, `currentMagic=47`, `maxMagic=47`, and FtHoF cost `38`.
- `debugPredictFtHoF()` returned exact next `Click Frenzy` and exact second `Frenzy`.

Pre-fix dry-run planner result:

- `runComboPlannerOnce()` completed with `comboAutoExecuteEnabled=false`.
- The imported save was under the hard bank reserve, so the FtHoF combo candidate was blocked by `breaks hard reserve`.
- The active ordered plan incorrectly contained only a recovery step from the model's hypothetical recovery plan. That behavior is fixed by the Recovery Debt Boundary: a standalone recovery plan now requires actual runtime recovery debt.
- Because the planner did not expose an FtHoF step in this imported state, there was no browser active-plan FtHoF step to inspect for `expectedSpellCountBeforeCast`; this remains covered by regression tests and schema docs.

FtHoF-only real test result:

- Destructive action was performed only in Chrome Canary imported copy.
- Minimum destructive flags kept tower selling, Godzamok selling, combo building quantity actions, and high-frequency click burst disabled.
- Immediately before casting, `debugPredictFtHoF()` was re-run and matched exact next `Click Frenzy`, backfire `false`.
- `ActionExecutor.execute()` cast Force the Hand of Fate once and clicked the spawned golden shimmer.
- Spell count advanced from `13` to `14`.
- Runtime message: `FtHoF cast and spawned shimmer click verified`.
- Exported logs: `chrome-canary-fthof-only-result-20260702-182602.json`.
- The exported result showed Wizard Tower count `88` before execution and `89` after execution. Investigation found the minigame navigator could click the Wizard Tower product while opening the Grimoire, which buys one Wizard Tower. The runtime now opens minigames through the game API and treats product clicking as unsafe navigation.

Dual-cast result:

- Not run. The planner reported `towerDualCastPlan.possible=false` with reason `no_target_count_allows_second_cast`, and after the FtHoF-only test the imported copy no longer had enough magic for a second immediate cast.

Godzamok/recovery result:

- Godzamok selling was not run. The planner reported `godzamok_not_slotted`, and the task did not require a recovery-only destructive test.
- Existing recovery diagnostics were observed, but no Godzamok buildings were sold in this Canary verification.

Post-fix Canary verification run: 2026-07-02 19:14-19:18 PDT.

Godzamok sell -> click burst -> recovery:

- Result file: `chrome-canary-godzamok-result-20260702-191405.json`.
- Backup file: `cookie-clicker-save-backup-20260702-191405.txt`.
- Label: `Chrome Canary imported-copy runtime-assisted setup`.
- Natural imported save did not have Godzamok slotted. The run tried the Temple slot path, then used runtime-assisted slot setup inside the imported Canary copy.
- Sell plan excluded Cursor, Grandma, Temple, Wizard tower, and You.
- Sold and restored 1 each of Farm, Mine, Factory, Bank, and Shipment.
- Combo ledger recorded successful `sell_buildings_for_godzamok`, `high_frequency_click_burst`, and `combo_recovery` entries.

First FtHoF -> Wizard Tower sell -> second FtHoF -> recovery:

- Result file: `chrome-canary-dualcast-result-20260702-191808.json`.
- Backup file: `cookie-clicker-save-backup-20260702-191809.txt`.
- Label: `disposable controlled save`.
- Natural imported save had `towerDualCastPlan.reason = no_target_count_allows_second_cast` at 124 Wizard Towers.
- The run bought Wizard Towers in the imported copy from 124 to 236, set Grimoire magic to max because waiting for refill was not practical, and used a controlled recovery bank for full buyback.
- First FtHoF cast succeeded and clicked spawned shimmer; `wizardTowerCountTrace` stayed 236 before navigation, after navigation, before cast, after cast, after shimmer click, and after final snapshot.
- Wizard Tower sale lowered count from 236 to 11.
- Before the second cast, validation used recaptured `prediction.next`: planned second was `Frenzy`, recaptured `prediction.next` was `Frenzy`, and recaptured `prediction.second` was `Click Frenzy`, proving the second-cast check must not compare against recaptured second.
- Second FtHoF cast succeeded and clicked spawned shimmer; `wizardTowerCountTrace` stayed 11 through the cast and shimmer click.
- Recovery restored 225 Wizard Towers, returning the count to 236.
- Combo ledger recorded successful first `cast_spell`, `sell_wizard_towers_for_dualcast`, second `cast_spell`, and `combo_recovery` entries.

## Safari Imported Save Testing

Backup filename convention:

```text
cookie-clicker-save-backup-YYYYMMDD-HHMMSS.txt
```

The backup file must contain the exported save string exactly as exported. This section records the earlier Safari attempt only; current destructive browser verification uses Chrome Canary after importing a backup copy into:

```text
https://orteil.dashnet.org/cookieclicker/
```

Historical console sequence intended for the Safari imported copy:

```js
const runtime = window.CookieClickerV2Runtime
runtime.captureGameStateV2()
runtime.debugPredictFtHoF()
runtime.runComboPlannerOnce()
runtime.getActiveComboPlan()
runtime.armCombo()
runtime.getComboStatus()
```

For destructive checks in the imported copy, enable only the minimum flags for the specific action under test, then export the combo ledger:

```js
runtime.config.dryRun = false
runtime.config.comboAutomationEnabled = true
runtime.config.comboAutoExecuteEnabled = true
runtime.config.allowFtHoFCast = true
runtime.config.allowFtHoFDualCast = true
runtime.config.allowWizardTowerSellForDualCast = true
runtime.config.allowGodzamokSell = true
runtime.config.allowComboBuildingQuantityActions = true
runtime.config.allowHighFrequencyClickBurst = true
runtime.exportComboLedgerJSON()
```

Do not sync any destructive browser test state back over the original save. If there is any uncertainty about whether a browser action affects the original save or the imported browser copy, stop and use only the local backup/imported copy.

Safari verification attempt recorded on 2026-07-02:

- Created local backup: `cookie-clicker-save-backup-20260702-180452.txt`
- Backup was extracted from local Chrome Cookie Clicker storage and was not uploaded.
- Safari opened `https://orteil.dashnet.org/cookieclicker/` and loaded a fresh `0 cookies` game.
- Safari blocked Apple Events JavaScript with: `Allow JavaScript from Apple Events` must be enabled.
- Safari blocked Smart Search field bookmarklet JavaScript with: `Allow JavaScript from Smart Search field` must be enabled.
- No Safari userscript environment was available in the session.
- Destructive Safari actions were not run because importing the backup and injecting the rebuilt userscript could not be done without changing Safari Developer settings or manually pasting save data.

## Conservative Auto Mode

Conservative Auto Mode only applies when all are true:

- source is `auto_loop`
- `dryRun=false`
- `conservativeAutoEnabled=true`

It does not block manual `Run Once` and does not block dry-run observation.

When active, the runtime requires:

- same candidate for 2 captures by default
- recapture before execute
- price check before execute
- minimum candidate confidence
- hard reserve check
- action must be one of the normal non-combo real actions: `buy_building`, `buy_upgrade`, or `click_shimmer`

If a guard fails, no executor action is called. The blocked result is logged and added to the Action Ledger.

## Bulk Building Buy Safety

The math layer may still recommend buy10, buy100, buyMax, threshold buys, or other bulk building candidates. Decision Audit still shows these candidates, and with `dryRun=true` they can be observed and recorded in the Action Ledger.

With `dryRun=false`, the real executor only allows `buy_building` when `buyAmount=1`. Any building candidate with `buyAmount > 1`, `buyMax`, `buy_to_threshold`, or another bulk kind returns:

```text
blockedReason = bulk_buy_not_enabled
```

This is intentional. The real Cookie Clicker API semantics for bulk building purchases have not been verified on a live game, so this runtime does not implement true buy10, buy100, buyMax, threshold buys, DOM bulk clicks, or `Game.buyMode` bulk execution.

Until this limit is removed after real-game verification, do not run long real-money Auto sessions with `dryRun=false`. If the best candidate is buy10, buy100, buyMax, or threshold buy, keep `dryRun=true` or expect real execution to be blocked with `bulk_buy_not_enabled`.

## Golden Cookie Channel

Golden Cookie Channel is separate from the purchase decision loop and does not call the math model. It is off by default:

```js
window.CookieClickerV2Runtime.config.goldenCookieChannelEnabled // false
```

Panel button:

- `Toggle GC`

Console API:

```js
window.CookieClickerV2Runtime.startGoldenCookieChannel()
window.CookieClickerV2Runtime.stopGoldenCookieChannel()
window.CookieClickerV2Runtime.toggleGoldenCookieChannel()
window.CookieClickerV2Runtime.goldenCookieTick()
```

When enabled, it is still controlled by `dryRun`. With `dryRun=true`, it records planned shimmer clicks without clicking. With `dryRun=false`, it can click golden cookies and reindeer if enabled. Wrath cookies are not clicked by default.

## Capture Calibration

Capture Calibration checks whether runtime capture appears usable for the current real game state. It summarizes economy, buildings, upgrades, shimmers, minigames, safety flags, warnings, and problems.

Panel button:

- `Calibrate`

Console API:

```js
window.CookieClickerV2Runtime.runCaptureCalibration()
window.CookieClickerV2Runtime.getLastCaptureCalibrationReport()
```

Use calibration to inspect `baseCps`, `liveCps`, `rawCps`, building arrays, upgrade counts, shimmer capture, and minigame unlocked state before allowing real actions.

## Recommended First Real-Game Test Procedure

1. Install `cookie-clicker-v2.user.js`
2. Keep `dryRun=true`
3. Click Capture
4. Click Calibrate
5. Click Run Model
6. Read top candidates and why selected
7. Click Run Once while `dryRun=true`
8. Check Action Ledger
9. Turn `dryRun=false` only after the audit looks correct
10. Use manual Run Once before enabling Auto
11. If the best candidate is buy10, buy100, buyMax, or threshold buy, keep `dryRun=true` or expect real execution to be blocked with `bulk_buy_not_enabled`
12. Enable Toggle Auto only for short real-game trials
13. Stop immediately if ledger shows repeated blocked or unexpected actions

## Real Executable Actions

### Normal real executor scope

For ordinary non-combo automation, the only real actions intended for normal automatic use are:

- `buy_building` with `buyAmount=1`
- `buy_upgrade`
- `click_shimmer`

Ordinary bulk building buy remains blocked.

Each action captures a before summary and an after summary, then verifies that the expected state changed.

### Explicit combo executor scope

The runtime can execute the following combo actions only when `dryRun=false` and their explicit flags are enabled:

- `cast_spell` for Force the Hand of Fate
- `sell_wizard_towers_for_dualcast`
- `sell_buildings_for_godzamok`
- `high_frequency_click_burst`
- `combo_recovery`

These are not enabled by default. These combo actions are not part of the normal `allowedRealActions` purchase loop.

## Recovery Debt Boundary

Recovery debt means the runtime has concrete evidence that a sell has happened and needs cleanup:

- `runtimeState.comboRecoveryPlan` contains buildings to rebuild
- `runtimeState.comboRecoveryPlan` contains Wizard Towers to restore
- the combo ledger contains a successful unrecovered `sell_buildings_for_godzamok` or `sell_wizard_towers_for_dualcast` entry

The model may expose a hypothetical `recoveryPlan` while evaluating combo options, but that does not by itself create recovery debt. A recovery-only active plan is allowed only when recovery debt exists, and its reason is `recovery_debt_pending`. If no combo action is executable and no recovery debt exists, the active plan is null and status reports `no_combo_action_available`; the panel shows `No executable combo plan`.

## Blocked Or Not Supported Actions

These actions are currently blocked by default, require explicit combo gates, or return `not_supported` after navigation checks:

- `cast_spell`
- `sell_buildings_for_godzamok`
- `sell_wizard_towers_for_dualcast`
- `high_frequency_click_burst`
- `combo_recovery`
- `harvest_garden_target`
- `take_stock_market_loan`
- `switch_dragon_aura`
- sugar lump spending
- ascension

The runtime does not silently fail. Blocked and unsupported results are returned through `ActionExecutor`, written to logs, and shown in the panel.
