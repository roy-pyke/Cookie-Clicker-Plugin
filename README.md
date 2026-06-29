# CPS Long-Term Optimizer

这是一个面向 Cookie Clicker / 网页挂机 / 数值增长类游戏的自动购买决策脚本。它不会修改游戏资源、不会绕过服务器、不会发送异常请求；Cookie Clicker 购买默认优先调用游戏自身的 `buy()` 接口并验证状态变化，DOM 点击只作为回退。

核心文件：

- `cps-long-term-optimizer.user.js`：完整 userscript，可持续运行。
- `CORE_PURCHASE_LOGIC.md`：购买决策、打分公式和实现细节的独立说明。

## 启动

推荐用 Tampermonkey / Violentmonkey：

1. 新建 userscript。
2. 把 `cps-long-term-optimizer.user.js` 的内容粘进去并保存。
3. 打开 Cookie Clicker 页面。
4. 在页面右下角面板点 `Start`，或在浏览器控制台运行：

```js
window.CPSOptimizer.start();
```

也可以临时测试一次，不持续运行：

```js
window.CPSOptimizer.once();
```

当前版本默认会自动启动。要改成手动启动，把脚本里的：

```js
enabledAtStartup: true
```

改成：

```js
enabledAtStartup: false
```

## 停止

页面右下角点 `Stop`，或在控制台运行：

```js
window.CPSOptimizer.stop();
```

`Stop` 会同时停止购买优化器、连点器和黄金 cookie 自动点击器。当前版本默认自动启动，所以刷新页面会重新启动脚本；如果想刷新后不自动启动，把 `enabledAtStartup`、`autoClicker.enabledAtStartup` 和 `goldenCookieClicker.enabledAtStartup` 改成 `false`。

只停止连点器：

```js
window.CPSOptimizer.stopClicker();
```

只启动连点器：

```js
window.CPSOptimizer.startClicker();
```

## 页面内连点器

脚本内置一个只在当前 Cookie Clicker 页面运行的连点器。它不会移动系统鼠标，也不会抢占你的鼠标位置；它是在网页里对 `#bigCookie` 派发普通点击事件。

右下角面板会显示：

- `Clicker: On/Off`：连点器是否运行。
- `100/s`：当前目标点击频率。
- `clicks`：本次页面加载后的累计自动点击次数。

面板按钮：

- `Clicker On/Off`：开关连点器。
- `Faster`：提高点击频率，最高 100 次/秒。
- `Slower`：降低点击频率，最低 1 次/秒。

控制台配置：

```js
window.CPSOptimizer.configure({
  autoClicker: {
    enabledAtStartup: true,
    clicksPerSecond: 100,
    burstSize: 1,
    targetSelector: "#bigCookie",
    jitterPixels: 10
  }
});
```

查看连点器状态：

```js
window.CPSOptimizer.getClickerStatus();
```

## 黄金 cookie 自动点击器

脚本默认会每 250ms 检查一次 Cookie Clicker 的 `Game.shimmers`，自动点击普通 golden cookie。默认不会点 wrath cookie。

面板会显示：

- `Golden: On/Off`：黄金 cookie 自动点击器是否运行。
- `clicked`：本次页面加载后自动点掉的 golden cookie 数量。

控制台开关：

```js
window.CPSOptimizer.startGoldenCookieClicker();
window.CPSOptimizer.stopGoldenCookieClicker();
window.CPSOptimizer.getGoldenCookieClickerStatus();
```

如果你想连 wrath cookie 也一起点：

```js
window.CPSOptimizer.configure({
  goldenCookieClicker: {
    includeWrathCookies: true
  }
});
```

## 决策逻辑

脚本每隔 `intervalMs` 重新观察一次：

- 当前资源数量。
- 稳定基准 CPS、当前 live CPS、分段 ETA 收入估算。
- 当前玩法模式、规划期、reserve 状态和特殊机制窗口。
- 所有可识别的购买项目、建筑语义 bundle，以及接近 reserve 目标时的虚拟 bank 行动。
- 每个项目的成本、收益向量、等待时间、回本时间、预期收益、罚分和长期收益分数。

每个购买候选会计算：

