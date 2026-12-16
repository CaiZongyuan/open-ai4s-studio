# 42: 在 A 版检查器内完成提问和原位审阅

**What to build:** 研究人员可以从当前视图直接核对候选差异，从而减少切换工具或丢失当前选区。

**Blocked by:** 41 按原始版本回看一次已审阅交接、36 在独立视角和显式跟随之间切换、33 改选并关闭浏览器后仍能通过 CLI 读回选区 A

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** review-ui

**Integrated commit:** 492b5256c211bfe7b995cddc52b06af9f2c9f489

**阶段** M3 · AGENT-01 · US-42  
**验收依据** 计划 v0.5 §9、§11.3、§15 M3，Spec D06–D08 · T2、T3  
**负责范围** A 版审阅

## 入口与交付边界

在 A 版对未保存选区使用询问入口。显示目标、来源版本和投递状态。评论、审阅标签与未决数联动，回点原锚点，分别显示提议与当前版本。

相应的计划完成条件为“至少 1 个真实 Harness 通过 Alpha 2，分开记录接收确认和审阅结果”。

## Acceptance criteria

- [x] 差异区显示前后内容、来源和候选摘要。
- [x] 人工采纳或有理由拒绝后按回执更新历史与待审数。
- [x] 当前第 4 版仍能回看第 3 版上的新提议。
- [x] 取消、断线、过期冲突及他人先裁决时保留原提议，显示明确结果和可行下一步。
- [x] 只读用户和 Agent 无采纳入口。
- [x] 在 A 版原位展示锚点、差异与状态。核对宿主收到内容和实际回执。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

A 版评论、待审、冲突与完成态截图，附键盘路径及回执。证明视图变化未改变原快照。

主责边界为A 版审阅。按票隔离宿主会话。真实账号与外部预算由 PM 调度，模拟材料单独标记。

直接下游为 43 用第一个真实 Harness 跑通 Alpha 2。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 66c2b26ffa2ffdb8bc1521b03cef60aed671f375 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 39bd63a7b12b14c1accbf9bb6be62857933021f5 Human role review controls, stale state and receipt replay.

2026-12-15 PM integrated 39bd63a7b12b14c1accbf9bb6be62857933021f5 Reviewer fixtures, CI 49649276380. PM ran Studio review, sequence, comparison, chemistry, and final role replay on 492b525. Real external session #43.
