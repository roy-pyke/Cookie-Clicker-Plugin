# Cookie Clicker 核心购买逻辑说明

本文档独立说明 `cps-long-term-optimizer.user.js` 里的核心购买逻辑。它覆盖三部分：

- 脚本如何收集可购买项目。
- 脚本如何计算每个项目的长期价值。
- 脚本如何决定现在买、继续等待、保留 bank、观察或暂停等待 combo。

本文只描述购买优化器。连点器、面板 UI、日志渲染不是核心购买逻辑，这里不展开。

## 1. 总体目标

脚本的目标不是“只要买得起就买”，也不是只追一个 8 小时长期净收益模型。普通生产购买以 `ΔCpS / cost` 为基础，再用未来目标 ETA、bank reserve、特殊 buff 窗口、ascension horizon 和候选项风险约束，选择能让 CpS 路径更快的下一步动作。

每个购买周期会做一次完整决策：

```text
读取当前 cookies 和 CPS
  -> 归一化 baseline CPS、live CPS、分段收入投影、玩法模式、horizon 和 reserve
  -> 构造原子购买项、语义建筑 bundle 和虚拟 bank 行动
  -> 为每个候选项分类，并估算收益向量
  -> 计算等待时间、回本时间、基础效率、预期收益、reserve/风险/ascension/combo 罚分和价值分数
  -> 先处理强制购买；combo gate 激活时只允许 combo-safe 购买，否则暂停
  -> 选出最高基础效率候选、近距离更强 ETA 目标、最优长期候选和最佳 bank 行动
  -> 判断是 buy、wait、reserve、observe，还是 pause-for-combo
  -> 如果决定购买，执行购买并验证游戏状态变化
```

核心原则：

- 普通生产项优先按 `ΔCpS / cost` 购买；有限 horizon 价值分数用于长期排序和战略候选，不再作为普通生产购买的唯一入口。
- 对建筑、全局产量、Kitten/Milk、已解析建筑升级等高置信候选优先用稳定收益建模。
- Golden Cookie、Wrinkler、Season、Grandmapocalypse、点击/combo 相关项目进入收益向量，而不是强行折算成普通 CPS。
- `active` / `hybrid` 模式会保护 Lucky bank；`auto` reserve 在达到目标 bank 后只设置较低硬底线并继续用 soft reserve 评分，显式 `lucky` / `custom` 模式为严格保留。
- 当前有 Click Frenzy、Dragonflight、Elder Frenzy、Cursed Finger 等高杠杆点击窗口，或多个高价值 buff 叠加时，先允许点击/combo 相关或窗口内能回本的 combo-safe 购买；没有安全候选才暂停。单独普通 Frenzy 不暂停。
- 如果最高分项目暂时买不起，会判断是否值得等。
- 接近 Lucky / combo reserve 目标时，会把“继续存 bank”作为虚拟候选与购买项比较。
- 建筑候选除 `buy 1` 外，还会生成受限的 `buy 10` 和 threshold bundle。
- 如果当前已有可买且能提升 CPS 的安全生产项，会优先部署最高基础效率候选。
- 只有当更高效率目标很快能买到，并且现在购买会严重拖慢该目标时，才继续攒钱。
- 目标切换带短 TTL 防抖，避免相近分数候选在连续 tick 间反复切换。
- 未知升级默认不自动购买；强状态切换和 unsafe 项直接跳过。
- Cookie Clicker 购买默认优先调用游戏对象的 `buy()`，并验证建筑数量、升级状态或 cookie bank 是否变化；DOM 点击是回退路径。

## 2. 关键配置

源码默认配置在 `DEFAULT_CONFIG` 中，影响购买逻辑的主要字段如下：

```js
const DEFAULT_CONFIG = {
  intervalMs: 5000,
  purchaseCooldownMs: 1500,
  planningHorizonSeconds: 8 * 60 * 60,
  maxReasonableWaitSeconds: 15 * 60,
  maxPaybackSeconds: 8 * 60 * 60,
  buyAffordablePositiveCps: true,
  maxAffordablePaybackSeconds: 24 * 60 * 60,
  idleCapitalMaxSpendRatio: 0.75,
  efficiencyMaxSpendRatio: 1,
  efficiencyWaitTargetMaxSeconds: 2 * 60,
  efficiencyWaitTargetMinAdvantageRatio: 0.3,
  efficiencyWaitSeriousDelaySeconds: 2 * 60,
  efficiencyWaitDelayRatio: 0.75,
  efficiencySoftReservePenaltyRatio: 0.35,
  reserveCookiesMode: "auto",
  reserveCookiesMultiplier: 6000,
  autoReserveHardFloorRatio: 0.15,
  customReserveCookies: 0,
  costExponent: 0.9,
  softReservePenaltyRatio: 0.6,
  pauseForComboWindows: true,
  optimizationGoal: "growth",
  onlineFraction: 0.7,
  attentionRate: 0.45,
  deployableSortMode: "value-first",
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
  ascensionMode: "ignore",
  plannedAscensionSeconds: null,
  playStyle: "hybrid",

  cookieClicker: {
    enabled: true,
    includeBuildings: true,
    includeUpgrades: true,
    includeUnknownUpgrades: true,
    unknownUpgradeCpsGainRatio: 0.05,
    enableUpgradeDryRun: true,
    allowDirectGameBuyFallback: true
  },

  goldenCookieClicker: {
    enabledAtStartup: true,
    intervalMs: 250,
    includeWrathCookies: false,
    logEverySeconds: 30
  }
};
```

字段含义：