```text
hard reserve = Lucky / custom / auto reserve 规则产生的硬保留底线
可花 cookies = max(0, 当前 cookies - hard reserve)
等待时间 = estimateTimeToEarn(max(0, 成本 - 可花 cookies), 分段收入投影, 候选新增 CpS)
收益向量 = passive + click + gcEV + combo + wrinkler + season + ascension + minigame + offline
预期收益 = horizon 内稳定收益 + combo/season/ascension/minigame 战略价值
总罚分 = riskPenalty + reservePenalty + ascensionPenalty + comboOpportunityCost
价值分数 = timeDiscount * (预期收益 - 总罚分) / cost^costExponent
```

虚拟 bank 行动不会执行点击；它只在 `auto` reserve 目标尚未达到、距离目标足够近，并且继续存钱的 Golden Cookie / combo 期望价值高于当前购买项时，作为 `reserve` 决策出现。

默认规划期是 8 小时。它现在主要用于长期价值排序和战略升级评估，不再是普通生产购买的唯一入口。一个项目在这些条件下会被认为是严格长期候选：

- 收益向量能被安全估算，且风险调整后的预期收益大于 0。
- 等待时间不超过 `maxReasonableWaitSeconds`。
- 稳定收益类项目的回本时间不超过 `maxPaybackSeconds`；Golden Cookie、season、minigame、Grandmapocalypse 等战略类项目可用 horizon EV 评分。
- 在规划期内的净收益不是负的。

默认 `playStyle` 是 `hybrid`，`reserveCookiesMode` 是 `auto`。`auto` 模式会把 Lucky bank 目标作为 soft reserve；达到目标后只保留一小段硬安全底线，避免刚攒到目标就把所有购买都挡住。没达到目标时会用 soft reserve 和虚拟 bank 候选避免过早清空银行。如果你想完全不保留 bank，可以配置：

```js
window.CPSOptimizer.configure({
  reserveCookiesMode: "none",
  playStyle: "idle"
});
```

默认 `optimizationGoal` 是 `growth`，脚本会同时考虑 passive CpS、Golden Cookie EV、combo、wrinkler 和 reserve。若只想更激进地拉高页面显示 CpS，可切到 `cps-rush`；该模式会降低 GC/combo/wrinkler 权重、把 auto reserve 的硬底线降到 8%，并要求 virtual bank 至少 90% 接近目标且分数约 2.5 倍于生产购买，才允许它压过普通生产购买：

```js
window.CPSOptimizer.configure({
  optimizationGoal: "cps-rush"
});
```

如果当前存在 Click Frenzy、Dragonflight、Elder Frenzy、Cursed Finger 等高杠杆点击窗口，或 Frenzy / Dragon Harvest / Building Special 等多个高价值 buff 叠加，脚本会先过滤出 combo-safe 候选：点击/手指升级、直接增强 combo 输出的升级，以及能在当前 combo 剩余窗口内回本的高置信生产升级。没有这类候选时才返回 `pause-for-combo`，避免破坏 bank 和操作窗口。单独普通 Frenzy 不会触发暂停，只会进入分段 ETA 收入估算。

普通生产购买现在优先走基础效率层：从所有当前可买、正 CPS、不会跌破 hard reserve 的建筑、建筑 bundle、阈值 bundle 和生产升级里，按 `ΔCpS / cost` 排序。选出最高效率候选后，脚本会再检查下一个更强目标的 ETA：如果该目标在 `efficiencyWaitTargetMaxSeconds` 内可达、单位效率高出 `efficiencyWaitTargetMinAdvantageRatio`，并且当前购买会造成明显延迟，才会等待。ETA 会按当前 buff 剩余时间分段估算，而不是用一个固定 CpS 除到底。否则直接购买最高效率候选，让 bank 持续转化成 CpS。

建筑候选不只包含 `buy 1`，还会按配置加入 `buy 10` 和“买到下一个重要阈值”的小型 bundle。长期 value score、planning horizon、战略 EV、soft reserve 和虚拟 bank 行动仍然参与排序、等待和保留 bank 的判断，但普通生产项不会因为没在 8 小时或 24 小时内回本就直接让脚本 `observe`。

这个算法是有限规划期内的单步启发式优化器：它只决定“下一次动作是什么”，不会完整搜索后续 A/B/C/D 的购买序列，所以不保证全局最优。

## 什么时候购买

脚本会比较所有项目，而不是只看当前买得起的项目。

会购买的情况：

