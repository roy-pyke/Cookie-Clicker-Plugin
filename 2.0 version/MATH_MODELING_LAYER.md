# Cookie Clicker 2.0 数学建模层

本文档记录 `math-modeling-layer.js` 的当前实现契约。该层只做离线数学建模、候选评分、状态转移模拟和诊断输出，不接入网页，不读写 DOM，不执行购买、点击、施法或出售动作。

## 入口与边界

```js
const mathModel = require("./math-modeling-layer.js");
const result = mathModel.buildMathModel(gameState, options);
```

`buildMathModel(gameState, options)` 保持稳定入口。输入是完整 `gameState` 快照，输出保持原有顶层结构：

```text
modelVersion
generatedAt
normalizedGameStateSummary
economyModel
priceModel
buildingModel
upgradeModel
achievementMilkModel
buffModel
shimmerModel
bankReserveModel
grandmapocalypseModel
pantheonModel
grimoireModel
gardenModel
stockMarketModel
dragonModel
sugarLumpModel
seasonModel
ascensionModel
candidateState
searchResult
bestCandidate
diagnostics
```

额外导出的离线建模接口：

```text
normalizeGameState
estimateTimeToAfford
buildIncomeProjectionSegments
createCompactSimulatedState
cloneSimulatedState
applySimulatedAction
deriveModelsForSimulatedState
diffModelStates
simulateCandidateTransition
```

## 总体计算流

```text
gameState
  -> normalizeGameState()
  -> buffModel
  -> economyModel with incomeProjectionSegments
  -> achievementMilkModel
  -> priceModel
  -> buildingModel
  -> upgradeModel
  -> shimmerModel
  -> bankReserveModel
  -> minigame / season / ascension models
  -> rootSimulatedState
  -> candidateState with typed scoring
  -> rederived beam search
  -> bestCandidate + diagnostics
```

`liveCps` 只进入短期窗口和分段收入判断。长期 ROI、payback、terminal CpS value 和储备目标使用 `baseCps` 或由 `baseCps` 推导的长期模型值，避免 Frenzy 等短期 buff 污染长期回本判断。

## 储备模型与等待评分

`bankReserveModel` 同时输出软储备、硬储备、目标来源和候选级储备影响。

核心储备目标：

```text
luckyReserveTarget = 6000 * baseCps
frenzyLuckyReserveTarget = 42000 * baseCps
comboReserveTarget = combo active ? 12000 * baseCps : 0
chainReserveTarget = valuable unaffordable or locked chain target cost cap
manualReserveTarget = bankReserveState.targetCookies
```

Get Lucky、Golden Cookie 捕获率、combo 状态和 upgrade chain 会改变各目标权重。高 ascension pressure 会压缩自动推导的储备目标，并在 `reserveDiagnostics.ascensionCompression`、`reserveDiagnostics.hardReserveCompression` 和 `compressionReason` 中记录原因。用户显式提供的 `hardReserve` 不被压缩。

候选会被标注为：

```text
isReserveConsuming
isReserveRestoring
reserveTarget
reserveShortfallBefore
reserveShortfallAfter
reserveRecoveryValue
reservePenalty
breaksHardReserve
breaksSoftReserve
```

消费型候选包括建筑购买、升级购买、chain 推进、有成本的 aura 切换、贷款、施法和 Godzamok 出售。恢复型候选主要是 wait/reserve 类候选，例如 `wait:lucky-reserve`、`wait:frenzy-lucky-reserve`、`wait:combo-preparation`、`wait:next-chain-upgrade:*`。

规则：