| 字段 | 含义 |
| --- | --- |
| `intervalMs` | 每隔多久重新判断一次购买。默认 5 秒。 |
| `purchaseCooldownMs` | 两次购买之间的最短冷却。默认 1.5 秒。 |
| `planningHorizonSeconds` | 评估长期收益的时间窗口。默认 8 小时。 |
| `maxReasonableWaitSeconds` | 最长愿意等待多久买一个候选项。默认 15 分钟。 |
| `maxPaybackSeconds` | 严格长期候选允许的最长回本时间。默认 8 小时。 |
| `buyAffordablePositiveCps` | 是否启用“闲置资金部署”逻辑。 |
| `maxAffordablePaybackSeconds` | 旧部署层的回本参考窗口。基础效率主路径不再把它作为普通生产购买硬门槛。 |
| `idleCapitalMaxSpendRatio` | 旧 idle-capital 兜底的最大支出比例，保留为兼容配置。基础效率主路径主要看 `efficiencyMaxSpendRatio`。 |
| `efficiencyMaxSpendRatio` | 基础效率层单次购买最多可花当前可花 cookies 的比例。默认 100%，hard reserve 仍然绝对保护。 |
| `efficiencyWaitTargetMaxSeconds` | 基础效率层愿意为了更高效率目标等待的最长 ETA。默认 2 分钟。 |
| `efficiencyWaitTargetMinAdvantageRatio` | 近目标必须比当前可买候选高出的最低 `ΔCpS / cost` 比例。默认 30%。 |
| `efficiencyWaitSeriousDelaySeconds` | 当前购买造成多长延迟才算严重拖慢近目标。默认 2 分钟。 |
| `efficiencyWaitDelayRatio` | 当前购买造成的延迟达到目标原等待时间多少比例时，也算严重拖慢。默认 75%。 |
| `efficiencySoftReservePenaltyRatio` | 基础效率分数对 soft reserve shortfall 的折扣强度；只罚分，不硬阻断。默认 35%。 |
| `reserveCookiesMode` | 银行 cookies 保留模式：`auto`、`none`、`lucky` 或 `custom`。 |
| `reserveCookiesMultiplier` | `lucky` 模式下保留当前 CPS 的多少倍。默认 6000。 |
| `autoReserveHardFloorRatio` | `auto` 模式达到目标后，真正硬阻断的目标比例。默认 15%；完整目标仍作为 soft reserve 参与罚分。 |
| `customReserveCookies` | `custom` 模式下固定保留多少 cookies。 |
| `costExponent` | 价值分数里的成本指数。越接近 1，越偏向低成本快回本；默认 0.9。 |
| `softReservePenaltyRatio` | 跌破 soft reserve 时的罚分比例。 |
| `pauseForComboWindows` | 是否启用高杠杆 combo gate；开启后先允许 combo-safe 购买，没有安全候选才暂停。 |
| `optimizationGoal` | 优化目标：`growth` 追真实增长 EV，`cps-rush` 更偏页面显示 CpS。默认 `growth`。 |
| `onlineFraction` | 估算在线时长占比，用于 idle/hybrid 权重。 |
| `attentionRate` | 估算在线时抓 Golden Cookie / combo 的能力，用于 active/hybrid 权重。 |
| `deployableSortMode` | 闲置资金候选排序：`value-first` 或 `payback-first`。 |
| `minCpsGain` | CPS 增量低于该值就认为没有收益。 |
| `minNetGainRatio` | 规划期净收益下限。默认 0，即不能为负。 |
| `waitScoreAdvantageRatio` | 长期价值兜底路径里，更高分目标至少领先当前可买项目多少才值得考虑等待。默认 35%。 |
| `waitMinDelaySeconds` | 当前购买造成的目标延迟至少达到多久，才算明显延迟。默认 2 分钟。 |
| `waitDelayRatio` | 当前购买造成的目标延迟至少达到目标原等待时间的多少比例，才算明显延迟。默认 50%。 |
| `maxBetterCandidateWaitSeconds` | 长期价值兜底路径里，如果更高分目标在该时间内可买，优先等待。默认 45 秒。 |
| `maxPurchaseDelayForBetterCandidateSeconds` | 当前购买若让更高分目标延迟超过该值，可能放弃购买。默认 5 分钟。 |
| `targetSwitchHysteresisRatio` | 目标防抖阈值；旧目标仍有效时，新目标至少高出该比例才替换。默认 10%。 |
| `targetIntentTtlMs` | 旧目标防抖有效期。默认 2 分钟。 |
| `purchaseFailureBaseCooldownMs` | 候选购买失败后的基础冷却。默认 30 秒。 |
| `purchaseFailureMaxCooldownMs` | 连续购买失败后的最大冷却。默认 5 分钟。 |
| `bankActionMinProgress` | 虚拟 bank 候选生成所需的 reserve 目标进度。默认 55%。 |
| `bankActionMaxWaitSeconds` | 虚拟 bank 候选允许的最长补齐等待时间。默认 10 分钟。 |
| `bankActionScoreRatio` | bank 候选至少比当前购买候选高多少才主动 reserve。默认 1.05。 |
| `cpsRushBankActionMinProgress` | `cps-rush` 下 virtual bank 至少达到多少 reserve 进度才允许压过生产购买。默认 90%。 |
| `cpsRushBankActionScoreRatio` | `cps-rush` 下 bank 候选相对生产购买的最低分数倍数。默认 2.5。 |
| `cpsRushHardReserveFloorRatio` | `cps-rush` 下 auto reserve 达标后的硬保留底线比例。默认 8%。 |
| `comboAllowPaybackRatio` | combo gate 中允许普通高置信生产候选的回本窗口比例。默认 85% 的 combo 剩余时间。 |
| `semanticBuildingBundles` | 建筑语义 bundle 配置，默认开启 `buy 10` 和小型 threshold bundle，关闭 `buy 100`。 |
| `confidenceMultipliers` | 按估算置信度折扣收益向量。支持 `exact`、`high`、`parsed`、`heuristic`、`unknown`、`unsafe`。 |
| `allowUnknownUpgradePurchase` | 是否允许未知收益升级参与自动购买。默认关闭。 |
| `blacklistIds` / `blacklistNames` | 永远不自动购买的项目。 |
| `whitelistIds` | 放行特定低置信度或未知收益项目。 |
| `forceBuyIds` | 指定项目买得起时优先购买。 |
| `ascensionMode` | `manual` 时会用计划 ascension 时间压缩规划期。 |
| `plannedAscensionSeconds` | 计划多少秒后 ascension。 |
| `playStyle` | 当前玩法模式：`idle`、`active` 或 `hybrid`。默认 `hybrid`。 |
| `unknownUpgradeCpsGainRatio` | 无法精确识别收益的普通升级，按当前 CPS 的多少估算。默认 5%。 |
| `enableUpgradeDryRun` | 是否对安全 passive CpS 升级做可回滚 dry-run 来估算真实 CpS 差值。默认开启。 |
| `allowDirectGameBuyFallback` | Cookie Clicker 适配器是否优先使用游戏对象 `buy()` 并把 DOM 点击作为回退。默认开启。 |
| `goldenCookieClicker` | 普通 golden cookie 自动点击器配置。默认开启，250ms 检查一次，不点 wrath cookie。 |

## 3. 运行周期

每个购买周期由 `runCycle()` 触发。核心流程如下：