- 当前最有长期价值的项目已经买得起。
- 当前最有价值的语义建筑 bundle 已经买得起，且不会跌破 hard reserve。
- 或者某个买得起的生产项有当前最高 `ΔCpS / cost`，且不会明显拖慢近距离的更高效率目标。
- 或者严格长期窗口没有候选，但基础效率层仍然找到安全的正 CPS 生产项。
- 或者某个项目在 `forceBuyIds` 里，并且当前买得起。

会等待的情况：

- 最有长期价值的项目暂时买不起，并且当前没有可买的正收益项目。
- 更高效率目标在 `efficiencyWaitTargetMaxSeconds` 内就能买到。
- 买当前项目会明显推迟该目标；默认是至少 2 分钟，或达到目标等待时间的 75%。
- 更高效率目标的 `ΔCpS / cost` 至少比当前可买项目高出 30%。

会保留 bank 的情况：

- 游戏实际 cookies 足够购买，但购买后会跌破 hard reserve。
- 目标不是 Kitten、全局乘算、关键 Golden Cookie、minigame 解锁等允许突破 reserve 的高置信候选。
- `auto` reserve 尚未达标、当前 bank 已接近目标，并且虚拟 bank 行动分数高于当前可买候选。

会暂停 combo 的情况：

- 当前 live buff 显示高杠杆点击窗口或多个高价值 buff 叠加，且 `pauseForComboWindows` 开启。

会继续观察的情况：

- 当前没有能可靠估算收益向量的项目。
- 候选项在黑名单里。
- 未知收益升级没有被 `allowUnknownUpgradePurchase`、`whitelistIds` 或 `forceBuyIds` 放行。
- 候选项刚刚购买失败，仍处于短期失败冷却。
- 没有任何安全、正 CPS、可购买的生产项。
- 没有明确、近距离、效率更高的等待目标。
- 全部购买都会破坏 hard reserve 或特殊保护状态。

## 日志

脚本每次判断都会输出到浏览器控制台：

- 当前资源和 CPS。
- baseline CPS、live CPS、分段 ETA 收入估算、reserve 来源和当前玩法模式。
- 候选项目列表。
- 成本、收益向量、风险调整后收益率、置信度、等待时间、回本时间、预期收益、规划期净收益、价值分数、risk flags。
- 最终决策和原因。
- 被跳过项目的原因。

查看最近一次完整决策：

```js
window.CPSOptimizer.getLastDecision();
```

查看历史日志：

```js
window.CPSOptimizer.getLogs();
```

查看最近一段时间的决策分布：

```js
window.CPSOptimizer.getDecisionStats(30);
```

清空日志：

```js
window.CPSOptimizer.clearLogs();
```

如果想看到更多候选项，把配置改成：

```js
window.CPSOptimizer.configure({
  logLevel: "verbose"
});
```

## 需要根据具体游戏修改的地方

### Cookie Clicker

默认会自动使用 Cookie Clicker 适配器：

- 建筑项目：读取游戏状态估算购买后 CPS 增量。
- 右上角商店里的方形升级图标：读取 `Game.UpgradesInStore`，优先对安全 passive CpS 升级做可回滚 dry-run；无法安全模拟时，再解析升级说明里的百分比、翻倍、所有建筑、单类建筑增强等收益。
- 中文页面里的“效率翻倍”“所有建筑”“饼干产量”等说明会被识别。
- 找不到精确 CPS 估算的普通升级会标记为 `unknown`。默认不会自动购买，除非开启 `allowUnknownUpgradePurchase`，或把该升级 ID 加入 `whitelistIds` / `forceBuyIds`。

重要配置：

```js
window.CPSOptimizer.configure({
  intervalMs: 5000,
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
  optimizationGoal: "growth",
  deployableSortMode: "value-first",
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
  cookieClicker: {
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
    includeWrathCookies: false
  }
});
```

### 银行 cookies 保留

默认 `reserveCookiesMode: "auto"`，脚本会按 Lucky bank、阶段、玩法模式和特殊机制窗口动态保护一部分银行 cookies。早期和 idle 模式下 reserve 强度会降低；达到目标后，完整目标会作为 soft reserve 参与评分，真正硬阻断只保留 `autoReserveHardFloorRatio` 对应的目标比例。想关闭保留逻辑，可以配置：

