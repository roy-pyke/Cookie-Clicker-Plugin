# CPS Long-Term Optimizer

这是一个面向 Cookie Clicker / 网页挂机 / 数值增长类游戏的自动购买决策脚本。它不会修改游戏资源、不会绕过服务器、不会发送异常请求；购买时只模拟页面上的正常点击。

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

`Stop` 会同时停止购买优化器和连点器。当前版本默认自动启动，所以刷新页面会重新启动脚本；如果想刷新后不自动启动，把 `enabledAtStartup` 和 `autoClicker.enabledAtStartup` 改成 `false`。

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

## 决策逻辑

脚本每隔 `intervalMs` 重新观察一次：

- 当前资源数量。
- 稳定基准 CPS、当前 live CPS、短期收入率。
- 当前玩法模式、规划期、reserve 状态和特殊机制窗口。
- 所有可识别的购买项目。
- 每个项目的成本、收益向量、等待时间、回本时间、预期收益、罚分和长期收益分数。

每个项目会计算：

```text
hard reserve = Lucky / custom / auto reserve 规则产生的保留底线
可花 cookies = max(0, 当前 cookies - hard reserve)
等待时间 = max(0, 成本 - 可花 cookies) / 短期收入率
收益向量 = passive + click + gcEV + combo + wrinkler + season + ascension + minigame + offline
预期收益 = horizon 内稳定收益 + combo/season/ascension/minigame 战略价值
总罚分 = riskPenalty + reservePenalty + ascensionPenalty + comboOpportunityCost
价值分数 = timeDiscount * (预期收益 - 总罚分) / cost^costExponent
```

默认规划期是 8 小时。一个项目在这些条件下会被认为是长期候选：

- 收益向量能被安全估算，且风险调整后的预期收益大于 0。
- 等待时间不超过 `maxReasonableWaitSeconds`。
- 稳定收益类项目的回本时间不超过 `maxPaybackSeconds`；Golden Cookie、season、minigame、Grandmapocalypse 等战略类项目可用 horizon EV 评分。
- 在规划期内的净收益不是负的。

默认 `playStyle` 是 `hybrid`，`reserveCookiesMode` 是 `auto`。`auto` 模式会在达到 Lucky bank 目标后保护 reserve；如果你想完全不保留 bank，可以配置：

```js
window.CPSOptimizer.configure({
  reserveCookiesMode: "none",
  playStyle: "idle"
});
```

如果当前存在 Frenzy、Click Frenzy、Dragonflight、Elder Frenzy、Building Special 等明显 combo 窗口，脚本默认返回 `pause-for-combo`，暂停普通购买，避免破坏 bank 和操作窗口。

除此之外，脚本现在还有一层“闲置资金部署”逻辑：如果已经有买得起、能明确提升 CPS、并且在 `maxAffordablePaybackSeconds` 内回本的项目，即使它不能在完整 planning horizon 内净赚回成本，也会更积极地购买。只有更高分目标马上能买到，或当前购买会造成很长的目标延迟时，才会继续攒钱等待。这样可以避免手里长期压着大量饼干，导致当前 CPS 偏低。

这个算法是有限规划期内的单步启发式优化器：它只决定“下一次买什么”，不会完整搜索后续 A/B/C/D 的购买序列，所以不保证全局最优。

## 什么时候购买

脚本会比较所有项目，而不是只看当前买得起的项目。

会购买的情况：

- 当前最有长期价值的项目已经买得起。
- 或者某个买得起的项目已经足够划算，并且等待更高分项目会让太多饼干闲置。
- 或者没有项目能满足严格长期窗口，但某个买得起的项目能提升 CPS 且回本时间合理。
- 或者某个项目在 `forceBuyIds` 里，并且当前买得起。

会等待的情况：

- 最有长期价值的项目暂时买不起，并且当前没有可买的正收益项目。
- 更高价值项目在 `maxBetterCandidateWaitSeconds` 内就能买到。
- 买当前项目会明显推迟更高价值项目；默认要求至少推迟 2 分钟、推迟幅度达到目标等待时间的一半以上，并且超过 `maxPurchaseDelayForBetterCandidateSeconds`。
- 更高价值项目的分数比当前可买项目高出 `waitScoreAdvantageRatio` 以上。