```js
function runPurchaseCycle(config) {
  const adapter = selectAdapter(config);
  if (!adapter) {
    return {
      action: "observe",
      reason: "没有可用适配器，无法读取游戏状态"
    };
  }

  const snapshot = normalizeSnapshot(adapter.snapshot(), config);
  const candidates = snapshot.candidates.concat(buildVirtualBankCandidates(snapshot, config));
  const evaluated = candidates.map((candidate) => {
    return evaluateCandidate(candidate, snapshot, config);
  });

  const decision = chooseDecision(snapshot, evaluated, config);

  if (decision.action === "buy" && decision.candidate) {
    if (isPurchaseCooldownActive(config.purchaseCooldownMs)) {
      return {
        action: "wait",
        target: decision.candidate,
        reason: "购买冷却中"
      };
    }

    return executePurchase(decision.candidate.candidate);
  }

  return decision;
}
```

实际源码里还会做日志记录、面板更新、异常捕获和历史决策保存，但不影响购买决策本身。

## 4. 适配器选择

脚本支持两个适配器：

- `CookieClickerAdapter`：优先使用，直接读取 Cookie Clicker 的 `window.Game` 对象。
- `GenericDomAdapter`：备用，按用户配置的 DOM 选择器读取其他网页挂机游戏。

适配器选择逻辑：

```js
function selectAdapter(config) {
  if (config.cookieClicker.enabled && CookieClickerAdapter.isAvailable()) {
    return new CookieClickerAdapter(config);
  }

  if (config.genericDom.enabled && GenericDomAdapter.isAvailable(config.genericDom)) {
    return new GenericDomAdapter(config);
  }

  return null;
}
```

Cookie Clicker 可用条件：

```js
function isCookieClickerAvailable() {
  const game = window.Game;
  return Boolean(
    game &&
    Number.isFinite(game.cookies) &&
    Number.isFinite(game.cookiesPs) &&
    Array.isArray(game.ObjectsById)
  );
}
```

## 5. 状态快照

一次快照包含：

```js
{
  resource,                  // 当前 cookies
  reserveCookies,            // hard reserve
  spendableResource,         // 当前可花 cookies
  cps,                       // 当前 live CPS
  baselineCps,               // 稳定基准 CPS
  liveCps,                   // 带 buff/debuff 的即时 CPS
  effectiveIncomeRateShort,  // 旧路径的短期收入率 fallback
  incomeProjection,          // 按 buff 剩余时间切分的 ETA 收入段
  reserveStatus,             // hard/soft/lucky/combo/season/meta reserve 摘要
  horizonStatus,             // 当前规划期与 ascension 压缩情况
  modeStatus,                // idle/active/hybrid 权重
  stageStatus,               // 当前阶段摘要
  specialState,              // buff、wrinkler、season、Grandmapocalypse 等状态
  specialGate,               // 例如 pause-for-combo；普通 Frenzy 不触发
  candidates,                // 可评估候选项
  skipped                    // 被跳过项目和原因
}
```

Cookie Clicker 快照逻辑：

```js
function snapshotCookieClicker(game, config) {
  const resource = Number(game.cookies) || 0;
  const liveCps = Number(game.cookiesPs) || 0;
  const baselineCps = readCookieClickerBaselineCps(game, liveCps);
  const specialState = readCookieClickerSpecialState(game);
  const incomeProjection = buildIncomeProjection(baselineCps, liveCps, specialState);
  const reserveStatus = calculateReserveStatus(resource, baselineCps, specialState, config);
  const spendableResource = reserveStatus.spendableAfterHardReserve;
  const candidates = [];
  const skipped = [];

  if (config.cookieClicker.includeBuildings) {
    for (const object of game.ObjectsById || []) {
      const candidate = buildBuildingCandidate(game, object, resource, spendableResource, skipped, config);
      if (candidate) candidates.push(candidate);

      const bundles = buildBuildingBundleCandidates(game, object, resource, spendableResource, skipped, config);
      candidates.push(...bundles);
    }
  }

  if (config.cookieClicker.includeUpgrades) {
    const upgrades = Array.isArray(game.UpgradesInStore)
      ? game.UpgradesInStore
      : [];

    for (const upgrade of upgrades) {
      const candidate = buildUpgradeCandidate(game, upgrade, resource, spendableResource, baselineCps, skipped, config);
      if (candidate) candidates.push(candidate);
    }
  }

  return { resource, reserveStatus, spendableResource, cps: liveCps, baselineCps, liveCps, incomeProjection, specialState, candidates, skipped };
}
```

## 6. 候选项数据结构

每个候选项统一整理成下面的形状：

```js
{
  id: "building:0",
  name: "Cursor",
  type: "building",
  targetClass: "building",
  cost: 12345,
  rawCpsGain: 12.3,
  cpsGain: 10.455,
  adjustedCpsGain: 10.455,
  gainVector: {
    passive: 10.455,
    click: 0,
    gcEV: 0,
    combo: 0,
    wrinkler: 0,
    season: 0,
    ascension: 0,
    minigame: 0,
    offline: 0
  },
  confidence: "parsed",
  confidenceMultiplier: 0.85,
  tags: ["upgrade", "global-cps"],
  canAfford: true,
  purchaseAvailable: true,
  estimate: "cookie-clicker-building",
  buy: () => buyCookieClickerBuilding(game, object, element, config)
}
```

字段含义：

| 字段 | 含义 |
| --- | --- |
| `id` | 稳定标识。建筑是 `building:<id>`，bundle 是 `building:<id>:x<count>`，升级是 `upgrade:<id>`，虚拟 bank 是 `virtual:bank-reserve`。 |
| `name` | 显示名称。 |
| `type` | 类型，通常是 `building`、`building-bundle`、`upgrade` 或 `virtual-bank`。 |
| `targetClass` | 收益机制分类，例如 `building`、`threshold-bundle`、`global-cps`、`kitten-milk`、`golden-cookie-upgrade`、`grandmapocalypse`、`bank-reserve`。 |
| `cost` | 当前购买成本。 |
| `rawCpsGain` | 按当前玩法权重折算后的原始稳定收益率。 |
| `cpsGain` / `adjustedCpsGain` | 经过置信度折扣后的稳定收益率。 |
| `gainVector` | 收益向量：`passive`、`click`、`gcEV`、`combo`、`wrinkler`、`season`、`ascension`、`minigame`、`offline`。 |
| `confidence` | 收益估算置信度：`exact`、`high`、`parsed`、`heuristic`、`unknown` 或 `unsafe`。 |
| `confidenceMultiplier` | 当前置信度对应的收益折扣。 |
| `tags` | 候选项标签，例如 `building`、`global-cps`、`unknown`。 |
| `canAfford` | 扣除 hard reserve 后是否允许购买，且存在游戏 API 或可点击页面元素。 |
| `purchaseAvailable` | 游戏实际 cookies 是否足够购买，不考虑 reserve。 |
| `estimate` | CPS 增量估算来源。 |
| `buy` | 安全购买动作。Cookie Clicker 默认优先游戏 API 并验证结果，DOM 点击作为回退。虚拟 bank 候选没有 `buy`。 |

