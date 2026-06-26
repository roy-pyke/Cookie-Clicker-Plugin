# Cookie Clicker 核心购买逻辑说明

本文档独立说明 `cps-long-term-optimizer.user.js` 里的核心购买逻辑。它覆盖三部分：

- 脚本如何收集可购买项目。
- 脚本如何计算每个项目的长期价值。
- 脚本如何决定现在买、继续等待、保留 bank、观察或暂停等待 combo。

本文只描述购买优化器。连点器、面板 UI、日志渲染不是核心购买逻辑，这里不展开。

## 1. 总体目标

脚本的目标不是“只要买得起就买”，也不是单纯比较 `cost / cpsGain`，而是在有限规划期内，结合玩法模式、bank reserve、特殊 buff 窗口、ascension horizon 和候选项风险，选择长期预期收益更高的购买动作。

每个购买周期会做一次完整决策：

```text
读取当前 cookies 和 CPS
  -> 归一化 baseline CPS、live CPS、短期收入、玩法模式、horizon 和 reserve
  -> 构造所有候选购买项
  -> 为每个候选项分类，并估算收益向量
  -> 计算等待时间、回本时间、预期收益、reserve/风险/ascension/combo 罚分和价值分数
  -> 先检查 combo 等特殊机制门控
  -> 选出最优长期候选和当前可买候选
  -> 判断是 buy、wait、reserve、observe，还是 pause-for-combo
  -> 如果决定购买，模拟页面普通点击
```

核心原则：