```js
window.CPSOptimizer.configure({
  reserveCookiesMode: "none"
});
```

想固定按当前 CPS 保留一部分银行 cookies，可以配置：

```js
window.CPSOptimizer.configure({
  reserveCookiesMode: "lucky",
  reserveCookiesMultiplier: 6000
});
```

此时：

```text
目标保留 cookies = 当前 CPS * reserveCookiesMultiplier
实际保留 cookies = min(当前 cookies, 目标保留 cookies)
可花 cookies = max(0, 当前 cookies - 实际保留 cookies)
```

`auto` reserve 还会在进度达到 `bankActionMinProgress` 后生成一个虚拟 bank 候选。默认只有预计 10 分钟内能补齐 reserve、且分数至少比当前购买候选高 5% 时，才会主动返回 `reserve` 等待。早期/idle 的 reserve 强度较低时，虚拟 bank 候选也会被同步降权，并要求更接近目标才触发。`optimizationGoal: "cps-rush"` 下会更激进：auto hard reserve 只保留目标的 `cpsRushHardReserveFloorRatio`，但 virtual bank 需要达到 `cpsRushBankActionMinProgress` 且分数达到 `cpsRushBankActionScoreRatio` 才能压过安全生产购买。

### 购买失败冷却

如果某个候选购买失败，脚本会记录失败次数和原因，并让该候选短时间退出候选排序。默认第一次失败冷却 30 秒，连续失败会指数增长，最多 5 分钟。购买成功后，该候选的失败记录会被清除。

### 建筑 bundle 和目标防抖

Cookie Clicker 建筑候选默认包含：

- `buy 1`：每个已解锁建筑的原子候选。
- `buy 10`：默认开启，受 `semanticBuildingBundles.maxBulkBundleSize` 限制。
- `to threshold`：当距离下一个重要阈值不超过 `maxThresholdBundleSize` 时，生成买到该阈值的候选。

bundle 的价格会按当前建筑价格逐步估算，CPS 增量会优先用可回滚的 `Game.CalculateGains()` 差分模拟。执行 bundle 时脚本会逐个购买，并在每一步检查不会跌破本轮 hard reserve。`includeBuy100` 默认关闭，想在飞升后更激进比较大包购买，可以手动开启并提高 `maxBulkBundleSize`。

`targetSwitchHysteresisRatio` 和 `targetIntentTtlMs` 用来减少目标在相近分数之间来回切换。默认 2 分钟内旧目标仍有效时，新目标需要高出 10% 才会替换旧目标。

也可以使用固定保留值：

```js
window.CPSOptimizer.configure({
  reserveCookiesMode: "custom",
  customReserveCookies: 1_000_000
});
```

### 升级置信度和手动控制

候选项会带 `confidence`：

- `exact`：来自游戏对象或明确数值。
- `parsed`：从升级说明里解析出百分比、翻倍、建筑增强等收益。
- `heuristic`：粗略估算。
- `unknown`：无法可靠判断收益。

评估时会使用 `confidenceMultipliers` 折扣 CPS 增量。默认未知升级不自动购买：

```js
window.CPSOptimizer.configure({
  allowUnknownUpgradePurchase: false,
  whitelistIds: ["upgrade:123"],
  blacklistIds: ["building:0"],
  blacklistNames: ["One mind"],
  forceBuyIds: ["upgrade:456"]
});
```

`blacklistIds` / `blacklistNames` 永远跳过；`whitelistIds` 可以放行未知收益升级；`forceBuyIds` 会放行并在目标买得起时优先购买。Golden Switch、Shimmering Veil、Season Switcher、Elder Pledge / Covenant 等手动控制类升级默认跳过，只有显式加入 `forceBuyIds` 才会自动执行。

### Ascension 感知规划期

如果你准备很快 ascension，可以手动缩短规划期：

```js
window.CPSOptimizer.configure({
  ascensionMode: "manual",
  plannedAscensionSeconds: 30 * 60
});
```

脚本会使用：

```text
有效规划期 = min(planningHorizonSeconds, plannedAscensionSeconds)
```

这样临近 ascension 时，长回本项目会更难通过评估。

### 闲置资金部署排序

`deployableSortMode` 只影响旧的部署候选排序。普通生产购买的主路径现在优先按 `ΔCpS / cost` 排序，再用近目标 ETA 判断是否等待：