## 7. 建筑候选项构造

建筑候选项来自 `Game.ObjectsById`。

跳过条件：

- 建筑对象不存在。
- 建筑还未解锁，即 `object.unlocked === 0`。

构造逻辑：

```js
function buildBuildingCandidate(game, object, spendableResource, skipped, config) {
  if (!object || object.unlocked === 0) return null;

  const element = findBuildingElement(object);
  const cost = getCookieClickerPrice(object);
  const cpsGain = estimateBuildingCpsGain(game, object);
  const name = object.name || `Building ${object.id}`;
  const id = `building:${object.id}`;
  const hasPurchasePath = typeof object.buy === "function" ||
    isElementEnabled(element);

  if (isBlacklistedCandidate({ id, name }, config)) {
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
    confidence: "exact",
    tags: ["building"],
    canAfford: spendableResource >= cost && hasPurchasePath,
    estimate: "cookie-clicker-building",
    buy: () => buyCookieClickerBuilding(game, object, element, config)
  };
}
```

注意：这里的建筑 CPS 增量会先通过可回滚的 `Game.CalculateGains()` 边际模拟估算“再买一个建筑”的增量；如果模拟不可用，再逐级回退到 `storedCps`、`storedTotalCps / amount`、`object.cps()`、`object.cps` 和 `baseCps`。

### 7.1 建筑语义 bundle

启用 `semanticBuildingBundles.enabled` 时，每个已解锁建筑还会生成少量 bundle 候选：

- `buy 10`：默认开启，受 `maxBulkBundleSize` 限制。
- `buy 100`：配置存在但默认关闭；需要同时开启 `includeBuy100` 并把 `maxBulkBundleSize` 提高到至少 100。
- `to threshold`：当前数量距离下一个重要阈值不超过 `maxThresholdBundleSize` 时生成，例如 23 -> 25、94 -> 100。

阈值列表目前是：

```js
[1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600]
```

bundle 成本优先通过临时推进 `object.amount` 后调用 `object.getPrice()` 逐项求和，并在 `finally` 中恢复数量。bundle CPS 增量优先通过可回滚的 `Game.CalculateGains()` 差分估算；如果模拟不可用，再回退为单建筑边际收益乘以数量。

bundle 购买不是一次性修改状态，而是逐个执行建筑购买。每一步都会重新读取当前价格和 cookies，并检查购买后不会跌破本轮 hard reserve；如果中途价格或资源状态变化，只会完成已经安全通过的部分，并把日志写成部分完成。

建筑价格读取顺序：

```js
function getCookieClickerPrice(item) {
  if (!item) return Infinity;
  if (typeof item.getPrice === "function") return Number(item.getPrice());
  if (typeof item.getBasePrice === "function") return Number(item.getBasePrice());
  if (Number.isFinite(item.price)) return Number(item.price);
  if (Number.isFinite(item.basePrice)) return Number(item.basePrice);
  return Infinity;
}
```

建筑 CPS 增量估算顺序：

```js
function estimateBuildingCpsGain(game, object) {
  if (!object) return 0;
  const multiplier = getCookieClickerGlobalCpsMultiplier(game);

  if (Number.isFinite(object.storedCps) && object.storedCps > 0) {
    return Number(object.storedCps) * multiplier;
  }

  if (Number.isFinite(object.storedTotalCps) && Number(object.amount) > 0) {
    return Number(object.storedTotalCps) / Number(object.amount) * multiplier;
  }

  if (typeof object.cps === "function") {
    try {
      const base = Number(object.cps(object));
      if (Number.isFinite(base) && base > 0) {
        return base * multiplier;
      }
    } catch (_error) {
      return 0;
    }
  }

  if (Number.isFinite(object.cps) && object.cps > 0) {
    return Number(object.cps) * multiplier;
  }

  if (Number.isFinite(object.baseCps) && object.baseCps > 0) {
    return Number(object.baseCps) * multiplier;
  }

  return 0;
}
```

## 8. 升级候选项构造

升级候选项来自 `Game.UpgradesInStore`。

跳过条件：

- 升级对象不存在。
- 升级已经买过。
- 升级未解锁。
- 升级命中 `blacklistIds` 或 `blacklistNames`。
- 升级属于 `toggle` 或 `debug` 池。
- 无法安全估算 CPS 增量。
- 找不到游戏对象 `buy()`，也找不到可点击页面元素。

`unknown` 置信度升级现在会进入候选评估和日志；默认不会自动购买，除非开启 `allowUnknownUpgradePurchase`，或加入 `whitelistIds` / `forceBuyIds`。Golden Switch、Shimmering Veil、Season Switcher、Elder Pledge / Covenant 等手动控制类升级会标记为 `manual-control`/`unsafe` 并默认跳过；只有显式 `forceBuyIds` 才会执行。

构造逻辑：

```js
function buildUpgradeCandidate(game, upgrade, spendableResource, cps, skipped, config) {
  if (!upgrade || upgrade.bought || upgrade.unlocked === 0) return null;
  const id = `upgrade:${upgrade.id}`;
  const name = upgrade.name || `Upgrade ${upgrade.id}`;

  if (isBlacklistedCandidate({ id, name }, config)) {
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
  const estimate = estimateUpgradeCpsGain(game, upgrade, cps, config);

  if (!estimate || !Number.isFinite(estimate.cpsGain) || estimate.cpsGain <= 0) {
    skipped.push({
      id,
      name,
      type: "upgrade",
      reason: "No safe CPS gain estimate is available for this upgrade."
    });
    return null;
  }

  const element = findUpgradeElement(upgrade);
  const hasPurchasePath = typeof upgrade.buy === "function" ||
    isElementEnabled(element);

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
    confidence: estimate.confidence || "parsed",
    tags: estimate.tags || ["upgrade"],
    canAfford: spendableResource >= cost && hasPurchasePath,
    estimate: estimate.source,
    buy: () => buyCookieClickerUpgrade(game, upgrade, element, config)
  };
}
```

升级收益估算逻辑：

