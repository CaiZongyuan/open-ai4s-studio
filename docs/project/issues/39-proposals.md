# 39: 提交固定差异并区分新建和更新

**What to build:** 审阅者可以知道候选将创建什么或修改哪个版本，从而在做决定前核对真实目标。

**Blocked by:** 38 离线请求恢复后只交给原目标一次

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** proposals

**Integrated commit:** 78aba70681e5a573e3476ff92e83515db1983567

**阶段** M3 · REVIEW-01 · US-39  
**验收依据** 计划 v0.5 §5.4、§9.4、§13.2，Spec D08 · T1、T3  
**负责范围** 候选提交

## 入口与交付边界

使用受限 Agent 身份创建、调整并提交草稿，分别展示新标注和既有标注或场景修改。保存基线、摘要与验证结果。

本票主责的公开操作为 `draft.create`、`draft.apply`、`draft.submit`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 提交后内容固定，继续编辑产生独立草稿。
- [x] 新建使用原目标引用与锚点，更新使用被改产物自身修订，差异显示来源与作用范围。
- [x] 越界目标、无编辑意图、无权操作和篡改提议均拒绝。
- [x] 提交候选不改变正式内容，重试只产生一份固定提议。
- [x] 候选提交者和审阅者分开执行，用回执及历史核对正式内容变化。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

两种提议的差异、候选摘要、目标历史和权限负例。展示改草稿后原候选仍可复核。

主责边界为候选提交。使用独立审阅身份及可恢复工作区，公共历史接口变化与修订主责协调。

直接下游为 40 处理旧目标、版本冲突和并发相反决定。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed c8001e6103d004c2f6eb3535784fe3f503b95f5a Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review d4ddaeeaac5998bc81c46c6f65d2fc309ffd619d Draft and proposal integrity review.

2026-12-15 PM integrated d4ddaeeaac5998bc81c46c6f65d2fc309ffd619d Reviewer bootstrap checked fixed proposals, stale grants and digest. CI 49636517450. Combined mapping and proposal checks passed on 78aba70.