- `value-first`：优先规划期价值分数更高的项目，减少过度碎买。默认值。
- `payback-first`：优先回本最快的项目，适合早期滚雪球。

如果没有任何项目满足 `maxPaybackSeconds` / `maxAffordablePaybackSeconds`，但当前存在买得起、正 CPS、不会跌破 hard reserve 的生产建筑或生产升级，基础效率层仍然可以购买最高 `ΔCpS / cost` 候选。`idleCapitalMaxSpendRatio` 保留为兼容配置，但不再是防止长期 `OBSERVE` 的主机制。

Cookie Clicker 适配器默认 `allowDirectGameBuyFallback: true`，会优先调用游戏对象的 `buy()` 并在购买后验证建筑数量、升级状态或 cookie bank 是否变化；找不到或调用失败时才回退到 DOM 点击。Generic DOM 适配器仍然只点击页面元素。

## 已知局限

| 场景 | 可能问题 | 当前处理 / 改进方向 |
| --- | --- | --- |
| 完整购买序列 | 单步最优不保证全局最优 | 未来可加 rollout simulation |
| Golden Cookie 需要 bank | 花光 cookies 会降低 Lucky 类收益 | 已加入 `reserveCookiesMode`、虚拟 bank 候选和黄金 cookie 链评分 |
| 建筑阈值 | 只看单个建筑会低估接近 10/25/50/100 等阈值的购买 | 已加入 `buy 10` 和小型 threshold bundle；完整升级链仍是未来方向 |
| 普通 Frenzy | 误当成 combo 会频繁暂停购买 | 普通 Frenzy 只参与分段 ETA；高杠杆 combo 会先允许 combo-safe 购买，没有安全候选才 `pause-for-combo` |
| 购买失败 | 坏候选可能反复尝试 | 已加入失败冷却和日志 skip reason |
| 未知升级 | 5% 估算可能误判 | 已加入 `confidence` 和默认禁买未知升级；安全 passive CpS 升级会先尝试 dry-run |
| Kitten / Milk / synergy | 文本解析可能低估或高估 | 已加入 passive dry-run；Golden Cookie、season、点击等非 passive 项仍走 EV/启发式 |
| 短回本小项目很多 | 可能过度碎买 | 已加入 `deployableSortMode` |
| 中期建筑都超过 24h 回本 | 长时间 `OBSERVE` 不滚雪球 | 基础效率层按 `ΔCpS / cost` 购买，并用近目标 ETA 防止乱花 |
| 即将 ascension | 长回本项目实际意义下降 | 已加入手动 `ascensionMode` |
| active play | 点击和 Golden Cookie 升级价值仍是启发式 | 连点器运行时会自动提升有效玩法模式，Lucky day / Serendipity / Get lucky 会作为黄金 cookie 链评分 |

### 其他网页挂机游戏

需要配置 DOM 选择器，让脚本知道哪里读取资源、CPS 和商品：

```js
window.CPSOptimizer.configure({
  genericDom: {
    resourceSelector: "#cookies",
    cpsSelector: "#cps",
    itemSelector: ".store-item",
    itemNameSelector: ".name",
    itemCostSelector: ".cost",
    itemCpsGainSelector: ".cps-gain",
    disabledSelector: ".disabled,.locked,[disabled]",
    typeAttribute: "data-type"
  }
});
```

要求每个商品能从页面文本里读出：

- 名称。
- 成本。
- 购买后增加的 CPS。

如果某个游戏不直接显示 CPS 增量，你需要在页面上补充对应文本，或改 `GenericDomAdapter` 里的候选项构造逻辑，为每个商品提供 `cpsGain`。

## 安全边界

这个脚本主要做这些事：

- 读取页面/游戏已经展示或暴露的当前状态。
- 对值得购买的 Cookie Clicker 对象调用游戏自身购买接口并验证状态，必要时回退到页面点击。
- 对大饼干派发普通点击事件，用作页面内连点器。
- 对普通 golden cookie 调用正常点击/`pop()` 行为。

它不会：

- 修改 cookies / CPS 数值。
- 调用后端漏洞。
- 伪造异常请求。
- 绕过反作弊。
- 用异常方式刷资源。连点器只模拟网页里的正常点击。

如果目标网站的规则不允许自动化，请不要在那里使用。

## License

MIT
