# 16: 两位编辑者并发修改同一条标注

**What to build:** 标注作者可以在目标变化时看到冲突并保留自己的修改意图，从而避免静默覆盖他人的修订。

**Blocked by:** 12 按当前身份发现并调用项目操作、15 保存可独立核对的距离记录

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** revision

**Integrated commit:** fabb46013e81188a551f6c2b3c75b8be58e3527a

**阶段** M1 · REV-01 · US-16  
**验收依据** 计划 v0.5 §5.4、§8.2–8.3、§14.1，Spec D04、D05 · T1、T3  
**负责范围** 修订与回执

## 入口与交付边界

从同一持锁实例用两位有权用户创建并更新标注。以相同目标修订并发提交不同文本，保存首次调用摘要和幂等键。

本票主责的公开操作为 `annotation.create`、`annotation.update`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 仅一个正式修订提交。
- [x] 相同调用者、作用域、操作、键和参数重试返回原回执，包括重启后重试。
- [x] 旧版本仍能回读。
- [x] 另一更新得到 REVISION_CONFLICT，当前目标与输入供重新检查。
- [x] 同键不同参数拒绝，降权后即使有旧键也不能读取越权回执。
- [x] 两名调用者重放成功、冲突与重启后的同一请求，比较外部可见状态。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

双请求时序、两个修订及事件数量。现场对比同一重试与另一编辑者的冲突。

主责边界为修订与回执。协调用到的事务版本和回执约定。共同注册文件交由集成人一次更新。

直接下游为 17 用预制场景比较版本并恢复旧内容。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed d7c02033465289587725227fcaea9424797b64b0 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review af89e2352d3c0baa4f4724ec7253750d9374e99c Concurrent annotation updates and replay.

2026-12-15 PM integrated af89e2352d3c0baa4f4724ec7253750d9374e99c Reviewer fixtures, CI 49589746424. PM verified one update and one conflict, 20 tests, prior receipt readable after later revision.