- 恢复型等待按等待期间收入投影 bank，不因已有 shortfall 自动触发 hard/soft reserve 阻断。
- 消费型候选会计算 Lucky loss、Frenzy Lucky loss、combo readiness loss、chain delay cost 和 safety margin loss。
- `breaksHardReserve` 默认被 safety rule 阻断。
- `breaksSoftReserve` 进入评分惩罚，但在 `neverSpendBelowHardReserve: false` 或候选未破 hard reserve 时不必然阻断。
- 等待候选的 `reserveRecoveryValue`、`expectedLuckyRecovery`、`expectedComboReadinessRecovery` 和 `safetyMarginValue` 是正向收益。
- 等待候选仍有 `waitOpportunityCost` 和 `delayedPurchaseOpportunityCost`，用于避免无意义等待。

## 状态转移模拟器

数学层维护一个 compact simulated state，供候选生成和 beam search 离线推演。

`createCompactSimulatedState(normalized, modelState)` 生成的核心字段：

```text
cookies
bank
baseCps
liveCps
rawCps
cookiesPerClick
buildingCounts
buildingPrices
buildingLevels
ownedUpgradeKeys
visibleUpgradeKeys
normalAchievementCount
milk
kittenMultiplier
comboReadiness
goldenCookieCaptureRate
wrinklerStoredCookies
currentMagic
sugarLumps
ascensionPressure
thresholdHistory
elapsedTime
```

支持的离线动作：

```text
buy_building
buy_upgrade
wait / reserve / wait_for_lucky_reserve / wait_for_frenzy_lucky_reserve
wait_for_combo_preparation
wait_for_next_chain_upgrade
click_shimmer
cast_spell
sell_buildings_for_godzamok
harvest_garden_target
take_stock_market_loan
switch_dragon_aura
prepare_ascension
observe
```

`simulateCandidateTransition(simulatedState, candidate, context)` 返回：

```text
simulatedState
beforeModel
afterModel
transitionResult
```

`transitionResult` 包含：

```text
action
cost
elapsedTime
beforeSummary
afterSummary
directCpsGain
effectiveCpsGain
clickGain
shimmerEVGain
comboReadinessChange
achievementGain
milkGain
kittenGain
upgradeUnlockGain
chainUnlockGain
buildingSpecialEVChange
godzamokFuelChange
ascensionRouteChange
thresholdCrossed
unlocks
chainUnlocks
gainSource
riskFlags
explanation
```

`gainSource` 标明收益来源：

```text
state_diff
registry
heuristic
diagnostic
```

建筑、升级和阈值相关收益优先通过前后 state diff 计算。缺少精确信息时使用标记为 `heuristic` 的规则，并保留 risk/confidence 信息。

## Simulated Derivation Depth

`deriveModelsForSimulatedState(simulatedState, context)` 从 compact state 重新派生长期和短期模型。返回字段包括：

```text
cookies
bank
baseCps
liveCps
rawCps
longTermBaseCps
shortTermLiveCps
cookiesPerClick
effectiveClickCps
longTermClickCps
shortTermClickCps
rawBuildingCps
buildingCounts
buildingPrices
buildingEffectiveCps
buildingCpsContribution
ownedUpgradeKeys
visibleUpgradeKeys
normalAchievementCount
milk
kittenMultiplier
shimmerEV
comboReadiness
wrinklerValue
ascensionPressure
reserveStatus
confidence
riskFlags
derivationSources
```

派生顺序：

