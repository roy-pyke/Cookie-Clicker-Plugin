# Cookie Clicker 2.0 状态 Schema 记录

本文档记录 `2.0 version/state-schema.v2.json` 中已经写入的完整状态模块、字段边界和实现约束。

2.0 的目标不是只记录当前页面上能看到的数字，而是让自动化脚本同时理解当前资源、候选购买项、隐藏升级链、临时 combo、bank reserve 和风险约束。

核心原则：

```text
available != affordable
当前收益 != 长期收益
当前可买项 != 最优候选项
minigame 状态 != 普通 buff
bank reserve 是策略约束，不是游戏对象
```

## 文件说明

| 文件 | 用途 |
| --- | --- |
| `state-schema.v2.json` | 机器可读的 2.0 完整状态模板、数组 item shape、枚举和完整字段集合。 |
| `STATE_SCHEMA.md` | 人类可读的设计记录和实现约束。 |
| `README.md` | 2.0 version 目录入口。 |

## 顶层结构

完整状态统一放在 `gameState` 语义下，顶层模块如下：

```text
gameState = {
  economyState,
  bankReserveState,
  buildingState,
  upgradeState,
  achievementMilkState,
  buffState,
  shimmerState,
  grandmapocalypseState,
  pantheonState,
  grimoireState,
  gardenState,
  stockMarketState,
  dragonState,
  sugarLumpState,
  seasonState,
  ascensionState,
  priceModifierState,
  automationState,
  comboOrchestrationState,
  candidateState,
  environmentState
}
```

## 模块记录

| 模块 | 记录内容 | 主要用途 |
| --- | --- | --- |
| `economyState` | cookies、bank、base/live/raw CpS、点击收益、本轮/历史产出、最高未 buff CpS | 购买能力、收益估算、阶段判断 |
| `bankReserveState` | 目标 reserve、hard/soft reserve、reserve 原因、购买后 bank、破坏惩罚 | 防止短视清空 bank，保护 Lucky/combo/链式升级 |
| `buildingState` | 20 种建筑数量、等级、价格、卖出值、CpS 贡献、bulk 成本/收益、阈值、卖出效率 | 建筑 ROI、阈值 bundle、Godzamok 卖建筑 |
| `upgradeState` | 已拥有、商店可见、可买、可见但买不起、已知锁定、候选池、升级链、下一批解锁 | 区分 available 与 affordable，识别值得等待或推进的升级链 |
| `achievementMilkState` | 成就、milk、kitten 乘区、kitten 升级、接近完成的成就 | Kitten 价值、milk 增长和成就路线 |
| `buffState` | 当前 buff、CpS/click/negative 分类、乘区拆解、combo 状态 | 避免 liveCps 扭曲长期 ROI，识别 combo 窗口 |
| `shimmerState` | 屏幕 shimmer、Golden/Wrath/Reindeer 数量、Golden Cookie 系统统计 | 自动点击、GC 成就、combo timing |
| `grandmapocalypseState` | 阶段、pledge/covenant、wrinklers、吸走 cookie、wrath rate | Wrinkler 收益、Grandmapocalypse 阶段策略 |
| `pantheonState` | slot、spirit、swap、Pantheon 效果、Godzamok 状态 | Pantheon 常驻收益和 Godzamok combo |
| `grimoireState` | magic、spell cost、是否可施法、施法历史、FtHoF 预测、lump refill | Grimoire combo 和 magic 等待决策 |
| `gardenState` | 地块、土壤、冻结、tick、植物、种子、Garden 效果、收获目标 | Garden 长期加成和 harvest combo |
| `stockMarketState` | Bank minigame、商品、贷款、market tick、收益 | 股市收益、贷款 buff/debuff、成就路线 |
| `dragonState` | Krumblor 等级、aura、slot、切 aura 成本、dragon 掉落/buff | Dragon aura 策略和 Dragonflight/Harvest |
| `sugarLumpState` | lump 数量、类型、成熟/ripe/fall 时间、收获概率、使用计划 | 长期 minigame 解锁和建筑等级规划 |
| `seasonState` | 当前季节、切换成本、季节升级/掉落、Santa、Reindeer | 季节刷 drop、Reindeer 和 Santa 路线 |
| `ascensionState` | 飞升次数、prestige、当前可得 prestige、HC、永久槽、挑战模式、本轮时长 | 飞升时机和 heavenly upgrade 路线 |
| `priceModifierState` | 全局/建筑/升级价格乘区、折扣、价格 debuff | 使用真实价格计算 ROI |
| `automationState` | 脚本模式、点击器、自动 GC/购买/施法/wrinkler、最后决策、当前目标、安全规则 | 记录脚本自身行为，减少抖动和危险操作 |
| `comboOrchestrationState` | 当前 combo 阶段、分数、buff 识别、FtHoF 预测、双施法、Godzamok、点击爆发和恢复计划 | 第三飞升主动玩法的规划与审计，不直接执行动作 |
| `candidateState` | 购买、建筑、升级、链式、combo、等待候选和 best candidate | 决策层输入，不直接在原始状态上买 |
| `environmentState` | 游戏版本、平台、mod、seed、当前时间、tick rate、debug | 兼容性、调试和预测型逻辑 |