```text
1. 读取升级说明 desc。
2. 去掉 HTML 并转成小写。
3. 如果升级是安全 passive CpS 候选，先做可回滚 dry-run：
   - 临时标记 upgrade.bought = 1
   - 调用 Game.CalculateGains()
   - 读取 baseline CpS 差值
   - 在 finally 中恢复 bought/unlocked/UpgradesOwned/CpS 并重新 CalculateGains()
   - 成功时 confidence = exact
4. 如果说明里出现全局饼干产量相关关键词，并且附近有百分比：
   CPS 增量 = 当前 CPS * 百分比
5. 否则如果说明是“所有建筑/每种建筑”翻倍或多倍：
   CPS 增量 = 当前 CPS * (倍数 - 1)
6. 否则尝试识别是否绑定某一类建筑：
   - 说明里出现建筑名称、单数名、复数名
   - 读取该建筑当前总 CPS
   - 如果是百分比增强：总 CPS * 百分比
   - 如果是翻倍或多倍：总 CPS * (倍数 - 1)
7. 如果仍然无法识别，并且 includeUnknownUpgrades 开启：
   CPS 增量 = 当前 CPS * unknownUpgradeCpsGainRatio
   confidence = unknown
8. 否则返回 null，跳过该升级。
```

实现形式：

```js
function estimateUpgradeCpsGain(game, upgrade, currentCps, config) {
  const description = stripHtml(readUpgradeDescription(upgrade)).toLowerCase();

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
    return {
      cpsGain: currentCps * directPercent,
      source: `upgrade-global-${(directPercent * 100).toFixed(2)}pct`,
      confidence: "parsed",
      tags: ["upgrade", "global-cps"]
    };
  }

  const allBuildingsMultiplier = readAllBuildingsMultiplier(description);
  if (allBuildingsMultiplier > 1) {
    return {
      cpsGain: currentCps * (allBuildingsMultiplier - 1),
      source: `upgrade-all-buildings-x${allBuildingsMultiplier}`,
      confidence: "parsed",
      tags: ["upgrade", "all-buildings"]
    };
  }

  const buildingEstimate = estimateBuildingTiedUpgrade(game, description);
  if (buildingEstimate) return buildingEstimate;

  if (
    config.cookieClicker.includeUnknownUpgrades &&
    config.cookieClicker.unknownUpgradeCpsGainRatio > 0
  ) {
    return {
      cpsGain: currentCps * config.cookieClicker.unknownUpgradeCpsGainRatio,
      source: "upgrade-configured-unknown-ratio",
      confidence: "unknown",
      tags: ["upgrade", "unknown"]
    };
  }

  return null;
}
```

## 9. 候选项评估

候选项构造完成后，会进入统一评估函数。这个函数会给候选项打上三个关键布尔值：

| 字段 | 含义 |
| --- | --- |
| `valid` | 成本和 CPS 增量可用，是可衡量项目。 |
| `deployable` | 当前买得起，能提升 CPS，不破坏 hard reserve，可作为基础效率层购买候选。 |
| `eligible` | 满足严格长期收益过滤，可参与长期最优排序。 |

计算公式：

```text
可花 cookies = max(0, 当前 cookies - 实际保留 cookies)
风险调整后收益向量 = 原始收益向量 * confidenceMultiplier
加权稳定收益 = passive/click/gcEV/wrinkler/offline 按 playStyle 权重折算
战略收益 = combo/season/ascension/minigame 按 playStyle 权重折算
缺口资源 = max(0, 成本 - 可花 cookies)
等待时间 = estimateTimeToEarn(缺口资源, incomeProjection, 候选新增 CpS)
回本时间 = 成本 / 加权稳定收益
基础效率 = 加权稳定收益 / 成本
有效规划期 = planningHorizonSeconds，必要时按 plannedAscensionSeconds 或游戏状态压缩
有效收益时间 = max(0, 有效规划期 - 等待时间)
预期收益 = 有效收益时间 * 加权稳定收益 + 战略收益
总罚分 = reservePenalty + riskPenalty + ascensionPenalty + comboOpportunityCost
规划期净收益 = 预期收益 - 总罚分 - 成本
规划期 ROI = 规划期净收益 / 成本
timeDiscount = max(0, 1 - 等待时间 / 有效规划期)
价值分数 = timeDiscount * (预期收益 - 总罚分) / 成本^costExponent
盈亏平衡时间 = 等待时间 + 回本时间
```

虚拟 bank 候选走专门评估：`cost` 使用距离 reserve target 的 shortfall，`expectedValueGain.total` 使用 Golden Cookie / combo bank 的启发式战略价值，且没有 `buy()`。它只会在等待时间、reserve 进度和分数阈值都达标时成为 `eligible`。

`auto` reserve 的 Lucky 目标会按阶段和玩法模式缩放。第一次飞升前和 idle 模式下 reserve strength 较低，Get Lucky 后也不会立即把完整 42000x CPS bank 当成强目标；post-ascension、mid-late、active/combo 玩法会逐步提高 reserve strength。达到目标后，完整目标保留为 soft reserve，真正的 hard reserve 只取 `autoReserveHardFloorRatio` 的目标比例。这个强度同时影响 soft reserve penalty 和虚拟 bank 候选分数。

评估结果的含义：

- `valid = false`：连基本成本或 CPS 增量都不可信，不参与决策。
- `valid = true, eligible = false, deployable = false`：可衡量，但可能买不起、被 reserve/ascension/风险规则挡住，或不是生产候选。
- `deployable = true`：买得起且能提升 CPS，即使没进入严格长期候选，也可以作为基础效率层候选。
- `eligible = true`：进入长期价值排序，主要用于战略候选、长期目标和旧分数比较。
- 购买失败冷却中的候选会出现在 skipped 日志里，直到冷却结束或之后成功购买。

## 10. 排序规则

严格长期候选排序：

```js
function compareEvaluations(left, right) {
  if (right.valueScore !== left.valueScore) {
    return right.valueScore - left.valueScore;
  }

  if (left.paybackSeconds !== right.paybackSeconds) {
    return left.paybackSeconds - right.paybackSeconds;
  }

  return right.netGainAtHorizon - left.netGainAtHorizon;
}
```

优先级：

```text
1. 价值分数更高
2. 回本时间更短
3. 规划期净收益更高
```

基础效率候选排序：

```js
function compareEfficiencyEvaluations(left, right) {
  if (right.efficiencyScore !== left.efficiencyScore) {
    return right.efficiencyScore - left.efficiencyScore;
  }
  if (left.paybackSeconds !== right.paybackSeconds) {
    return left.paybackSeconds - right.paybackSeconds;
  }
  return right.cpsGain - left.cpsGain;
}
```

优先级：