```text
1. rawBuildingCps[id] = buildingCounts[id] * BASE_BUILDING_CPS[id] * (1 + buildingLevels[id] * 0.01)
2. ownedUpgradeKeys 通过 UPGRADE_EFFECT_LIBRARY 和 resolver 派生 registryUpgradeMultiplierEffects
3. buildingEffectiveCps 应用 building tier、synergy、Garden building modifier、Dragon/Pantheon building modifier；不应用短期 Golden Cookie CpS buff
4. milk 使用 simulatedState.milk，否则 normalAchievementCount * 0.04，再应用 Garden/Pantheon milk modifier
5. kittenMultiplier 从 simulatedState.kittenMultiplier 开始，并按 owned kitten upgrade effects 与 milk 重算
6. longTermBaseCps = sum(buildingEffectiveCps) * global upgrades * kittenMultiplier * Garden/Dragon/Pantheon/Heavenly approximations
7. shortTermLiveCps 从 longTermBaseCps 开始，只应用 active cps buffs、negative buffs、loan buffs/debuffs
8. cookiesPerClick 应用 click upgrades、Dragon/Garden/Pantheon click modifiers
9. longTermClickCps 与 shortTermClickCps 分离，Click Frenzy / Dragonflight 只进入 shortTermClickCps
10. shimmerEV 使用 goldenCookieCaptureRate、golden upgrade effects、bank reserve 和 baseCps 的 heuristic route value
11. comboReadiness 是对象，包含 score、currentComboActive、clickBuffActive、cpsBuffActive、godzamokSlotted、fthofCastable、magicEnough、gardenHarvestReady、loanAvailable、bankReserveSatisfied
12. wrinklerValue 包含 totalSuckedCookies、totalRewardIfPopped、holdValue、popNowValue、visibleCpsLoss、longRunEffectiveCpsGain
13. ascensionPressure 使用当前 ascension model 的值
```

`derivationSources` 标明每块来源，例如 `formula`、`registry`、`state_diff`、`heuristic` 或 `unknown`。Frenzy、Clot、Elder Frenzy、Dragon Harvest、Building Special、Click Frenzy 不进入 `longTermBaseCps`。

## 建筑批量收益与阈值候选

建筑候选类型：

```text
buy1
buy10
buy100
buyMax
buy_to_threshold
buy_to_upgrade_unlock
buy_to_achievement
buy_to_combo_count
```

`buy1`、`buy10`、`buy100` 和 `buyMax` 使用几何价格序列计算真实总成本。收益通过模拟购买前后差分得到，包含：

```text
directCpsGain
effectiveCpsGain
achievementGain
milkGain
kittenGain
unlockGain
chainGain
comboEVGain
thresholdCrossed
transitionDiff
```

阈值来源会合并去重：

```text
STANDARD_BUILDING_THRESHOLDS
buildingState.nextBuildingThresholds
upgradeState.nextUnlocks.buildingThresholdUnlocks
achievementMilkState.nextAchievementTargets
lockedKnownUpgrades.unlockCondition
upgrade candidate prerequisiteActions
Godzamok recommended sell plan
```

阈值候选保留 `thresholdTarget`、`thresholdCrossed`、`unlocks`、`candidateKind` 和原始 `reason`。如果需要购买的数量超过 `maxExecutableThresholdBuyAmount`，候选仍保留用于诊断，但默认不可执行。

## Upgrade Effect Registry Precision

升级候选由 `UPGRADE_EFFECT_LIBRARY`、`resolveUpgradeEffect()`、`applyUpgradeEffectModel()` 和 `buildUpgradeEffectBreakdown()` 建模。固定匹配顺序如下，不能交换：

```text
1. explicit upgrade.effectModel
2. explicit upgrade.effectType
3. exact id match in UPGRADE_EFFECT_LIBRARY
4. exact lowercase name match in UPGRADE_EFFECT_LIBRARY
5. boolean flags: isKittenUpgrade / isGoldenCookieUpgrade / isResearch / isSeasonal / isHeavenly / isToggle / isFortune / isCookieUpgrade
6. upgrade.type
7. lowercase name parser
8. unknown fallback
```

每个 resolved effect model 输出：

```text
effectType
source
confidence
multiplier
affectedBuildings
formula
reason
riskFlags
blockedReason
```

`UPGRADE_EFFECT_LIBRARY` 目前包含这些 exact lowercase name entries：

```text
kitten helpers
kitten workers
kitten engineers
kitten overseers
kitten managers
lucky day
serendipity
get lucky
a golden idol
lucky digit
lucky number
lucky payout
bingo center/research facility
specialized chocolate chips
designer cocoa beans
ritual rolling pins
underworld ovens
one mind
exotic nuts
communal brainsweep
arcane sugar
elder pact
golden switch
shimmering veil
```