## 完整版字段清单

2.0 的实现目标是完整 `gameState`，每个 state 都按 `state-schema.v2.json` 的 `stateTemplate` 和 `fullStateFields` 捕获。

### `economyState`

```text
cookies
bank
baseCps
liveCps
rawCps
cookiesPerClick
effectiveClickCps
cookiesEarnedThisAscension
cookiesBakedThisRun
cookiesBakedAllTime
highestUnbuffedCpsThisAscension
```

### `bankReserveState`

```text
targetCookies
targetSecondsOfBaseCps
targetSecondsOfLiveCps
reason
hardReserve
softReserve
penaltyIfViolated
bankAfterCandidatePurchase
reserveSatisfied
```

### `buildingState`

```text
buildingCounts[20]
buildingLevels[20]
buildingPrices[20]
buildingSellValues[20]
buildingBaseCps[20]
buildingEffectiveCps[20]
buildingCpsContribution[20]
bulkBuyCosts: buy1[20], buy10[20], buy100[20], buyMax[20]
bulkBuyGains: buy1[20], buy10[20], buy100[20], buyMax[20]
nextBuildingThresholds
sellEfficiency: buildingId, sellCount, cookiesReturned, cpsLost, godzamokGain, buyBackCost, netComboValue
```

### `upgradeState`

```text
ownedUpgrades
storeUpgrades
affordableStoreUpgrades
visibleButUnaffordableUpgrades
lockedKnownUpgrades
upgradeCandidates:
  id, name, state, price, unlockCondition,
  prerequisiteActions, prerequisiteCost, totalCostToReach,
  directCpsGain, chainCpsGain, strategicValue,
  timeToAffordByBaseCps, timeToAffordByLiveCps,
  timeToUnlock, risk, reason
upgradeChains:
  targetUpgrade, requiredActions, totalCost,
  totalExpectedGain, unlockDepth, priority, reason
nextUnlocks:
  buildingThresholdUnlocks, achievementUnlocks, goldenCookieUnlocks,
  researchUnlocks, seasonUnlocks, heavenlyUnlocks
upgradeMetadata:
  id, name, pool, type, price, order, effectType,
  affectedBuildings, multiplier, unlockCondition,
  isToggle, isSeasonal, isHeavenly, isResearch,
  isFortune, isCookieUpgrade, isKittenUpgrade, isGoldenCookieUpgrade
toggleUpgradesState:
  name, enabled, costToEnable, costToDisable, cpsEffect, shimmerEffect, reason
researchState:
  isResearchActive, currentResearchUpgrade, nextResearchUpgrade,
  timeRemaining, researchPurchased, oneMindUnlocked, grandmapocalypseProgress
seasonalDrops:
  christmasDrops, halloweenDrops, easterEggs,
  valentinesUpgrades, businessDayUpgrades, missingDrops, dropRateModifiers
heavenlyUpgrades:
  owned, available, affordable, lockedKnown,
  permanentUpgradeSlots, nextImportantHeavenlyUpgrade
```

### `achievementMilkState`

```text
achievements
achievementCount
normalAchievementCount
shadowAchievementCount
milk
milkProgress
kittenMultiplier
ownedKittenUpgrades
availableKittenUpgrades
nextAchievementTargets:
  achievement, requirement, currentProgress, remaining, estimatedCost, rewardValue
```

### `buffState`

```text
buffs:
  name, type, multiplier, startTime, duration,
  remainingTime, affects, source, isPositive, isNegative
cpsBuffs
clickBuffs
negativeBuffs
buffMultipliers:
  cpsMultiplier, clickMultiplier, buildingMultiplier, priceMultiplier
buffRemainingTimes
comboState:
  isComboActive, comboType, activeComponents,
  estimatedValue, remainingWindow, recommendedAction
```

### `shimmerState`

```text
shimmersOnScreen:
  id, type, spawnSource, spawnTime, duration,
  remainingTime, position, predictedOutcome, shouldClick
goldenCookiesOnScreen
wrathCookiesOnScreen
reindeerOnScreen
shimmerDetails
goldenCookieSystem:
  clickedCount, missedCount, lastSpawnTime, lastClickTime,
  lastOutcome, previousOutcome, nextSpawnMin, nextSpawnMax,
  onScreenDuration, effectDurationMultiplier, frequencyMultiplier
wrathCookieSystem
reindeerSystem
```