```text
1. 单位成本 CpS 增长更高
2. 回本时间更短
3. 绝对 CpS 增量更高
4. 长期价值分数作为最后 tie-break
```

旧的闲置资金部署排序仍保留给日志和长期兜底路径：

```js
function compareDeployableEvaluations(left, right, config) {
  if (left.eligible !== right.eligible) {
    return left.eligible ? -1 : 1;
  }

  if (config.deployableSortMode === "payback-first") {
    if (left.paybackSeconds !== right.paybackSeconds) {
      return left.paybackSeconds - right.paybackSeconds;
    }

    if (right.valueScore !== left.valueScore) {
      return right.valueScore - left.valueScore;
    }

    return right.netGainAtHorizon - left.netGainAtHorizon;
  }

  if (right.valueScore !== left.valueScore) {
    return right.valueScore - left.valueScore;
  }

  return right.netGainAtHorizon - left.netGainAtHorizon;
}
```

旧 deployable 优先级：

```text
1. 同时也是 eligible 的项目优先
2. 默认 value-first：价值分数更高
3. 再比较回本时间更短
4. 规划期净收益更高
```

如果 `deployableSortMode: "payback-first"`，第 2 和第 3 条会对调。普通生产购买的主路径现在优先用基础效率排序。

## 11. 决策逻辑

决策函数会先拆出几组：

```js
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
```

含义：

- `valid`：所有可衡量项目。
- `purchaseValid`：排除虚拟 bank 后的真实购买候选。
- `eligible`：严格长期候选，已按长期价值排序。
- `deployable`：当前可买、能涨 CPS、不破坏 hard reserve 的基础部署候选。
- `bankActions`：不会购买任何东西，只代表继续存 reserve 的虚拟行动。

核心决策顺序：

```text
1. 如果没有 valid 候选：observe。
2. 如果 forceBuyIds 中有当前可买真实购买候选：buy。
3. 如果 combo gate 激活：
   - 先筛出 combo-safe 候选并购买。
   - 没有安全候选时才 pause-for-combo。
4. 计算基础效率决策：
   - 当前可买生产项按 ΔCpS / cost 排序。
   - 近距离更高效率目标按 ETA 和买后延迟判断。
5. 计算 bestBankAction，并与 best purchase candidate 比较：
   - bank 等待时间必须在 bankActionMaxWaitSeconds 内。
   - bank 分数至少达到 purchaseScore * bankActionScoreRatio。
   - 通过则 reserve。
6. 如果基础效率层返回 buy/wait/reserve：执行该动作。
7. 如果基础效率层没有结果，才回到长期 eligible / deployable 兜底。
8. 只有没有安全购买、没有明确等待目标、没有 reserve/combo/ascension 动作时 observe。
```

`combo gate` 只由高杠杆点击 buff 或多个高价值 buff 叠加触发。触发后先尝试点击/combo 相关或能在窗口内回本的 combo-safe 候选；没有安全候选才 `pause-for-combo`。单独普通 Frenzy 仍会影响分段 ETA 收入估算，但不会触发暂停。

`bestOverall` 会经过 `selectBestWithHysteresis()`。如果上一次目标仍在 `targetIntentTtlMs` 内、仍然 eligible，且新目标没有超过旧目标 `targetSwitchHysteresisRatio`，脚本会继续沿用旧目标。这只影响目标选择，不会绕过 reserve、cooldown、失败冷却或购买验证。

基础效率层的等待/购买比较核心是：

```js
const scoreAdvantage = target.efficiencyScore / bestAffordable.efficiencyScore - 1;
const delayIfBuy = projectedDelayIfBuy(bestAffordable, target, snapshot);
const targetIsClose = target.waitSeconds <= config.efficiencyWaitTargetMaxSeconds;
const seriousDelay = delayIfBuy >= config.efficiencyWaitSeriousDelaySeconds ||
  delayIfBuy >= target.waitSeconds * config.efficiencyWaitDelayRatio;

if (
  targetIsClose &&
  scoreAdvantage >= config.efficiencyWaitTargetMinAdvantageRatio &&
  seriousDelay
) {
  return { action: "wait", target, comparedWith: bestAffordable };
}

return { action: "buy", candidate: bestAffordable };
}
```

## 12. 决策分支解释

### 12.1 没有可衡量项目

```js
if (!valid.length) {
  return { action: "observe" };
}
```

含义：

- 没有任何项目同时具备有效成本和有效 CPS 增量。
- 脚本不会猜测购买，避免误买非 CPS 项目。

结果：

```text
observe
```

### 12.2 Combo gate 中的安全购买

```js
if (snapshot.specialGate && snapshot.specialGate.action === "pause-for-combo") {
  const comboDecision = chooseComboPurchaseDecision(snapshot, purchaseValid, config);
  if (comboDecision) return comboDecision;
  return { action: "pause-for-combo", target: valid.sort(compareEvaluations)[0] };
}
```

含义：

- 点击爆发或多 buff combo 窗口中，普通购买先被当成风险动作过滤。
- 点击/手指升级、直接提高 combo 输出的升级，以及能在当前 combo 剩余时间内回本的高置信生产项仍可购买。
- 没有 combo-safe 候选时才暂停，避免把 bank 或操作窗口花坏。

结果：

```text
buy 或 pause-for-combo
```

### 12.3 虚拟 bank 行动优于购买

```js
if (shouldChooseBankAction(bestBankAction, bestPurchaseCandidate, config)) {
  return { action: "reserve", target: bestBankAction };
}
```

含义：

- reserve 目标尚未达成，但当前 bank 已接近目标。
- 继续存 bank 的 Golden Cookie / combo 期望价值高于当前购买候选。
- 等待补齐 reserve 的时间没有超过 `bankActionMaxWaitSeconds`。

结果：

```text
reserve
```

这不是 hard reserve 强行阻塞，而是“继续存 bank”本身成为了当前最高价值动作。

### 12.4 基础效率层优先购买

```js
const efficiencyDecision = chooseEfficiencyDecision(snapshot, purchaseValid, config);
if (efficiencyDecision) return efficiencyDecision;
```

含义：

- 从当前可买、正 CPS、不会跌破 hard reserve 的生产候选里选 `ΔCpS / cost` 最高的项目。
- 生产候选包括建筑 `buy 1`、建筑 bundle、阈值 bundle、全局 CPS、Kitten/Milk、已解析建筑升级等。
- 8 小时 horizon、24 小时回本和规划期净收益不会把普通生产项直接挡在购买入口外。

结果：

```text
buy
```

这是新的主生产购买逻辑。它避免 cookies 长时间堆着不用，同时仍然只买能可靠提升 CpS 的候选。