支持的 effect types 和公式：

```text
global_cps_multiplier:
  directCpsGain = baseCps * (multiplier - 1)
  effectiveCpsGain = directCpsGain
  terminalCpsValue = directCpsGain * terminalCpsValueSeconds
  horizonIncomeGain = directCpsGain * max(0, planningHorizonSeconds - timeToAfford)

building_tier_multiplier:
  affectedCps = sum(buildingEffectiveCps[id] for affectedBuildings)
  directCpsGain = affectedCps * (multiplier - 1)
  futureMarginalGainChange = directCpsGain * 0.1 * terminalCpsValueSeconds
  if affectedBuildings is empty, direct gain is 0, confidence becomes heuristic, and missing_gain is added

synergy_upgrade:
  with baseBuilding and boostedBuilding:
    directCpsGain = baseAffectedCps * (0.001 * boostedCount) + boostedAffectedCps * (0.05 * baseCount)
  with one building:
    directCpsGain = buildingEffectiveCps[id] * 0.05 and confidence is parsed
  with no building:
    directCpsGain = baseCps * 0.02, confidence is heuristic, and missing_gain is added
  futureMarginalGainChange = directCpsGain * 0.25 * terminalCpsValueSeconds

kitten_milk_multiplier:
  newKittenMultiplier = currentKittenMultiplier * (1 + milk * kittenFactor)
  directCpsGain = baseCps * (newKittenMultiplier / currentKittenMultiplier - 1)
  kittenGain = directCpsGain * terminalCpsValueSeconds
  futureMarginalGainChange = marginalCpsGainFromOneAchievement * terminalCpsValueSeconds

golden_cookie_upgrade:
  Lucky day: frequency weight 0.15, luckyValueGain = baseCps * 600, comboOverlapGain = baseCps * 300
  Serendipity: frequency weight 0.15, luckyValueGain = baseCps * 900, comboOverlapGain = baseCps * 450
  Get Lucky: duration weight 1.0, frenzyLuckyValueGain = baseCps * 42000 * captureRate * 0.15, comboOverlapGain = baseCps * 1800, reserveTargetChange = 42000 * baseCps
  A golden idol / Lucky digit / Lucky number / Lucky payout use fixed shimmerEVGain and comboEVGain values
  generic golden cookie upgrade: shimmerEVGain = baseCps * 600 * captureRate, comboEVGain = baseCps * 300 * captureRate

research_upgrade:
  researchRouteGain = baseCps * 900
  wrinklerEVGain = baseCps * 600
  unlockGain = baseCps * 300
  chainCpsGain = baseCps * 0.01
  grandmapocalypseRouteValue = researchRouteGain + wrinklerEVGain + unlockGain
  One Mind, Communal Brainsweep, Elder Pact, or inactive-stage research adds grandmapocalypse_transition

season_drop:
  seasonRouteGain = baseCps * 600
  achievementGain = marginalCpsGainFromOneAchievement * 600
  collectionProgressGain = baseCps * 300

heavenly_upgrade:
  heavenlyRouteGain = max(cookiesBakedAllTime, baseCps * 3600) * 0.005
  ascensionRouteGain = heavenlyRouteGain
  nextRunValue = heavenlyRouteGain

toggle_upgrade:
  confidence = unsafe
  riskFlags includes unsafe_toggle
  executable false by default
  blockedReason = "toggle upgrades are non-executable by default"

click_upgrade:
  clickGain = effectiveClickCps * max(0.05, multiplier - 1)
  clickFrenzyValue = clickGain * 777 * 10
  godzamokComboValue = clickGain * currentGodzamokClickMultiplier * 10
  comboEVGain = clickFrenzyValue + godzamokComboValue
  strategicValue = clickGain * terminalCpsValueSeconds + comboEVGain

unknown_upgrade:
  confidence = unknown
  riskFlags includes unknown_upgrade_effect
  executable false
  blockedReason contains "unknown upgrade effect"
```

