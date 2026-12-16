# 37: 对未保存选区发问并在重启后重放

**What to build:** 研究人员可以先发送当前选区再继续浏览，从而让稍后读取的 Agent 仍能定位发送时对象。

**Blocked by:** 35 无浏览器时返回可核对的复合观察

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** snapshot

**Integrated commit:** ee0c9866ba066adf2a0f0074bcacfeb2b57ab756

**阶段** M3 · CMT-01 · US-37  
**验收依据** 计划 v0.5 §9.3、§13.2，Spec D07 · T1、T3  
**负责范围** 评论与锚点

## 入口与交付边界

用公开评论调用在 A 上留言和显式询问，分别检查投递记录。在请求等待期间改选 B 并关页重启。另从已保存评论再次发送。

本票主责的公开操作为 `comment.create`、`comment.send`、`comment.list`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 留言仅创建讨论。
- [x] 询问在点击时固定锚点，评论、快照、待投递和回执一次提交。
- [x] 按评论与投递 ID 重复读取仍为 A，已保存选区数量不变。
- [x] 发送旧评论沿用原锚点。
- [x] 请求失败无半条记录，重试沿用同一快照。
- [x] 越权引用和正文扩大授权均拒绝。
- [x] 用离线适配器验证进度与回读，重启和重复通知后核对最终事件数。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

对照 A/B 身份、提交前后版本、资源数和回执。录下改选时点、重启及快照解析。

主责边界为评论与锚点。独占会话目标和投递收件环境，使用隔离的模拟端并标明能力边界。

直接下游为 38 离线请求恢复后只交给原目标一次。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed cffdc5051392ad69550fb1129eb4b8d4568df13c Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 00d92941c95312f2e1cd35a5ebc04f40464b040a Snapshot and replay checks.

2026-12-15 PM integrated 00d92941c95312f2e1cd35a5ebc04f40464b040a PM replayed immutable A after selecting B, refused invalid targets, idempotent delivery and recovery. 29 tests on ee0c986, CI 49628044001.
