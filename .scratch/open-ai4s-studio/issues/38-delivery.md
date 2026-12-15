# 38: 离线请求恢复后只交给原目标一次

**What to build:** 外部宿主开发者可以在原会话重连时自动补投并确认，从而让用户知晓请求实际走到了哪一步。

**Blocked by:** 37 对未保存选区发问并在重启后重放

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** delivery

**Integrated commit:** 1e31c8ed32ef61d581057c01b9447eed1a7ebd25

**阶段** M3 · CMT-01 · US-38  
**验收依据** 计划 v0.5 §9.3、§13.2，Spec D07 · T1、T3  
**负责范围** 宿主投递

## 入口与交付边界

准备暂时离线的目标、已删除目标与撤权目标。发送后重启并重连，查询、取消和确认都通过公开入口。

本票主责的公开操作为 `delivery.get`、`delivery.acknowledge`、`delivery.cancel`、`comment.reply`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 有效原目标自动收到原投递与快照。
- [x] 宿主接收、会话确认、回复三个事件可区分。
- [x] 确认丢失后按原 ID 对账，重复事件只处理一次。
- [x] 取消与领取竞争只能有一个结果。
- [x] 已取消、过期、原会话消失、授权失效或迁入副本均不得自动发出。
- [x] 迟到通知不回退终态。
- [x] 用离线适配器验证进度与回读，重启和重复通知后核对最终事件数。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

六态转移表、去重收件计数、一次回复和失败恢复记录。演示离线期间取消及重连。

主责边界为宿主投递。独占会话目标和投递收件环境，使用隔离的模拟端并标明能力边界。

直接下游为 39 提交固定差异并区分新建和更新。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 73e4fb91b86c1aaaddac37c12ac324d07f5f22da Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review b4b3c8abb6e2d3a04c62f16f2aac642237a5a747 Delivery lifecycle and lost acknowledgement.

2026-12-15 PM integrated b4b3c8abb6e2d3a04c62f16f2aac642237a5a747 PM independent lost acknowledgement, v4 replay, cancellation and duplicate checks. CI 49632262464; 9 tests on 1e31c8e. Adapter fixture, real host #43.