Golden cookie upgrades are preserved even when `directCpsGain` is 0 because their value lives in shimmer EV, combo EV, Lucky value and reserve target changes. Unknown and toggle upgrades stay visible in `upgradeCandidates`, `scoreAudit`, and `diagnostics.whyBlocked`.

## Typed Candidate Scoring

所有候选在 `applyCandidateScoring` 中先补齐统一字段，再按类型评分：

```text
production -> building
upgrade -> upgrade
chain -> explicit chain and threshold chain
wait -> reserve and timing waits
combo -> shimmer, Godzamok, FtHoF, garden, loan, aura
diagnostic -> unknown or unsafe
```

通用候选字段：

```text
cost
timeToAfford
timeToComplete
directCpsGain
effectiveCpsGain
clickGain
chainGain
unlockGain
achievementGain
milkGain
kittenGain
shimmerEVGain
comboEVGain
wrinklerEVGain
ascensionRouteGain
strategicValue
bankAfterPurchase
reservePenalty
opportunityCost
riskPenalty
confidencePenalty
paybackTime
horizonNetValue
roi
rawScore
normalizedScore
executionPriority
score
confidence
reason
riskFlags
blockedReason
scoreBreakdown
```

Production scoring 正向项：

```text
horizonIncomeGain
terminalCpsValue
chainGain
unlockGain
achievementMilkValue
futureMarginalGainChange
shimmerEVChange
comboReadinessChange
```

Upgrade scoring 正向项：

```text
horizonIncomeGain
terminalCpsValue
clickGain
chainUnlockValue
achievementMilkValue
shimmerEVChange
comboEVChange
researchRouteGain
seasonRouteGain
heavenlyRouteGain
futureMarginalGainChange
```

Chain scoring 正向项：

```text
completedChainValue
partialProgressValue
intermediateProductionGain
unlockDepthReductionValue
targetUpgradeValue
achievementMilkKittenValue
```

Wait scoring 正向项：

```text
targetValue
reserveRecoveryValue
expectedLuckyRecovery
expectedComboReadinessRecovery
safetyMarginValue
chainCompletionPotential
timingAlignmentValue
incomeEarnedWhileWaiting
```

Combo scoring 正向项：

```text
expectedBurstCookies
clickMultiplierValue
cpsMultiplierValue
remainingComboWindowValue
godzamokGain
spellValue
harvestValue
loanValue
bankProtectionValue
```

负向项包括 price cost、reserve penalty、opportunity cost、wait opportunity cost、risk penalty、confidence penalty 和 ascension horizon compression。`rawScore` 是正向总和减负向总和。`normalizedScore` 按成本缩放，wait/combo 使用更低成本指数以避免零成本或短等待被错误淹没。

`executionPriority` 用于同分或相近分排序。当前优先级按模式和候选语义区分，例如 active combo 中的可执行 combo 优先，reserve shortfall 下的恢复型 wait 优先，purchase/upgrade/chain 再按 normalized score 排序。

## Rederived Beam Search

`runShortHorizonSearch` 使用 `algorithm: "beam_search_rederived"`。第一层使用 `candidateState.allCandidates` 中已评分且通过安全筛选的候选。第二层及以后从 simulated node 重新生成候选，而不是复用根节点候选。

Search node 结构：

```text
simulatedState
modelSummary
path
elapsedTime
cookies
bank
baseCps
liveCps
reserveStatus
ownedUpgradeKeys
visibleUpgradeKeys
buildingCounts
achievementCount
milk
kittenMultiplier
comboReadiness
ascensionPressure
cumulativeCost
cumulativeGain
cumulativeRisk
confidence
activeRisks
score
explanation
```

每个节点会重新派生：