### 12.5 基础效率层选择等待

```text
bestAffordable = 当前可买且基础效率最高的候选
target         = 2 分钟内可达、且基础效率明显更高的候选
```

脚本会计算：

```text
效率优势 = target.efficiencyScore / bestAffordable.efficiencyScore - 1
买当前项目造成的延迟 = projectedDelayIfBuy(bestAffordable, target)
目标是否很近 = target.waitSeconds <= efficiencyWaitTargetMaxSeconds
延迟是否严重 = delay >= efficiencyWaitSeriousDelaySeconds
               或 delay >= target.waitSeconds * efficiencyWaitDelayRatio
```

含义：

- 如果更高效率目标很近，并且当前购买会严重拖慢它，就等待或 reserve。
- 如果当前购买会让目标更快到达，或只造成轻微延迟，就买当前最高效率候选。

结果：

- `wait` / `reserve`，但必须有明确目标和可解释的 ETA。

### 12.6 长期候选兜底

```js
if (bestOverall.id === bestAffordable.id) {
  return { action: "buy", candidate: bestAffordable };
}
```

含义：

- 如果基础效率层没有可用生产购买，脚本才回到原长期模型。
- 战略升级、Golden Cookie 链、minigame、season、Grandmapocalypse 等仍然由收益向量、horizon EV 和风险折扣决定。

结果：

```text
buy
```

### 12.7 最终 observe

`observe` 只应该出现在最后：

```text
没有安全的正 CpS 可买生产项
没有明确近距离等待目标
没有可执行战略购买
没有合理 reserve / combo / ascension 动作
```

结果：

```text
observe
```

这让 `observe` 变成真正的“无合理动作”，而不是严格长期模型失败后的默认状态。

## 13. 购买造成的延迟如何计算

`projectedDelayIfBuy()` 用来估算：如果现在买一个当前可负担项目，会让更高分目标晚多久买到。

实现：

```js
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
```

公式解释：

```text
不买当前项目时：
  等待目标时间 = estimateTimeToEarn(max(0, 目标成本 - 当前可花 cookies), 当前收入投影, 0)

买当前项目后：
  剩余可花 cookies = 当前可花 cookies - 当前项目成本
  等待目标时间 = estimateTimeToEarn(max(0, 目标成本 - 剩余可花 cookies), 当前收入投影, 当前项目 CpS 增量)

购买造成的延迟 = 买后等待目标时间 - 不买等待目标时间
```

`estimateTimeToEarn()` 会按 `incomeProjection.segments` 消耗缺口：当前 buff 还剩多少秒，就先用当前段速率赚；buff 结束后切到下一段，最后回到 baseline。这样 Frenzy、Building Special 等窗口不会被错误地当成永久 CpS。

注意：这个延迟可能为负数。也就是说，当前项目如果 CPS 增量很大，买了以后反而可能更快攒到更高分目标。

## 14. 购买执行

决策为 `buy` 后，不会立刻无条件购买。脚本还会检查购买冷却：

```js
if (decision.action === "buy" && decision.candidate) {
  const cooldownMs = Math.max(
    0,
    config.purchaseCooldownMs - (Date.now() - state.lastPurchaseAt)
  );

  if (cooldownMs > 0) {
    return {
      action: "wait",
      reason: "Purchase cooldown is active."
    };
  }

  const purchaseAttempt = executePurchase(decision.candidate.candidate);
  if (purchaseAttempt.ok) {
    state.lastPurchaseAt = Date.now();
    clearPurchaseFailure(decision.candidate.id);
  } else {
    recordPurchaseFailure(decision.candidate, purchaseAttempt, config);
  }
}
```

失败冷却使用候选 id 记录。第一次失败后冷却 `purchaseFailureBaseCooldownMs`，连续失败按指数增长，最高不超过 `purchaseFailureMaxCooldownMs`。冷却期间该候选会被评估层跳过，并在 skipped 日志里显示失败原因；成功购买会清掉该 id 的失败记录。

实际购买函数：

```js
function executePurchase(candidate) {
  try {
    const result = candidate.buy();
    if (result && typeof result === "object") {
      return {
        ok: result.ok !== false,
        verified: result.verified == null ? null : Boolean(result.verified),
        method: result.method || "unknown",
        message: result.message || "Purchase action completed."
      };
    }

    return {
      ok: result !== false,
      verified: null,
      method: "legacy-click",
      message: result === false
        ? "Click action reported failure."
        : "Purchase click dispatched without post-state verification."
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
```

Cookie Clicker 的 `buy()` 会返回结构化结果。建筑购买会验证 `object.amount` 是否增加；升级购买会验证 `upgrade.bought` 或 `Game.Has(name)` 是否变真。只有验证通过时才会刷新购买冷却时间。

DOM 回退点击实现：

```js
function clickElement(element) {
  if (!element) return false;
  if (!isElementEnabled(element)) return false;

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
```

元素可点击检查：

```js
function isElementEnabled(element) {
  if (!element) return false;
  if (element.disabled) return false;
  if (element.getAttribute("aria-disabled") === "true") return false;
  return !element.classList.contains("disabled") &&
    !element.classList.contains("locked");
}
```

安全边界：

- Cookie Clicker 默认使用游戏对象 `buy()`，并做状态验证。
- DOM 点击只作为回退，Generic DOM 适配器仍只点击页面元素。
- 不直接修改 cookies。
- 不直接修改 CPS。
- 不把“事件已发出”当作 Cookie Clicker 购买成功。

## 15. 用完整流程串起来

下面是去掉 UI 和日志后的完整核心伪实现：

```js
function coreOptimizerTick(config) {
  const adapter = selectAdapter(config);
  if (!adapter) {
    return {
      action: "observe",
      reason: "No adapter available."
    };
  }

  const snapshot = adapter.snapshot();
  const evaluated = snapshot.candidates.map((candidate) => {
    return evaluateCandidate(candidate, snapshot, config);
  });

  const decision = chooseDecision(snapshot, evaluated, config);

  if (decision.action !== "buy" || !decision.candidate) {
    return decision;
  }

  if (isCoolingDown(config.purchaseCooldownMs)) {
    return {
      action: "wait",
      target: decision.candidate,
      reason: "Purchase cooldown is active."
    };
  }

  const attempt = executePurchase(decision.candidate.candidate);
  return {
    ...decision,
    purchaseAttempt: attempt
  };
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
    return { action: "observe" };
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
      target: forced
    };
  }

  if (snapshot.specialGate && snapshot.specialGate.action === "pause-for-combo") {
    const comboDecision = chooseComboPurchaseDecision(snapshot, purchaseValid, config);
    if (comboDecision) return comboDecision;
    return {
      action: "pause-for-combo",
      target: valid.sort(compareEvaluations)[0],
      reason: snapshot.specialGate.reason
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
      comparedWith: bestPurchaseCandidate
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
      return { action: "reserve", target: bestReserveBlocked };
    }

    return {
      action: "observe",
      target: valid.sort(compareEvaluations)[0]
    };
  }

  return chooseLongTermFallback(snapshot, eligible, deployable, config);
}
```