会保留 bank 的情况：

- 游戏实际 cookies 足够购买，但购买后会跌破 hard reserve。
- 目标不是 Kitten、全局乘算、关键 Golden Cookie、minigame 解锁等允许突破 reserve 的高置信候选。

会暂停 combo 的情况：

- 当前 live buff 显示明显 combo 窗口，且 `pauseForComboWindows` 开启。

会继续观察的情况：

- 当前没有能可靠估算收益向量的项目。
- 候选项在黑名单里。
- 未知收益升级没有被 `allowUnknownUpgradePurchase`、`whitelistIds` 或 `forceBuyIds` 放行。
- 所有项目回本太慢。
- 等待时间超过配置上限。
- 规划期内净收益太低。

## 日志

脚本每次判断都会输出到浏览器控制台：

- 当前资源和 CPS。
- baseline CPS、live CPS、短期收入率、reserve 来源和当前玩法模式。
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
- 右上角商店里的方形升级图标：读取 `Game.UpgradesInStore`，优先解析升级说明里的百分比、翻倍、所有建筑、单类建筑增强等收益。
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
  reserveCookiesMode: "none",
  reserveCookiesMultiplier: 6000,
  customReserveCookies: 0,
  deployableSortMode: "value-first",
  confidenceMultipliers: {
    exact: 1,
    parsed: 0.85,
    heuristic: 0.5,
    unknown: 0.5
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
  cookieClicker: {
    includeBuildings: true,
    includeUpgrades: true,
    includeUnknownUpgrades: true,
    unknownUpgradeCpsGainRatio: 0.05
  }
});
```

### 银行 cookies 保留

默认 `reserveCookiesMode: "none"`，所有 cookies 都可用于购买。想保留一部分银行 cookies，可以配置：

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

`blacklistIds` / `blacklistNames` 永远跳过；`whitelistIds` 可以放行未知收益升级；`forceBuyIds` 会放行并在目标买得起时优先购买。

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

`deployableSortMode` 控制“当前买得起、能涨 CPS、回本合理”的项目如何排序：

- `value-first`：优先规划期价值分数更高的项目，减少过度碎买。默认值。
- `payback-first`：优先回本最快的项目，适合早期滚雪球。

不建议把 `allowDirectGameBuyFallback` 改成 `true`。默认购买只走页面点击，更接近正常玩家操作。

## 已知局限

| 场景 | 可能问题 | 当前处理 / 改进方向 |
| --- | --- | --- |
| 完整购买序列 | 单步最优不保证全局最优 | 未来可加 rollout simulation |
| Golden Cookie 需要 bank | 花光 cookies 会降低 Lucky 类收益 | 已加入 `reserveCookiesMode` |
| 未知升级 | 5% 估算可能误判 | 已加入 `confidence` 和默认禁买未知升级 |
| Kitten / Milk / synergy | 文本解析可能低估或高估 | 未来可加专门公式或 dry-run diff |
| 短回本小项目很多 | 可能过度碎买 | 已加入 `deployableSortMode` |
| 即将 ascension | 长回本项目实际意义下降 | 已加入手动 `ascensionMode` |
| active play | 点击和 Golden Cookie 升级价值没完整量化 | `playStyle` 预留，未来可加 expected-value 模型 |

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

这个脚本只做两件事：

- 读取页面/游戏已经展示或暴露的当前状态。
- 对值得购买的页面按钮派发普通点击事件。
- 对大饼干派发普通点击事件，用作页面内连点器。

它不会：

- 修改 cookies / CPS 数值。
- 调用后端漏洞。
- 伪造异常请求。
- 绕过反作弊。
- 用异常方式刷资源。连点器只模拟网页里的正常点击。

如果目标网站的规则不允许自动化，请不要在那里使用。

## License

MIT