```text
buy1 / buy10 building candidates
visible upgrade candidates
threshold-unlocked upgrade candidates
reserve wait candidate
```

路径评分包含：

```text
finalCookiesValue
projectedIncome
terminalBaseCpsValue
reserveSatisfactionValue
chainCompletionValue
achievementValue
comboReadinessValue
ascensionRouteValue
- cumulativeCost
- riskPenalty
- confidencePenalty
```

`searchResult` 输出：

```text
algorithm
depth
beamWidth
expandedNodeCount
truncated
truncationReason
bestPath
bestCandidate
pathAudits
rootCandidateSummary
perDepthCandidateSummaries
finalNodeSummary
paths
explanation
confidence
riskFlags
```

`perDepthCandidateSummaries` 每个元素包含：

```text
depth
nodeIndex
candidateIds
source
candidates
rawCandidateIds
simulatedStateSummary
```

`source` 在第一层为 `root_candidates`，第二层及以后为 `rederived_from_simulated_node`。这用于证明第二层候选来自模拟后的数量、价格、visible upgrades 和 threshold history，而不是复用根候选。

`pathAudits` 记录每一步 action 的 depth、nodeIndex、source、before/after summary、diff、scoreBefore、scoreAfter、cumulativeScore、riskFlags 和 explanation，用于解释为什么 beam search 选择某条路径。

## Diagnostics

`diagnostics` 是数学层可审计性的主入口。当前输出：

```text
missingFields
staleFields
riskFlags
confidence
messages
decisionTrace
modelWarnings
scoreAudit
transitionAudit
reserveAudit
searchAudit
candidateAudit
whyNotBuyNow
whyWait
whyReserve
whyBlocked
whyThisCandidate
```

`decisionTrace` 是固定顺序对象数组，每项包含 `step`、`title`、`summary`、`data`。固定 title：

```text
normalized_state
economy
reserve
buffs
top_building_candidates
top_upgrade_candidates
top_chain_candidates
top_wait_candidates
top_combo_candidates
blocked_candidates
search_result
selected_best_candidate
```

`modelWarnings` 用于暴露建模风险，例如 liveCps 污染、reserve shortfall、unknown upgrade effect、search truncation、idle wrinkler hold、无可执行候选等。

`scoreAudit` 记录 top candidates 的：

```text
candidateId
type
action
candidateKind
positive
negative
rawScore
normalizedScore
executionPriority
executable
blockedReason
confidence
riskFlags
reason
```

`positive` 和 `negative` 是 numeric object，不是格式化字符串。

`transitionAudit` 来自 beam search path audits，每项包含 `action`、`before`、`after`、`diff`、`scoreBefore`、`scoreAfter`、`cumulativeScore`、`riskFlags`、`explanation`。

`reserveAudit` 包含：

```text
currentBank
hardReserve
softReserve
targetCookies
reserveReason
luckyReserveTarget
frenzyLuckyReserveTarget
comboReserveTarget
chainReserveTarget
manualReserveTarget
reserveShortfall
reserveWaitCandidates
blockedReserveConsumingCandidates
allowedReserveConsumingCandidates
reserveWaitScoreExplanation
```

`searchAudit` 包含：

```text
algorithm
depth
beamWidth
expandedNodeCount
truncated
truncationReason
rootCandidateSummary
perDepthCandidateSummaries
bestPathSummary
rejectedPathSummary
finalNodeSummary
explanation
```

`whyNotBuyNow` 当 best candidate 是 wait/reserve/observe/combo/spell/shimmer 时，会说明 top affordable production candidate id、score、是否破储备、combo window、unknown/unsafe block、ascension pressure 长回本惩罚和最终原因。

`whyWait` 当 best candidate 是 wait/reserve 时，会说明 wait target、wait time、reserveRecoveryValue、waitOpportunityCost、expectedLuckyRecovery、expectedComboReadinessRecovery、targetValue，以及为什么等待优于立即购买。

