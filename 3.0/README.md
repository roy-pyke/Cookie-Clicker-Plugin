# Cookie Clicker CPS Optimizer 3.0

3.0 是从根目录的 1.6.1 原样构建出来的独立 userscript，再叠加新的预测、连招和高吞吐运行层。根目录 1.6.1 与现有 `2.0 version` 都不会被修改；3.0 使用单独的 userscript 名称、namespace、全局变量和面板 ID。

安装文件：

- `cookie-clicker-optimizer-3.0.user.js`

源码：

- `core.js`：无副作用的 FtHoF 预测、购买和 Godzamok 规划。
- `runtime.js`：Cookie Clicker 实时状态、施法事务、点击、购买、售楼和恢复。
- `build-userscript.js`：读取根目录 1.6.1，生成独立的 3.0 userscript。
- `core.test.js` / `runtime.test.js`：预测和运行层回归测试。

## 主要变化

### 1. 不再因长期回本门槛停止买楼

1.6.1 源码默认把 `buyAffordablePositiveCps` 设成了 `false`，所以 README 中描述的 `ΔCpS / cost` 效率购买层实际上没有开启。3.0 会在启动前把它打开，并新增独立的无进展看门狗：

- 普通生产建筑不再因为回本超过 8 小时被硬过滤。
- 买得起时按边际 CpS/价格选择建筑或 bundle。
- 只有短时间内能到达明显更高效率的目标时才等待。
- 连续没有购买但 bank 足够时，强制部署最高效率的正收益候选。
- 飞升重开且建筑总数较低时进入 bootstrap，使用 `buy 100 / 10 / 1` 的单次批量 API。
- 普通升级只调用 `upgrade.buy()`，排除 toggle、choice、糖块价格、vault、Chocolate egg、Elder Pledge/Covenant 等危险项目。

原 1.6.1 的完整长期模型、自动购买、自动点金饼、连点器接口、日志和面板都仍包含在最终文件中。3.0 的快速层只在 bootstrap 或检测到购买停滞时接管。

### 2. 精确预测“逼迫命运之手”

预测器复刻 Cookie Clicker v2.058 的私有 ARC4 `seedrandom` 和完整随机调用顺序，不会替换或扰动游戏的 `Math.random`。

预测缓存包含：

- `Game.version`
- `Game.seed`
- `spellsCastTotal`
- season
- `BuildingsOwned >= 10`
- Dragonflight 是否活跃
- Magic adept / Magic inept
- Supreme Intellect 的 `auraMult`
- 当前屏幕 golden/wrath shimmer 数量

每次自动施法前都会重新捕获这些参数，并检查线上 Grimoire 函数的源码指纹。版本或算法不匹配时，面板仍可显示条件预测，但自动施法会被禁止。

控制台：

```js
CPSOptimizer3.predictFtHoF();   // 下一发
CPSOptimizer3.predictFtHoF(8);  // 后 8 发队列
```

用户提供的存档已作为回归向量：

```text
seed=nmoqq
spellsCastTotal=25
season=none
BuildingsOwned=11840
Supreme Intellect auraMult=0.1 (Reality Bending)
failChance=0.1515

25 -> Ruin（逆火）
26 -> Frenzy
27 -> Click Frenzy
```

### 3. 自动形成互补 Buff combo

运行层不会按本地化文字猜 Building Special，而是读取 `buff.type.name`、`multCpS` 和 `multClick`。

自动流程：

1. 点自然金饼后捕获新 Buff。
2. 重新计算下一发 FtHoF。
3. 只有当前 Buff 与预测 Buff 是不同且能实际相乘的正向 Buff，才进入施法事务。
4. 暂停普通购买和金饼扫描。
5. 再次核对 seed、施法总数、魔力、屏幕 shimmer、Dragonflight、季节和源码指纹。
6. 用游戏的 `M.castSpell()` 施法。
7. 只寻找本次新增的 shimmer，并在点击前核对它的 `force`。
8. 点击后验证预期 Buff 确实出现，再解除事务锁。