- 优先购买有限 horizon 内总预期价值最高的项目。
- 对建筑、全局产量、Kitten/Milk、已解析建筑升级等高置信候选优先用稳定收益建模。
- Golden Cookie、Wrinkler、Season、Grandmapocalypse、点击/combo 相关项目进入收益向量，而不是强行折算成普通 CPS。
- `active` / `hybrid` 模式会保护 Lucky bank；`auto` reserve 在达到目标 bank 后保护底线，显式 `lucky` / `custom` 模式为严格保留。
- 当前有 Frenzy、Click Frenzy、Dragonflight、Elder Frenzy、Building Special 等 combo 窗口时，默认暂停普通购买。
- 如果最高分项目暂时买不起，会判断是否值得等。
- 如果当前已有可买且能提升 CPS 的项目，并且回本合理，会倾向于把闲置 cookies 部署出去。
- 只有当更高分目标很快能买到，或现在购买会严重拖慢更高分目标时，才继续攒钱。
- 未知升级默认不自动购买；强状态切换和 unsafe 项直接跳过。
- 默认购买只通过页面按钮点击完成，不直接修改 `Game.cookies` 或 `Game.cookiesPs`。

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
  reserveCookiesMode: "auto",
  reserveCookiesMultiplier: 6000,
  customReserveCookies: 0,
  costExponent: 0.9,
  softReservePenaltyRatio: 0.6,
  pauseForComboWindows: true,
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
  confidenceMultipliers: {
    exact: 1,
    high: 0.95,
    parsed: 0.85,
    heuristic: 0.55,
    unknown: 0,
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
    allowDirectGameBuyFallback: false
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
| `maxAffordablePaybackSeconds` | 闲置资金部署时，可买项目允许的最长回本时间。默认 24 小时。 |
| `reserveCookiesMode` | 银行 cookies 保留模式：`auto`、`none`、`lucky` 或 `custom`。 |
| `reserveCookiesMultiplier` | `lucky` 模式下保留当前 CPS 的多少倍。默认 6000。 |
| `customReserveCookies` | `custom` 模式下固定保留多少 cookies。 |
| `costExponent` | 价值分数里的成本指数。越接近 1，越偏向低成本快回本；默认 0.9。 |
| `softReservePenaltyRatio` | 跌破 soft reserve 时的罚分比例。 |
| `pauseForComboWindows` | 是否在明显 combo buff 窗口暂停普通购买。 |
| `onlineFraction` | 估算在线时长占比，用于 idle/hybrid 权重。 |
| `attentionRate` | 估算在线时抓 Golden Cookie / combo 的能力，用于 active/hybrid 权重。 |
| `deployableSortMode` | 闲置资金候选排序：`value-first` 或 `payback-first`。 |
| `minCpsGain` | CPS 增量低于该值就认为没有收益。 |
| `minNetGainRatio` | 规划期净收益下限。默认 0，即不能为负。 |
| `waitScoreAdvantageRatio` | 更高分目标至少领先当前可买项目多少，才值得考虑等待。默认 35%。 |
| `waitMinDelaySeconds` | 当前购买造成的目标延迟至少达到多久，才算明显延迟。默认 2 分钟。 |
| `waitDelayRatio` | 当前购买造成的目标延迟至少达到目标原等待时间的多少比例，才算明显延迟。默认 50%。 |
| `maxBetterCandidateWaitSeconds` | 如果更高分目标在该时间内可买，优先等待。默认 45 秒。 |
| `maxPurchaseDelayForBetterCandidateSeconds` | 当前购买若让更高分目标延迟超过该值，可能放弃购买。默认 5 分钟。 |
| `confidenceMultipliers` | 按估算置信度折扣收益向量。支持 `exact`、`high`、`parsed`、`heuristic`、`unknown`、`unsafe`。 |
| `allowUnknownUpgradePurchase` | 是否允许未知收益升级参与自动购买。默认关闭。 |
| `blacklistIds` / `blacklistNames` | 永远不自动购买的项目。 |
| `whitelistIds` | 放行特定低置信度或未知收益项目。 |
| `forceBuyIds` | 指定项目买得起时优先购买。 |
| `ascensionMode` | `manual` 时会用计划 ascension 时间压缩规划期。 |
| `plannedAscensionSeconds` | 计划多少秒后 ascension。 |
| `playStyle` | 当前玩法模式：`idle`、`active` 或 `hybrid`。默认 `hybrid`。 |
| `unknownUpgradeCpsGainRatio` | 无法精确识别收益的普通升级，按当前 CPS 的多少估算。默认 5%。 |
| `allowDirectGameBuyFallback` | 找不到升级 DOM 元素时，是否允许直接调用游戏对象的 `buy()`。默认关闭。 |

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
  const evaluated = snapshot.candidates.map((candidate) => {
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
  effectiveIncomeRateShort,  // 等待时间使用的短期收入率
  reserveStatus,             // hard/soft/lucky/combo/season/meta reserve 摘要
  horizonStatus,             // 当前规划期与 ascension 压缩情况
  modeStatus,                // idle/active/hybrid 权重
  stageStatus,               // 当前阶段摘要
  specialState,              // buff、wrinkler、season、Grandmapocalypse 等状态
  specialGate,               // 例如 pause-for-combo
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
  const reserveStatus = calculateReserveStatus(resource, baselineCps, specialState, config);
  const spendableResource = reserveStatus.spendableAfterHardReserve;
  const candidates = [];
  const skipped = [];

  if (config.cookieClicker.includeBuildings) {
    for (const object of game.ObjectsById || []) {
      const candidate = buildBuildingCandidate(game, object, resource, spendableResource, skipped, config);
      if (candidate) candidates.push(candidate);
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

  return { resource, reserveStatus, spendableResource, cps: liveCps, baselineCps, specialState, candidates, skipped };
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
  buy: () => clickElement(element)
}
```

字段含义：

| 字段 | 含义 |
| --- | --- |
| `id` | 稳定标识。建筑是 `building:<id>`，升级是 `upgrade:<id>`。 |
| `name` | 显示名称。 |
| `type` | 类型，通常是 `building` 或 `upgrade`。 |
| `targetClass` | 收益机制分类，例如 `building`、`global-cps`、`kitten-milk`、`golden-cookie-upgrade`、`grandmapocalypse`。 |
| `cost` | 当前购买成本。 |
| `rawCpsGain` | 按当前玩法权重折算后的原始稳定收益率。 |
| `cpsGain` / `adjustedCpsGain` | 经过置信度折扣后的稳定收益率。 |
| `gainVector` | 收益向量：`passive`、`click`、`gcEV`、`combo`、`wrinkler`、`season`、`ascension`、`minigame`、`offline`。 |
| `confidence` | 收益估算置信度：`exact`、`high`、`parsed`、`heuristic`、`unknown` 或 `unsafe`。 |
| `confidenceMultiplier` | 当前置信度对应的收益折扣。 |
| `tags` | 候选项标签，例如 `building`、`global-cps`、`unknown`。 |
| `canAfford` | 扣除 hard reserve 后是否允许购买，且页面按钮是否可点击。 |
| `purchaseAvailable` | 游戏实际 cookies 是否足够购买，不考虑 reserve。 |
| `estimate` | CPS 增量估算来源。 |
| `buy` | 安全购买动作。默认是点击页面元素。 |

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
    canAfford: spendableResource >= cost && isElementEnabled(element),
    estimate: "cookie-clicker-building",
    buy: () => clickElement(element)
  };
}
```

注意：这里的建筑 CPS 增量是基于当前游戏对象的近似边际收益。它通常能反映建筑当前产能，但不保证在所有 synergy、全局倍率或特殊状态下严格等于“再买一个建筑”的真实边际 CPS。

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
- 估算置信度是 `unknown`，且没有开启 `allowUnknownUpgradePurchase`，也没有加入 `whitelistIds` 或 `forceBuyIds`。
- 找不到可点击元素，且没有启用直接购买回退。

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

  if (
    estimate.confidence === "unknown" &&
    !config.allowUnknownUpgradePurchase &&
    !isWhitelistedCandidate({ id, name }, config) &&
    !isForceBuyCandidate({ id, name }, config)
  ) {
    skipped.push({
      id,
      name,
      type: "upgrade",
      reason: "Unknown upgrade confidence is disabled by allowUnknownUpgradePurchase."
    });
    return null;
  }

  const element = findUpgradeElement(upgrade);
  const hasSafeClick = Boolean(element) ||
    config.cookieClicker.allowDirectGameBuyFallback;

  if (!hasSafeClick) {
    skipped.push({
      id,
      name,
      type: "upgrade",
      reason: "No clickable upgrade element was found."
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
    canAfford: spendableResource >= cost && (element ? isElementEnabled(element) : true),
    estimate: estimate.source,
    buy: () => {
      if (element) return clickElement(element);

      if (
        config.cookieClicker.allowDirectGameBuyFallback &&
        typeof upgrade.buy === "function"
      ) {
        upgrade.buy(1);
        return true;
      }

      return false;
    }
  };
}
```

升级收益估算逻辑：

```text
1. 读取升级说明 desc。
2. 去掉 HTML 并转成小写。
3. 如果说明里出现全局饼干产量相关关键词，并且附近有百分比：
   CPS 增量 = 当前 CPS * 百分比
4. 否则如果说明是“所有建筑/每种建筑”翻倍或多倍：
   CPS 增量 = 当前 CPS * (倍数 - 1)
5. 否则尝试识别是否绑定某一类建筑：
   - 说明里出现建筑名称、单数名、复数名
   - 读取该建筑当前总 CPS
   - 如果是百分比增强：总 CPS * 百分比
   - 如果是翻倍或多倍：总 CPS * (倍数 - 1)
6. 如果仍然无法识别，并且 includeUnknownUpgrades 开启：
   CPS 增量 = 当前 CPS * unknownUpgradeCpsGainRatio
   confidence = unknown
7. 否则返回 null，跳过该升级。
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
| `deployable` | 当前买得起，能提升 CPS，回本时间在闲置资金部署阈值内。 |
| `eligible` | 满足严格长期收益过滤，可参与长期最优排序。 |

计算公式：

```text
可花 cookies = max(0, 当前 cookies - 实际保留 cookies)
风险调整后 CPS 增量 = 原始 CPS 增量 * confidenceMultiplier
缺口资源 = max(0, 成本 - 可花 cookies)
等待时间 = 缺口资源 / 当前 CPS
回本时间 = 成本 / 风险调整后 CPS 增量
有效规划期 = ascensionMode 为 manual 时 min(planningHorizonSeconds, plannedAscensionSeconds)，否则 planningHorizonSeconds
有效收益时间 = max(0, 有效规划期 - 等待时间)
规划期净收益 = 有效收益时间 * 风险调整后 CPS 增量 - 成本
规划期 ROI = 规划期净收益 / 成本
等待惩罚 = 1 + 等待时间 / 有效规划期
价值分数 = 规划期 ROI / 等待惩罚
盈亏平衡时间 = 等待时间 + 回本时间
```

实现逻辑：

```js
function evaluateCandidate(candidate, snapshot, config) {
  const cost = Number(candidate.cost);
  const spendableResource = Math.max(0, Number(snapshot.spendableResource ?? snapshot.resource) || 0);
  const cps = Math.max(0, Number(snapshot.cps) || 0);
  const rawCpsGain = Number(candidate.rawCpsGain ?? candidate.cpsGain);
  const confidence = normalizeConfidence(candidate.confidence);
  const confidenceMultiplier = getConfidenceMultiplier(confidence, config);
  const cpsGain = rawCpsGain * confidenceMultiplier;
  const canAfford = candidate.canAfford == null
    ? spendableResource >= cost
    : Boolean(candidate.canAfford);
  const horizonSeconds = getEffectivePlanningHorizonSeconds(config);

  const result = {
    id: candidate.id,
    name: candidate.name || candidate.id || "Unnamed candidate",
    type: candidate.type || "item",
    candidate,
    cost,
    cpsGain,
    rawCpsGain,
    adjustedCpsGain: cpsGain,
    canAfford,
    confidence,
    confidenceMultiplier,
    tags: Array.isArray(candidate.tags) ? candidate.tags.slice() : [],
    estimate: candidate.estimate || "provided",
    waitSeconds: Infinity,
    paybackSeconds: Infinity,
    breakEvenSeconds: Infinity,
    netGainAtHorizon: -Infinity,
    roiAtHorizon: -Infinity,
    valueScore: -Infinity,
    valid: false,
    eligible: false,
    deployable: false,
    skipReason: ""
  };

  if (isBlacklistedCandidate(result, config)) {
    result.skipReason = "Candidate is blacklisted by configuration.";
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

  if (!Number.isFinite(rawCpsGain) || rawCpsGain < config.minCpsGain) {
    result.skipReason = "CPS gain is missing, zero, or too small.";
    return result;
  }

  if (!Number.isFinite(cpsGain) || cpsGain < config.minCpsGain) {
    result.skipReason = `Risk-adjusted CPS gain is too small at confidence "${confidence}".`;
    return result;
  }

  const missingResource = Math.max(0, cost - spendableResource);
  const waitSeconds = missingResource === 0
    ? 0
    : cps > 0
      ? missingResource / cps
      : Infinity;

  const paybackSeconds = cost / cpsGain;
  const activeSeconds = Math.max(0, horizonSeconds - waitSeconds);
  const netGainAtHorizon = activeSeconds * cpsGain - cost;
  const roiAtHorizon = cost > 0 ? netGainAtHorizon / cost : Infinity;
  const waitPenalty = 1 + waitSeconds / Math.max(1, horizonSeconds);
  const valueScore = roiAtHorizon / waitPenalty;

  result.waitSeconds = waitSeconds;
  result.paybackSeconds = paybackSeconds;
  result.breakEvenSeconds = waitSeconds + paybackSeconds;
  result.netGainAtHorizon = netGainAtHorizon;
  result.roiAtHorizon = roiAtHorizon;
  result.valueScore = valueScore;
  result.valid = true;

  if (!candidate.buy || typeof candidate.buy !== "function") {
    result.skipReason = "Candidate has no safe click action.";
    return result;
  }

  if (
    config.buyAffordablePositiveCps &&
    canAfford &&
    Number.isFinite(paybackSeconds) &&
    paybackSeconds <= config.maxAffordablePaybackSeconds
  ) {
    result.deployable = true;
  }

  if (!Number.isFinite(waitSeconds) || waitSeconds > config.maxReasonableWaitSeconds) {
    result.skipReason = "Wait time is too long.";
    return result;
  }

  if (!Number.isFinite(paybackSeconds) || paybackSeconds > config.maxPaybackSeconds) {
    result.skipReason = "Payback time is too long.";
    return result;
  }

  if (netGainAtHorizon < cost * config.minNetGainRatio) {
    result.skipReason = "Net gain inside the planning horizon is too low.";
    return result;
  }

  result.eligible = true;
  return result;
}
```

评估结果的含义：

- `valid = false`：连基本成本或 CPS 增量都不可信，不参与决策。
- `valid = true, eligible = false, deployable = false`：可衡量，但不值得买，也不适合闲置资金部署。
- `deployable = true`：买得起且能提升 CPS，即使没进入严格长期候选，也可以作为避免资金闲置的备选。
- `eligible = true`：进入长期价值排序，是主要购买目标来源。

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

闲置资金部署候选排序：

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

优先级：

```text
1. 同时也是 eligible 的项目优先
2. 默认 value-first：价值分数更高
3. 再比较回本时间更短
4. 规划期净收益更高
```

如果 `deployableSortMode: "payback-first"`，第 2 和第 3 条会对调，更偏早期滚雪球。

## 11. 决策逻辑

决策函数会先拆出三组：

```js
const valid = evaluated.filter((candidate) => candidate.valid);
const eligible = valid
  .filter((candidate) => candidate.eligible)
  .sort(compareEvaluations);
const deployable = valid
  .filter((candidate) => candidate.deployable)
  .sort((left, right) => compareDeployableEvaluations(left, right, config));
```

含义：

- `valid`：所有可衡量项目。
- `eligible`：严格长期候选，已按长期价值排序。
- `deployable`：当前可买、能涨 CPS、回本合理的项目，已按部署价值排序。

完整决策实现：

```js
function chooseDecision(snapshot, evaluated, config) {
  const valid = evaluated.filter((candidate) => candidate.valid);
  const eligible = valid
    .filter((candidate) => candidate.eligible)
    .sort(compareEvaluations);
  const deployable = valid
    .filter((candidate) => candidate.deployable)
    .sort((left, right) => compareDeployableEvaluations(left, right, config));

  if (!valid.length) {
    return {
      action: "observe",
      reason: "No measurable purchase candidates were found."
    };
  }

  const forced = valid.find((candidate) => {
    return candidate.canAfford &&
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

  if (!eligible.length) {
    const bestDeployable = deployable[0];

    if (bestDeployable) {
      return {
        action: "buy",
        candidate: bestDeployable,
        target: bestDeployable,
        reason: `${bestDeployable.name} is affordable, increases CPS now, and pays back in ${formatDuration(bestDeployable.paybackSeconds)}; deploying idle capital is better than observing.`
      };
    }

    const bestObserved = valid.sort(compareEvaluations)[0];
    return {
      action: "observe",
      target: bestObserved,
      reason: "Candidates exist, but none have positive long-term value inside the configured horizon/payback limits."
    };
  }

  const bestOverall = eligible[0];
  const bestAffordable = eligible.find((candidate) => candidate.canAfford) ||
    deployable[0];

  if (!bestAffordable) {
    if (
      Number.isFinite(bestOverall.waitSeconds) &&
      bestOverall.waitSeconds <= config.maxReasonableWaitSeconds
    ) {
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
  const scoreAdvantage = (bestOverall.valueScore - bestAffordable.valueScore) /
    scoreBase;
  const delayIfBuy = projectedDelayIfBuy(bestAffordable, bestOverall, snapshot);

  const meaningfulAdvantage = scoreAdvantage >= config.waitScoreAdvantageRatio;
  const delayRatio = Math.max(0, Number(config.waitDelayRatio) || 0);
  const proportionalDelayLimit = Number.isFinite(bestOverall.waitSeconds)
    ? bestOverall.waitSeconds * delayRatio
    : Infinity;

  const purchaseWouldDelayTarget =
    delayIfBuy >= config.waitMinDelaySeconds &&
    delayIfBuy >= proportionalDelayLimit;

  const targetIsVeryClose =
    bestOverall.waitSeconds <= config.maxBetterCandidateWaitSeconds;

  const purchaseWouldCauseSeriousDelay =
    delayIfBuy >= config.maxPurchaseDelayForBetterCandidateSeconds &&
    purchaseWouldDelayTarget;

  if (
    meaningfulAdvantage &&
    (targetIsVeryClose || purchaseWouldCauseSeriousDelay)
  ) {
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

### 12.2 没有严格长期候选，但有闲置资金候选

```js
if (!eligible.length) {
  const bestDeployable = deployable[0];
  if (bestDeployable) return { action: "buy", candidate: bestDeployable };
}
```

含义：

- 没有项目满足严格的等待时间、回本时间、规划期净收益条件。
- 但存在当前买得起、能提升 CPS、回本时间在 `maxAffordablePaybackSeconds` 内的项目。

结果：

```text
buy
```

这是“闲置资金部署”逻辑。它避免 cookies 长时间堆着不用，导致当前 CPS 增长过慢。

### 12.3 有严格长期候选，但当前都买不起

```js
if (!bestAffordable) {
  if (bestOverall.waitSeconds <= config.maxReasonableWaitSeconds) {
    return { action: "wait", target: bestOverall };
  }

  return { action: "observe", target: bestOverall };
}
```

含义：

- 存在长期价值最高的项目 `bestOverall`。
- 但没有任何可买的严格候选或闲置资金候选。

结果：

- 如果等待时间可接受：`wait`
- 如果等待时间过长：`observe`

### 12.4 最优长期项目已经买得起

```js
if (bestOverall.id === bestAffordable.id) {
  return { action: "buy", candidate: bestAffordable };
}
```

含义：

- 价值分数最高的项目就是当前买得起的项目。
- 不需要继续攒钱。

结果：

```text
buy
```

### 12.5 更高分目标买不起，但当前有可买项目

这是最重要的取舍分支：

```text
bestOverall   = 全局长期价值最高的项目，但可能买不起
bestAffordable = 当前最值得买的可负担项目，可能来自 eligible，也可能来自 deployable
```

脚本会计算：

```text
分数优势 = (bestOverall.valueScore - bestAffordable.valueScore) / abs(bestAffordable.valueScore)
买当前项目造成的延迟 = projectedDelayIfBuy(bestAffordable, bestOverall)
更高分目标是否很快能买到 = bestOverall.waitSeconds <= maxBetterCandidateWaitSeconds
延迟是否严重 = delayIfBuy >= maxPurchaseDelayForBetterCandidateSeconds
```

如果同时满足：

```text
更高分目标分数优势足够大
并且
  更高分目标很快能买到
  或者
  现在购买会严重推迟更高分目标
```

结果：

```text
wait
```

否则：

```text
buy bestAffordable
```

这就是脚本在“继续攒钱买最优项”和“先买当前划算项提高 CPS”之间的核心平衡。

## 13. 购买造成的延迟如何计算

`projectedDelayIfBuy()` 用来估算：如果现在买一个当前可负担项目，会让更高分目标晚多久买到。

实现：

```js
function projectedDelayIfBuy(affordableCandidate, targetCandidate, snapshot) {
  if (!affordableCandidate || !targetCandidate || targetCandidate.canAfford) {
    return 0;
  }

  const resource = Math.max(0, Number(snapshot.spendableResource ?? snapshot.resource) || 0);
  const cps = Math.max(0, Number(snapshot.cps) || 0);
  if (cps <= 0) return Infinity;

  const targetCost = targetCandidate.cost;
  const noBuyWait = Math.max(0, targetCost - resource) / cps;

  const resourceAfterBuy = resource - affordableCandidate.cost;
  const cpsAfterBuy = cps + affordableCandidate.cpsGain;
  if (cpsAfterBuy <= 0) return Infinity;

  const waitAfterBuy = Math.max(0, targetCost - resourceAfterBuy) / cpsAfterBuy;
  return waitAfterBuy - noBuyWait;
}
```

公式解释：

```text
不买当前项目时：
  等待目标时间 = max(0, 目标成本 - 当前可花 cookies) / 当前 CPS

买当前项目后：
  剩余可花 cookies = 当前可花 cookies - 当前项目成本
  新 CPS = 当前 CPS + 当前项目 CPS 增量
  等待目标时间 = max(0, 目标成本 - 剩余可花 cookies) / 新 CPS

购买造成的延迟 = 买后等待目标时间 - 不买等待目标时间
```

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
  }
}
```

实际购买函数：

```js
function executePurchase(candidate) {
  try {
    const result = candidate.buy();
    return {
      ok: result !== false,
      message: result === false
        ? "Click action reported failure."
        : "Purchase click dispatched."
    };
  } catch (error) {
    return {
      ok: false,
      message: error && error.message ? error.message : String(error)
    };
  }
}
```

默认点击实现：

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

- 默认只点击页面元素。
- 不直接修改 cookies。
- 不直接修改 CPS。
- 不绕过页面按钮状态。
- 只有 `allowDirectGameBuyFallback` 被手动设为 `true` 时，才可能在找不到升级按钮时调用 `upgrade.buy(1)`。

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
  const eligible = valid
    .filter((candidate) => candidate.eligible)
    .sort(compareEvaluations);
  const deployable = valid
    .filter((candidate) => candidate.deployable)
    .sort((left, right) => compareDeployableEvaluations(left, right, config));

  if (!valid.length) {
    return { action: "observe" };
  }

  const forced = valid.find((candidate) => {
    return candidate.canAfford &&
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

  if (!eligible.length) {
    const bestDeployable = deployable[0];
    if (bestDeployable) {
      return {
        action: "buy",
        candidate: bestDeployable,
        target: bestDeployable
      };
    }

    return {
      action: "observe",
      target: valid.sort(compareEvaluations)[0]
    };
  }

  const bestOverall = eligible[0];
  const bestAffordable = eligible.find((candidate) => candidate.canAfford) ||
    deployable[0];

  if (!bestAffordable) {
    if (
      Number.isFinite(bestOverall.waitSeconds) &&
      bestOverall.waitSeconds <= config.maxReasonableWaitSeconds
    ) {
      return {
        action: "wait",
        target: bestOverall
      };
    }

    return {
      action: "observe",
      target: bestOverall
    };
  }

  if (bestOverall.id === bestAffordable.id) {
    return {
      action: "buy",
      candidate: bestAffordable,
      target: bestAffordable
    };
  }

  const scoreBase = Math.max(Math.abs(bestAffordable.valueScore), 0.000001);
  const scoreAdvantage = (bestOverall.valueScore - bestAffordable.valueScore) /
    scoreBase;
  const delayIfBuy = projectedDelayIfBuy(bestAffordable, bestOverall, snapshot);

  const meaningfulAdvantage =
    scoreAdvantage >= config.waitScoreAdvantageRatio;

  const proportionalDelayLimit =
    Number.isFinite(bestOverall.waitSeconds)
      ? bestOverall.waitSeconds * Math.max(0, Number(config.waitDelayRatio) || 0)
      : Infinity;

  const purchaseWouldDelayTarget =
    delayIfBuy >= config.waitMinDelaySeconds &&
    delayIfBuy >= proportionalDelayLimit;

  const targetIsVeryClose =
    bestOverall.waitSeconds <= config.maxBetterCandidateWaitSeconds;

  const purchaseWouldCauseSeriousDelay =
    delayIfBuy >= config.maxPurchaseDelayForBetterCandidateSeconds &&
    purchaseWouldDelayTarget;

  if (
    meaningfulAdvantage &&
    (targetIsVeryClose || purchaseWouldCauseSeriousDelay)
  ) {
    return {
      action: "wait",
      target: bestOverall,
      comparedWith: bestAffordable
    };
  }

  return {
    action: "buy",
    candidate: bestAffordable,
    target: bestAffordable,
    comparedWith: bestOverall
  };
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

B 的长期价值大概率更高，并且 30 秒内就能买到。因为默认 `maxBetterCandidateWaitSeconds = 45`，脚本会倾向等待 B，而不是马上买 A。

如果 B 需要等 10 分钟，而 A 买完后 CPS 会提高，且不会严重推迟 B，那么脚本更可能先买 A，避免 cookies 闲置。

## 17. 已知局限和改进方向

| 场景 | 可能问题 | 当前处理 / 改进方向 |
| --- | --- | --- |
| 完整购买序列 | 当前逻辑只评估下一次购买，单步最优不保证全局最优 | 未来可加 rollout simulation，模拟 N 步后比较最终 cookies、CPS 或总收益 |
| Golden Cookie 需要 bank | 把 cookies 花光可能降低 Lucky 等 bank 相关收益 | 已加入 `reserveCookiesMode`，可保留 `currentCps * reserveCookiesMultiplier` 或固定 cookies |
| 未知升级 | 统一按 5% 当前 CPS 估算可能严重误判 | 已加入 `confidence`，未知升级默认不自动购买，除非开启、加入白名单或加入强制购买 |
| 建筑 synergy | 当前建筑 CPS 增量是近似边际收益 | 未来可加安全 dry-run diff，但必须保证完全回滚，不污染存档 |
| Kitten / Milk / Golden Cookie / 点击升级 | 这些收益不总是 passive CPS，文本解析可能低估或跳过 | `playStyle` 先预留，未来可引入 expected-value gain |
| 短回本小项目很多 | 过度按回本排序会碎买 | 已加入 `deployableSortMode`，默认 `value-first` |
| 即将 ascension | 长回本项目实际价值下降 | 已加入手动 `ascensionMode: "manual"` 和 `plannedAscensionSeconds` |

## 18. 未来增强：expected-value 和 dry-run

当前实现仍然把收益统一折算为风险调整后的 `cpsGain`。这让实现稳定，但无法完整表达点击收益、Golden Cookie 期望收益、Wrinkler、掉落概率、Season 或 combo 类收益。

未来可以把候选项收益扩展成：

```js
{
  cpsGain,
  clickGain,
  goldenCookieEvGain,
  wrinklerEvGain,
  dropRateGain,
  totalExpectedGain
}
```

排序时再根据 `playStyle` 折算：

```text
effectiveGain = cpsGain
  + activeWeight * clickGain
  + goldenCookieWeight * goldenCookieEvGain
  + wrinklerWeight * wrinklerEvGain
```

另一个增强方向是安全差分估算：

```text
1. 记录当前 Game 状态。
2. 在可完全回滚的模拟状态里临时应用候选购买效果。
3. 调用 Game.CalculateGains()。
4. 读取新的 Game.cookiesPs。
5. 还原所有临时状态。
6. cpsGain = newCps - oldCps。
```

这部分不能贸然实现，因为 Cookie Clicker 内部状态复杂。如果回滚不完整，会污染真实存档。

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
| 候选项打分 | `evaluateCandidate()` |
| 长期候选排序 | `compareEvaluations()` |
| 闲置资金候选排序 | `compareDeployableEvaluations()` |
| 最终决策 | `chooseDecision()` |
| 银行保留计算 | `calculateReserveCookies()` |
| 有效规划期计算 | `getEffectivePlanningHorizonSeconds()` |
| 购买延迟估算 | `projectedDelayIfBuy()` |
| 执行购买 | `executePurchase()` |
| 页面点击 | `clickElement()` |

## 20. 最短总结

核心购买逻辑可以压缩成一句话：

```text
脚本使用有限规划期内的单步边际收益模型，为每个建筑和升级估算成本、等待时间、回本时间、CPS 增量和风险调整后的价值分数；它优先购买当前最有长期价值的项目，并在“等待高价值目标”和“部署闲置 cookies 提升当前增长率”之间做启发式权衡，但不保证全局最优购买序列。
```
