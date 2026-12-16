# 40: 处理旧目标、版本冲突和并发相反决定

**What to build:** 人类审阅者可以在多人审阅时得到唯一有效的结论，从而保留每份决定的可信历史。

**Blocked by:** 39 提交固定差异并区分新建和更新

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** decision

**Integrated commit:** f2d05efc39a41811261cfa6d4d5283a271f677f2

**阶段** M3 · REVIEW-01 · US-40  
**验收依据** 计划 v0.5 §5.4、§9.4、§13.2，Spec D08 · T1、T3  
**负责范围** 人工裁决

## 入口与交付边界

用两个有权审阅的身份，对同一候选并发采纳和拒绝。再测针对第 3 版的新建提议、第 3 版上追加评论和真正的版本变更。

本票主责的公开操作为 `candidate.accept`、`candidate.reject`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 首个成功事务独占终态。
- [x] 重试原请求返回原回执，后到独立请求返回 CANDIDATE_ALREADY_DECIDED。
- [x] 旧目标新建仅产生新标注，更新目标内容变更时返回 REVISION_CONFLICT。
- [x] 首事务回滚仍可由另一人决定。
- [x] 拒绝保留原因，追加讨论不使基线过期，Agent 无裁决权。
- [x] 恢复不重写历史决定。
- [x] 候选提交者和审阅者分开执行，用回执及历史核对正式内容变化。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

两种提交顺序、原回执与版本计数矩阵。展示拒绝、采纳和过期更新三条路径。

主责边界为人工裁决。使用独立审阅身份及可恢复工作区，公共历史接口变化与修订主责协调。

直接下游为 41 按原始版本回看一次已审阅交接。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 12f7d4b22f83692ead703007dfd413bea3eb9b74 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 0e99f0f39c3577269f0fda9120edee96d2ded8be Decision races, stale baselines, rollback and grant checks.

2026-12-15 PM integrated 0e99f0f39c3577269f0fda9120edee96d2ded8be Reviewer bootstrap verified concurrent choices, rollback, digest, human authorization. CI 49640465757. Combined suite passed 40 tests at f2d05ef. Historical structure v3/v4 seeded in tests.
