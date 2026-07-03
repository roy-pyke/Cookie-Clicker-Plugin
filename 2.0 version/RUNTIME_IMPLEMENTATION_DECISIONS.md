# Runtime Implementation Decisions

## Chosen Approach

The installable browser file is `cookie-clicker-v2.user.js`, generated from:

- `math-modeling-layer.js`
- `runtime-adapter.js`

The generated userscript contains the full math model before the runtime adapter, so Tampermonkey and Violentmonkey can install it as a single file.

## Reason

This is better than making the userscript dynamically load or import the math layer.

Reasons:

- Tampermonkey installation is simpler because one file contains everything needed to run.
- Browser execution does not depend on Node `require()`.
- Browser execution does not depend on dynamic network import.
- Runtime tests can load the same generated userscript that the browser installs.
- The math layer remains unchanged and keeps its existing Node/browser UMD export.
- Runtime source remains readable in `runtime-adapter.js` instead of editing a generated 300KB userscript by hand.

## Safety Boundary

The runtime keeps game-state capture, model evaluation, navigation, and execution as separate steps:

```js
const gameState = captureGameStateV2();
const modelResult = mathModel.buildMathModel(gameState, runtimeOptions);
const candidate = modelResult.bestCandidate;
const executionResult = await ActionExecutor.execute(candidate, gameState, modelResult, runtimeConfig);
```

This separation makes the dry-run and blocked-action checks auditable.

## Normal Executor Scope

Normal executor scope is intentionally narrow. Combo executor scope is separate, gated, and disabled by default.

- `buy_building`
- `buy_upgrade`
- `click_shimmer`

This is the scope used by the ordinary purchase/shimmer path and conservative auto-loop allow-list. `buy_building` remains limited to `buyAmount=1`.

Complex actions are represented in the executor but blocked by default, gated as explicit combo actions, or returned as `not_supported` after navigation checks. This prevents unsafe actions such as spell casting, Godzamok selling, Wizard Tower selling, stock loans, dragon aura switching, sugar lump spending, and ascension from becoming executable accidentally.

## Combo Execution Safety Boundary

Combo planning is model-side and pure. The math layer can recognize active buffs, score combo windows, expose FtHoF prediction diagnostics, plan Wizard Tower dual-casts, plan Godzamok sells, and produce recovery plans, but it does not read DOM, click, cast, sell, buy, or mutate the live game.

Combo execution is runtime-side only. The runtime requires explicit config gates for every risky action. Automatic FtHoF casting requires exact or high-confidence prediction; if seed or total spell count is missing, prediction confidence remains `unknown` and automatic casting is blocked.

Ordinary bulk building buy remains disabled for normal purchase candidates. Combo building quantity actions are separate helper paths used only for combo recovery, Godzamok, and Wizard Tower dual-cast restoration/selling, and they require `allowComboBuildingQuantityActions=true` plus `dryRun=false`.

Explicit combo actions can execute only with `dryRun=false` and their dedicated gates:

- `cast_spell` requires `autoSpellEnabled=true` and `allowFtHoFCast=true`.
- Dual-cast requires `allowFtHoFDualCast=true` and `allowWizardTowerSellForDualCast=true`.
- Wizard Tower selling and Godzamok selling require `allowComboBuildingQuantityActions=true`.
- Godzamok selling requires `allowGodzamokSell=true`.
- Click burst requires `allowHighFrequencyClickBurst=true`.
- Recovery can only run from an active recovery plan or explicit combo recovery candidate.

Recovery is mandatory after combo sells. Runtime sell actions schedule recovery plans, abort stops the click burst only when recovery debt exists, and recovery buys buildings back one at a time through verified quantity helpers.

Default config cannot sell, cast, or click-burst: `dryRun=true`, combo auto-execution is off, manual arm is required, FtHoF casting is off, Godzamok selling is off, Wizard Tower selling is off, and high-frequency click burst is off.

## Recovery Debt Boundary

Recovery debt exists only when the runtime has concrete evidence of an unrecovered sell:

- `runtimeState.comboRecoveryPlan` has buildings to rebuild
- `runtimeState.comboRecoveryPlan` has Wizard Towers to restore
- the active combo ledger contains a successful `sell_buildings_for_godzamok` or `sell_wizard_towers_for_dualcast` entry without a later successful `combo_recovery`

