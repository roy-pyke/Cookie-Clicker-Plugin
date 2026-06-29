# 2.0 Version

这个目录用于收纳 Cookie Clicker 自动化脚本 2.0 的状态 schema 和实现记录。

当前文件：

- `state-schema.v2.json`：已经写入完整 2.0 顶层状态、字段模板、数组 item shape、枚举和完整字段集合。
- `STATE_SCHEMA.md`：记录每个状态模块的职责、完整字段清单和接入约束。
- `math-modeling-layer.js`：2.0 数学建模层，从 `gameState` 生成各模型、候选池、短视野搜索结果和 diagnostics。
- `math-modeling-layer.test.js`：数学建模层的 Node 测试入口。
- `MATH_MODELING_LAYER.md`：记录数学建模层的模块职责、输入输出、评分、置信度和风险规则。

2.0 的核心方向是让购买逻辑不只看“现在买得起什么”，还要理解 bank reserve、隐藏升级链、combo timing、minigame 状态和长期路线。