同一种 Frenzy/Click Frenzy 只会增加时长，不算新乘法，因此不会浪费魔力。Building Special 的具体建筑是在点开 shimmer 后由普通随机流选择，无法用施法 seed 提前精确预测；若随机到已存在的同一建筑 Buff，验证会拒绝进入 Godzamok 阶段。

默认可自动施放的预测结果：

- Click Frenzy
- Building Special
- Elder Frenzy（FtHoF 逆火池中的 `blood frenzy`）

普通 Frenzy 默认也会跳过，因为它单独作为下一发 FtHoF 的价值通常不足以占用整管魔力。需要保留 Frenzy 时可以重新加入目标列表：

```js
CPSOptimizer3.configure({
  v3: {
    fthof: {
      positiveEffects: ['frenzy', 'click frenzy', 'building special', 'blood frenzy']
    }
  }
});
```

#### 不再被坏的下一发永久卡住

当下一发是 Ruin、Clot、Lucky、Cookie Storm、普通 Frenzy 等非目标结果时，3.0 会在魔力足够且屏幕上没有金饼时自动施放 `Haggler's Charm`，确认 `spellsCastTotal` 恰好增加 1，再重新预测下一发。这样会逐步推进到 Click Frenzy、Building Special 或 Elder Frenzy，然后停下来等待互补 Buff。

没有选择表面上更便宜的 `Gambler's Fever Dream`：它会异步随机再施放另一种法术，可能触发毁楼或其他不适合无人值守的副作用。`Haggler's Charm` 的影响限制为升级价格 ±2%，而且成本公式 `10 + 10% max magic` 明显低于 FtHoF 的 `10 + 60% max magic`。如需关闭队列推进：

```js
CPSOptimizer3.configure({ v3: { fthof: { autoAdvance: false } } });
```

### 4. Godzamok 售楼、点击和恢复

只有验证过 Click Frenzy 或 Dragonflight 后才允许 Godzamok 售楼。

默认保护：

- Cursor
- Grandma
- Temple
- Wizard tower
- You
- 当前 CpS 贡献最高的 3 类建筑

其他约束：

- 预估点击倍率不足 1.25 时不会换槽，也不会售楼。
- 最多售出 600 栋。
- 最多牺牲估算总 CpS 的 5%。
- 售前必须预留约 105% 的完整回购预算。
- 在任何换槽或售楼之前，先把目标数量和原 Pantheon 槽位写入按页面与存档 seed 隔离的恢复 journal，并立即读回验证；`localStorage` 不可用时不做任何破坏性操作。
- 每次售楼后都再次更新 journal；售楼、收益重算或 journal 更新任一步骤失败时立即尝试回购并复槽。若恢复意图本身无法可靠写入，则保留债务等待安全重试，不冒险重复消耗 swap。
- 售后立即 `CalculateGains()`，实测每点击收益至少提高 25% 才继续。
- Devastation 的 10 秒窗口与 Click Frenzy/Dragonflight 取最短剩余时间，不取最长时间。
- 到达安全尾部后先恢复原 Pantheon 槽位，再用单次 `building.buy(amount)` 批量回购；重复恢复不会再次消耗 swap。
- 刷新页面后仍会优先恢复，普通购买保持暂停；手动 Stop 或脚本热加载也会先尝试同步恢复。飞升或导入不同 seed 时绝不会把旧 journal 用在新轮回。

Godzamok 已在任一槽位时可以直接运行。自动临时换入默认关闭，因为它会消耗 worship swaps。启用后只在至少有 2 次 swap 时把 Godzamok 临时放入配置槽位，combo 后恢复原神灵：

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

紧急回购：

```js
CPSOptimizer3.recoverComboBuildings();
```

## 连点器为何不再显示虚假的 100/s

官方 `Game.ClickCookie` 有两层限速：

- `MouseEvent.detail === 0`：约 3 次/秒。
- 正常点击或直接调用：最多约 50 次/秒。