### `grandmapocalypseState`

```text
grandmapocalypseStage
researchState
pledgeState:
  active, remainingTime, canBuyPledge, pledgeCost
covenantState:
  active, cpsPenalty, canRevoke, revokeCost
wrinklers:
  id, phase, hp, type, isShiny,
  suckedCookies, rewardIfPopped, isSucking, position
wrinklerCount
maxWrinklers
totalSuckedCookies
wrathCookieRate
```

### `pantheonState`

```text
unlocked
templeLevel
slots:
  diamond, ruby, jade
activeSpirits
swapsRemaining
maxSwaps
nextSwapRechargeTime
spiritEffects:
  cpsMultiplier, milkMultiplier, buildingMultiplier,
  goldenCookieModifier, wrinklerModifier, clickModifier, priceModifier
godzamokState:
  isSlotted, slot, active, remainingTime,
  buildingsSoldForBuff, currentClickMultiplier,
  sellableBuildings, recommendedSellPlan
```

### `grimoireState`

```text
unlocked
wizardTowerCount
wizardTowerLevel
buildingsOwned
supremeIntellectAuraMult
supremeIntellectActive
diminishIneptitudeActive
magicIneptActive
currentMagic
maxMagic
magicRegen
spells
spellCosts:
  forceTheHandOfFate, conjureBakedGoods, stretchTime,
  spontaneousEdifice, hagglerCharm, resurrectAbomination,
  diminishIneptitude, gamblerFeverDream
canCast:
  spellName, affordableByMagic, blockedByState, reason
castHistory:
  totalSpellsCast, lastSpell, lastOutcome,
  lastBackfire, spellsCastThisAscension
predictedSpellOutcomes:
  nextFtHoF, nextFtHoFBackfire, secondFtHoF,
  secondFtHoFBackfire, confidence, predictionVersion,
  warnings, seasonVariants, nextFtHoFPrediction,
  secondFtHoFPrediction, riskFlags
lumpRefillState:
  canRefill, lastRefillTime, refillCooldownRemaining
```

### `gardenState`

```text
unlocked
farmLevel
plotSize
soil
isFrozen
nextTickTime
plants:
  slot, plantType, age, maturity, isMature,
  timeToMature, timeToDecay, effects, canHarvest
unlockedSeeds
gardenEffects:
  cpsMultiplier, goldenCookieFrequencyModifier,
  goldenCookieGainModifier, milkModifier,
  buildingModifier, clickModifier
harvestTargets:
  plant, expectedReward, bestHarvestWindow, comboRequired, shouldHarvestNow
```

### `stockMarketState`

```text
unlocked
bankLevel
officeLevel
brokers
goods:
  id, name, currentPrice, restingValue, stockOwned,
  maxStock, averageBuyPrice, mode, delta, history
loans:
  activeLoans, loanBuffs, loanDebuffs, remainingTime, canTakeLoan
marketTick
profits:
  currentProfit, lifetimeProfit, profitThisAscension
highestUnbuffedCpsThisAscension
```

### `dragonState`

```text
unlocked
dragonLevel
dragonAuras:
  primary, secondary
auraSlots
canSwitchAura
switchAuraCost
dragonDrops
dragonBuffs
```

### `sugarLumpState`

```text
sugarLumps
totalSugarLumps
currentLumpType
lumpAge
timeToMature
timeToRipe
timeToFall
canHarvest
harvestChance
lumpSpendingPlan:
  target, cost, benefit, priority, reason
```

### `seasonState`

```text
currentSeason
seasonRemainingTime
seasonSwitchCost
canSwitchSeason
seasonalUpgrades
seasonalDrops
santaState:
  santaLevel, santaUpgrades, missingSantaUpgrades, canUpgradeSanta, upgradeCost
reindeerState:
  onScreen, spawnTime, remainingTime, clickedCount, missedCount, lastReward
```

### `ascensionState`

```text
ascensionCount
prestigeLevel
prestigeGainIfAscendNow
heavenlyChips
heavenlyChipsSpent
heavenlyChipsAvailable
heavenlyUpgradesOwned
heavenlyUpgradesAffordable
permanentUpgradeSlots:
  slotId, upgradeId, upgradeName, value
challengeMode
currentRunStartTime
currentRunDuration
```

### `priceModifierState`

```text
globalPriceMultiplier
buildingPriceMultipliers
upgradePriceMultipliers
activeDiscounts
activePriceDebuffs
```

### `automationState`