`whyReserve` 在 reserve shortfall > 0 时，会说明 current bank、hard reserve、soft reserve、target reserve、reserve reason、shortfall、expected recovery time、purchases blocked 和 best reserve-restoring candidate。

`whyBlocked` 是字符串数组，每条包括 candidate id、type、blockedReason、riskFlags、涉及的 safety rule 和 confidence。Unknown upgrade、hard reserve、autoSpell disabled、Godzamok sell safety blocks 都会保留在这里。

`whyThisCandidate` 包括 bestCandidate id、action、type、score、normalizedScore、executionPriority、top positive/negative score components、reserve impact、transition summary 和 search path summary。

## 风险、置信度与安全

支持的 confidence：

```text
exact
high
parsed
heuristic
unknown
unsafe
```

风险 flag 包括：

```text
invalid_cost
missing_gain
live_cps_pollution
unknown_upgrade_effect
unsafe_toggle
breaks_hard_reserve
breaks_soft_reserve
combo_window_active
wrath_cookie_risk
grandmapocalypse_transition
wrinkler_liquidity_risk
godzamok_sell_risk
spell_backfire_risk
garden_timing_risk
loan_debuff_risk
aura_switch_cost_risk
sugar_lump_spend_risk
ascension_horizon_risk
modded_game_risk
stale_snapshot
purchase_cooldown
automation_safety_block
threshold_amount_over_cap
```

安全规则：

- `unknown` 和 `unsafe` 默认不可执行。
- `breaksHardReserve` 默认不可执行，除非 safety 或 manual override 明确放行。
- `autoPurchaseEnabled=false` 会阻断购买、升级和 chain 推进。
- `autoSpellEnabled=false` 或 spell safety 会阻断施法。
- Godzamok 出售受 `doNotSellKeyBuildings` 控制。
- Ascension 准备受 `doNotAscendAutomaticallyWithoutApproval` 控制。
- 被阻断候选仍留在候选池、score audit 和 whyBlocked 中。

## 测试

测试入口：

```bash
node "2.0 version/math-modeling-layer.test.js"
```

测试固定 `currentTime = 1700000000`，保证快照 stale 判断、ETA、搜索和诊断可复现。

覆盖范围：

- 分段 ETA 积分。
- 完整 top-level output contract，包括 `modelVersion` 和 `generatedAt` 顶层字段，且 `generatedAt === diagnostics.timestamp`。
- reserve shortfall 下 wait 是恢复型候选且不会因已有 shortfall 被硬拦。
- 消费型购买会触发 hard/soft reserve 影响。
- 手动 reserve override 和 soft reserve penalty 解释。
- compact simulated state、building purchase、wait income、upgrade effect 和 transition diff。
- buy1/buy10/buy100/buyMax 几何价格与 buy-to-threshold 候选。
- threshold 来源合并、achievement/milk/kitten gain 和阈值 reason。
- upgrade effect registry 的精确匹配顺序、exact name library、Lucky day、Serendipity、Get Lucky、Kitten、building tier、synergy、research、toggle、unknown fallback。
- deriveModelsForSimulatedState 的 global multiplier、building tier、kitten milk、Frenzy 长短期隔离、combo readiness、wrinklerValue、derivationSources。
- typed score breakdown、execution priority、fallback wait/observe。
- rederived beam search 的 root-to-node candidate generation、building-to-upgrade path、stale candidate prevention、perDepthCandidateSummaries、transition audit 和 search audit。
- diagnostics report 的 object decisionTrace、whyNotBuyNow、whyWait、whyReserve、whyBlocked、whyThisCandidate、numeric scoreAudit、searchAudit。
- 策略夹具：Frenzy 不污染长期 payback、49/50 building threshold、visible unaffordable upgrade wait、unknown upgrade blocking、Godzamok high-contribution building safety、FtHoF safety block、wrinkler hold in idle mode、ascension pressure compression。