## 16. 决策例子

假设当前状态：

```text
cookies = 1000
CPS = 10
规划期 = 28800 秒
```

候选项：

```text
A: 成本 1000，CPS +1
B: 成本 1300，CPS +5
```

A 当前买得起，B 还要等：

```text
A 等待时间 = 0
A 回本时间 = 1000 / 1 = 1000 秒

B 等待时间 = (1300 - 1000) / 10 = 30 秒
B 回本时间 = 1300 / 5 = 260 秒
```

B 的基础效率约为 A 的 3.8 倍，并且 30 秒内就能买到。买 A 会把 B 的 ETA 从约 30 秒拖到约 118 秒，延迟超过目标等待时间的 75%，所以脚本会倾向等待 B，而不是马上买 A。

如果 B 需要等 10 分钟，而 A 买完后 CPS 会提高，且不会严重推迟 B，那么脚本更可能先买 A，避免 cookies 闲置。

## 17. 已知局限和改进方向

| 场景 | 可能问题 | 当前处理 / 改进方向 |
| --- | --- | --- |
| 完整购买序列 | 当前逻辑只评估下一次购买，单步最优不保证全局最优 | 未来可加 rollout simulation，模拟 N 步后比较最终 cookies、CPS 或总收益 |
| Golden Cookie 需要 bank | 把 cookies 花光可能降低 Lucky 等 bank 相关收益 | 已加入 `reserveCookiesMode`、虚拟 bank 候选、黄金 cookie 链评分和普通 golden cookie 自动点击器 |
| 建筑阈值 / bundle | 只看 `buy 1` 会低估接近 10/25/50/100 等阈值的动作 | 已加入 `buy 10` 和小型 threshold bundle；完整“买到阈值后连买升级”的路径仍是未来方向 |
| 普通 Frenzy | 把单独 Frenzy 当 combo 会让脚本频繁暂停 | 普通 Frenzy 只进入分段 ETA；高杠杆 combo 会先允许 combo-safe 购买，没有安全候选才 `pause-for-combo` |
| 购买失败 | 坏候选反复执行会刷日志并阻塞其他候选 | 已加入按候选 id 的失败冷却和 skipped 日志 |
| 未知升级 | 统一按 5% 当前 CPS 估算可能严重误判 | 安全 passive CpS 升级会先尝试 dry-run；仍未知的升级默认不自动购买，除非开启、加入白名单或加入强制购买 |
| 建筑 synergy | 边际模拟仍可能漏掉少数复杂全局状态 | 已先用可回滚的 `CalculateGains()` 边际模拟，再逐级回退到缓存字段 |
| Kitten / Milk / Golden Cookie / 点击升级 | 这些收益不总是 passive CPS，仍有启发式误差 | passive 升级会尝试 dry-run；连点器运行时会自动提升有效玩法模式；Lucky day / Serendipity / Get lucky 作为黄金 cookie 链评分 |
| 短回本小项目很多 | 过度按回本排序会碎买 | 已加入 `deployableSortMode`，默认 `value-first` |
| 即将 ascension | 长回本项目实际价值下降 | 已加入手动 `ascensionMode: "manual"` 和 `plannedAscensionSeconds` |

## 18. 未来增强：rollout 和升级链

当前实现已经把收益拆成 `gainVector`，并会对安全 passive CpS 升级尝试 dry-run。下一步瓶颈不是单项收益字段，而是完整购买路径：脚本仍主要决定“下一步买什么”，没有搜索“接下来几步怎么走”。

下一阶段可以加轻量 rollout：

```text
1. 取基础效率层 top 5-10 个候选作为第一步。
2. 假设买入第一步，更新 cookies 和 CpS 的近似状态。
3. 用同一套基础效率规则模拟第 2-3 步。
4. 比较 5 分钟、15 分钟、1 小时后的 CpS 和剩余 cookies。
5. 选择 rollout 分数最高路径的第一步。
```

完整“买建筑到阈值 + 解锁升级 + 购买升级”的 chain candidate 也属于 rollout 的一部分。它需要可靠判断某个阈值会出现哪些升级，以及升级成本和最终 CpS 差值；在这之前，小型 threshold bundle 只是保守近似。

## 19. 源码对应关系

| 逻辑 | 源码函数 |
| --- | --- |
| 周期入口 | `runCycle()` |
| 适配器选择 | `selectAdapter()` |
| Cookie Clicker 状态读取 | `CookieClickerAdapter.snapshot()` |
| 建筑候选构造 | `CookieClickerAdapter.buildBuildingCandidate()` |
| 升级候选构造 | `CookieClickerAdapter.buildUpgradeCandidate()` |
| 建筑 CPS 估算 | `estimateBuildingCpsGain()` |
| 升级 CPS 估算 | `estimateUpgradeCpsGain()` |
| 分段收入投影 | `buildIncomeProjection()` |
| ETA 估算 | `estimateTimeToEarn()` |
| 候选项打分 | `evaluateCandidate()` |
| 长期候选排序 | `compareEvaluations()` |
| 闲置资金候选排序 | `compareDeployableEvaluations()` |
| 最终决策 | `chooseDecision()` |
| combo 安全购买过滤 | `chooseComboPurchaseDecision()` |
| 银行保留计算 | `calculateReserveStatus()` |
| 有效规划期计算 | `getEffectivePlanningHorizonSeconds()` |
| 购买延迟估算 | `projectedDelayIfBuy()` |
| 执行购买 | `executePurchase()` |
| 页面点击 | `clickElement()` |
| 最近决策统计 | `buildDecisionStats()` / `window.CPSOptimizer.getDecisionStats(minutes)` |

## 20. 最短总结

核心购买逻辑可以压缩成一句话：

```text
脚本以当前可买项的 `ΔCpS / cost` 为主入口，用分段 ETA 判断是否值得等待更强目标，并用 hard reserve、combo-safe 过滤和战略 EV 保护特殊窗口；长期价值模型仍参与排序和兜底，但不会再因为 8 小时净收益模型不给答案就默认 `observe`。
```