```text
mode
clickerEnabled
clicksPerSecond
autoGoldenCookieEnabled
autoPurchaseEnabled
autoSpellEnabled
autoWrinklerEnabled
comboAutomationEnabled
comboPlanningEnabled
comboManualArmRequired
comboAutoExecuteEnabled
allowFtHoFCast
allowFtHoFDualCast
allowWizardTowerSellForDualCast
allowGodzamokSell
allowComboBuildingQuantityActions
allowHighFrequencyClickBurst
comboAllowPartialRecovery
lastDecisionTime
lastPurchase:
  type, id, name, cost, expectedGain, reason
currentTarget
decisionCooldown
safetyRules:
  neverSpendBelowHardReserve,
  doNotSellKeyBuildings,
  doNotCastBadSpells,
  doNotClickWrathDuringUnsafeState,
  doNotAscendAutomaticallyWithoutApproval
```

### `comboOrchestrationState`

```text
unlocked
mode
phase
armed
active
abortReason
activePlan:
  id, createdAt, comboScore, comboTier, activeBuffSnapshot,
  steps, recoveryPlan, abortReason
activePlan.steps:
  id, phase, action, target, required, status,
  expectedSpellCountBeforeCast, expectedOutcome, expectedBackfire,
  expectedPredictionConfidence, plannedPredictionOffset
comboScore
comboTier
activeBuffSummary:
  name, type, multiplier, remainingTime, affects
activeBuffFlags:
  frenzy, clickFrenzy, buildingSpecial, elderFrenzy,
  dragonHarvest, dragonflight, clot, cursedFinger, godzamok
cpsMultiplier
clickMultiplier
shortestPositiveBuffRemaining
burstWindowSeconds
fthofPlan:
  canPredict, predictionConfidence, nextOutcome, nextBackfire,
  secondOutcome, secondBackfire, bestSeasonVariant,
  shouldCastNow, shouldDualCast, expectedValue, riskFlags, reason
towerDualCastPlan:
  possible, currentWizardTowers, targetWizardTowersAfterSell,
  wizardTowersToSell, currentMagic, maxMagicBefore,
  maxMagicAfter, firstCastCost, magicRemainingAfterFirstCast,
  secondCastCostAfterSell, restoreAfter, riskFlags, reason
godzamokPlan:
  possible, isSlotted, slot, sellPlan,
  totalBuildingsToSell, totalCpsContributionSold,
  expectedClickGain, rebuildAfter, riskFlags, reason
highFrequencyClickPlan:
  shouldClick, clicksPerSecond, durationSeconds, triggerReason, riskFlags
recoveryPlan:
  rebuildBuildings, restoreWizardTowers, stopClicker, verifyStateAfter
lastComboLedgerEntryId
lastComboResult
```

### `candidateState`

```text
purchaseCandidates
buildingCandidates:
  buildingId, buyAmount, cost, directCpsGain,
  chainGain, unlocks, paybackTime, roi,
  bankAfterPurchase, reservePenalty, score
upgradeCandidates
chainCandidates:
  target, requiredActions, totalCost, totalGain,
  timeToComplete, risk, score, reason
comboCandidates
waitCandidates:
  target, waitTime, expectedValue, opportunityCost, reason
bestCandidate:
  action, target, cost, expectedGain, score, reason, risks
```

### `environmentState`

```text
gameVersion
platform
modded
activeMods
seed
saveSeed
currentTime
tickRate
debugMode
```

## 实现约束

- `baseCps` 用于长期 ROI，不能直接被 Frenzy、Clot、Click Frenzy、Elder Frenzy 等短期 buff 污染。
- `liveCps` 用于当前窗口判断和 ETA 分段估算，不作为普通购买的唯一收益基础。
- `bankReserveState` 是优化器策略状态，不是游戏对象；hard reserve 可以阻断购买，soft reserve 只应罚分。
- `upgradeCandidates` 必须包含可见但买不起、未解锁但值得推进的升级链目标。
- 建筑数组按 Cookie Clicker 原生建筑顺序保存，长度目标为 20。
- 批量购买成本必须按真实价格序列计算，不能用当前单价乘数量。
- Wrinkler 必须记录每只的 `suckedCookies` 和 `rewardIfPopped`，不能只记录数量。
- Minigame 状态独立记录，不要把 Pantheon、Grimoire、Garden、Stock Market 全部折进普通 buff。
- 自动化行为状态必须保留最后决策、当前目标和 safety rules，避免连续 tick 之间反复切换目标。

## 下一步接入建议

1. 在 userscript 中新增 `captureGameStateV2()`，返回完整 `gameState`；无法读取的字段必须按 schema 语义返回 `null`、空数组或空对象，并在 diagnostics 中记录缺失原因。
2. 把现有 `normalizeSnapshot()` 的输入从扁平 snapshot 逐步切换到 `gameState`。
3. 先让 `candidateState` 只生成建筑、升级、等待和 reserve 候选，确认行为稳定后再接入 Garden、Stock Market、Dragon 和 Season。
4. 给 `baseCps`、`liveCps`、`bankReserveState`、`upgradeCandidates` 写调试日志，这四类字段最容易影响购买结果。