1.6.1 派发的事件没有设置 `detail`，因此即使定时器面板写着 100/s，大部分点击也会被游戏拒绝。3.0 直接调用 `Game.ClickCookie()`，按 `Game.lastClick + 21ms` 漂移校正，并以 `Game.cookieClicks` / `handmadeCookies` 的真实增量统计成功；面板显示 attempted、accepted 和最近 5 秒真实 Hz。

默认 `official` 模式遵守游戏约 50/s 的硬上限。可选的 `weighted-equivalent` 会在不修改 `Game.lastClick` 的情况下，把 100 个逻辑点击的产量合并到约 50 个官方调用中；它不等价于 100 次 click hook，因此默认关闭：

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

## 常用控制台命令

```js
CPSOptimizer3.start();
CPSOptimizer3.stop();

CPSOptimizer3.startClicker();
CPSOptimizer3.stopClicker();
CPSOptimizer3.getClickerStatus();

CPSOptimizer3.startGoldenCookieClicker();
CPSOptimizer3.stopGoldenCookieClicker();

CPSOptimizer3.predictFtHoF(8);
CPSOptimizer3.castPredictedFtHoF();
CPSOptimizer3.getAdvancedStatus();
CPSOptimizer3.getAdvancedLogs();
CPSOptimizer3.recoverComboBuildings();
CPSOptimizer3.togglePanelMinimized();
```

面板标题栏右侧的 `−` 可以把整个面板收成一行，点 `+` 恢复。

默认不点 wrath cookie。若要启用：

```js
CPSOptimizer3.configure({
  goldenCookieClicker: {
    includeWrathCookies: true
  }
});
```

注意：若 Pantheon 装备了 Skruuia，所有自然金饼都会变为 wrath；保持默认设置时自动点饼器会跳过它们，但手动点出的正向 Buff 仍能触发 combo 检测。

## 构建和测试

```bash
cd "3.0"
npm test
```

`npm test` 会运行纯核心测试、mock 运行层测试、重新生成 userscript，并对最终产物做语法检查。

当前回归套件包含 15 项预测/规划测试与 16 项运行事务测试，覆盖坏结果与普通 Frenzy 队列推进、面板最小化、完整银行停滞购买、源码指纹拒绝、falsy 施法返回的提交核验、手动施法异常复位、存储失败不售楼、售楼异常回滚、Pantheon 复槽幂等、Stop 中恢复、飞升零操作、跨 seed 隔离和热加载卸载。

## Chrome Canary 实测

测试前已把 Canary 中的原存档导出到 `chrome-canary-pre-v3-backup-20260709.txt`。随后只在临时导入的存档副本上分别把 `spellsCastTotal` 设为 25、26、27 并真实施法、点开 shimmer：结果依次为 Ruin、Frenzy、Click Frenzy，与预测完全一致。测试结束后已重新导入原存档，确认总施法数回到 25，并恢复原 1.6.1 的自动购买、连点器和自动点金饼状态。

## 与 1.6.1 / 2.0 共存

- 根目录 1.6.1 不会被复制回写或修改。
- 3.0 namespace 是 `local.cps.optimizer.v3`，不会在 userscript 管理器中覆盖 1.6.1。
- 3.0 全局是 `window.CPSOptimizer3`，面板 ID 是 `cps-optimizer-v3-panel`。
- 不建议在同一 Cookie Clicker 标签页同时启用 1.6.1、2.0 和 3.0，否则多个购买/点击循环会竞争。
- 也不要在多个标签页同时运行同一个存档 seed；Godzamok journal 按页面与 seed 隔离，但两个相同 seed 的标签仍会竞争同一份恢复记录。

## 官方源码依据

- [Cookie Clicker v2.058](https://orteil.dashnet.org/cookieclicker/)
- [官方主游戏源码 main.js](https://orteil.dashnet.org/cookieclicker/main.js)
- [官方 Grimoire 源码](https://orteil.dashnet.org/cookieclicker/minigameGrimoire.js)
- [官方 Pantheon 源码](https://orteil.dashnet.org/cookieclicker/minigamePantheon.js)