The model's hypothetical `recoveryPlan` is not recovery debt. The planner appends model recovery after planned sell steps, but it does not emit a standalone `RECOVERY` step from a hypothetical plan. A recovery-only plan is allowed only for actual debt and uses reason `recovery_debt_pending`; otherwise no executable combo action produces a null active plan with `no_combo_action_available`.

## Chrome Canary Verification Boundary

Destructive browser verification uses Chrome Canary with an isolated imported save copy. A fresh timestamped save backup is required before each destructive run. Browser result labels must state whether the run used a `natural imported save`, `Chrome Canary imported-copy runtime-assisted setup`, or `disposable controlled save`.

Canary FtHoF exports include Wizard Tower count trace fields around navigation, cast, shimmer click, and final snapshot so an accidental product-click building purchase is visible immediately.

## Deterministic FtHoF Prediction Boundary

The FtHoF predictor is pure and model-side. It implements the Cookie Clicker Grimoire spell path from `minigameGrimoire.js`: `Math.seedrandom(Game.seed + '/' + M.spellsCastTotal)`, fail chance modifiers, shimmer construction RNG consumption, success/fail choice lists, and season sprite RNG shifts.

Required live fields are the save seed, total Grimoire spell count, current season, golden/wrath shimmers on screen, current/max magic, Wizard Tower count/level, FtHoF cost, total building count, Magic adept/inept state, Dragonflight state, and Supreme Intellect aura multiplier.

The predictor never casts and never reads DOM. Casting remains runtime-only and requires explicit flags. When `comboAbortOnPredictionMismatch=true`, the runtime recaptures and re-predicts before a planned cast; an outcome, backfire, spell count, or confidence mismatch aborts before casting.

## FtHoF Revalidation Before Cast

Initial combo planning can use both `prediction.next` and `prediction.second`: the first FtHoF step records `prediction.next`, and a planned dual-cast step records the initially planned `prediction.second`.

Before every actual FtHoF cast, the runtime captures fresh game state and predicts from the current live spell count. After the first FtHoF cast, Cookie Clicker increments the Grimoire spell count, so the planned second cast is now the recaptured `prediction.next`; recaptured `prediction.second` is already the third cast and must not be used for second-cast validation.

Each FtHoF step stores `expectedSpellCountBeforeCast`, `expectedOutcome`, `expectedBackfire`, `expectedPredictionConfidence`, and `plannedPredictionOffset`. The spell count check prevents stale or shifted plans, and any mismatch blocks before `castSpell()` is called.

## Runtime Panel UI Boundary

The runtime panel render path is passive. `renderPanel()` reads cached runtime state, logs, ledgers, config, and UI state; it does not capture game state and does not run the math model.

Panel buttons are explicit action boundaries. Capture, model, prediction, golden-cookie refresh, combo planning, arming, casting, copy, and ledger actions run only from button handlers or the public API methods behind those buttons.

Collapse and hide are UI-only states. They do not call `stop()`, do not disable automation, and do not change combo state.

`Safe Mode` is the panic action. It sets `dryRun=true`, stops automation/click burst activity, and disables risky combo/action flags. `Stop` remains the direct runtime stop button.

Panel UI state is stored in `localStorage` under `CookieClickerV2Runtime.panelUiState`. Storage failures are ignored so the runtime can keep operating.

No external UI library, font, stylesheet, image, or asset is used. All panel CSS is generated inside `runtime-adapter.js` and scoped to `#cookie-clicker-v2-runtime-panel`.

## Wizard Tower Dual-Cast Formula Boundary

Wizard Tower max magic uses the live Grimoire formula:

```text
floor(4 + wizardTowers^0.6 + log((wizardTowers + (level - 1) * 10) / 15 + 1) * 15)
```

FtHoF cost uses the live spell cost formula:

```text
floor((10 + maxMagic * 0.6) * (1 - 0.1 * SupremeIntellectAuraMult))
```

Dual-cast planning is pure and searches target Wizard Tower counts after the first cast, choosing the smallest sale that makes the second FtHoF affordable while respecting `wizardTowerMinKeep` and `wizardTowerMaxSellForDualCast`.

Wizard Tower selling is intentionally separate from Godzamok selling. Godzamok default sell planning never sells Cursor, Grandma, Temple, Wizard Tower, or You, and the dual-cast runtime action has its own flags and recovery path.

## Test Strategy

The runtime tests load `cookie-clicker-v2.user.js` in a VM with mocked `window.Game` and mocked DOM APIs.

This verifies the installable userscript directly instead of testing a separate Node-only shim.
