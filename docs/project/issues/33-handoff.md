# 33: 改选并关闭浏览器后仍能通过 CLI 读回选区 A

**What to build:** 研究人员可以直接交给接收方一个已保存选区的固定引用，从而消除对对象编号的口头解释。

**Blocked by:** 01 量出现有交接的重复劳动、23 交付无需 Viewer 的 Core Developer Preview、31 用搜索、固定引用和历史找回旧内容、32 复测切换、后台导入和资源回收

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** handoff

**Integrated commit:** f5408428fbfb6e17e47d473be6a5f43209a71f50

**阶段** M2 · HANDOFF-01 · US-33  
**验收依据** 计划 v0.5 §11、§14、§15 M2，Spec D06、D11 · T2、T4  
**负责范围** Alpha 1 联合验收

## 入口与交付边界

在真实 Web 保存选区 A、标注、测量、场景。发出作用域引用后改选 B，关页并重启服务。真实外部 Agent 经 CLI 读取，独立宿主离线定位。

相应的计划完成条件为“§15 Alpha 1 逐项核验，改选后仍读回原对象”。

## Acceptance criteria

- [x] 来源修订、实例、对象集合、摘要、标注目标和单位逐项匹配。
- [x] 固定案例零人工重建，按 01 同口径记录耗时与失败分母。
- [x] 替换错误作用域或缺失引用时拒绝，不得默认读 B。
- [x] 缺真实 Agent 证据时标记未验收，模拟结果单列。
- [x] 按冻结环境复测原案例，保留失败分母、原始时间线及可重复入口。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

签核 §15 Alpha 1 四步，附外部调用、集合对照、工作台截图与使用基线。录下先改选再关页的连续过程。

主责边界为Alpha 1 联合验收。使用固定硬件和独立缓存，复现集成候选后再录制，避免其他压力任务并跑。

直接下游为 34 实录 A 版工作台和跨入口交接、42 在 A 版检查器内完成提问和原位审阅。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed e78777e2a86efeb39845f04336d7236947de78b0 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review b071e0e3da1b1e4064ff78828fc0bb291858bfb2 Authenticated Claude CLI read-only handoff after web close. Retain rejected and failed attempts.

2026-12-15 PM integrated b071e0e3da1b1e4064ff78828fc0bb291858bfb2 Candidate CI 49635397956. PM fresh Claude Code and offline viewer handoff at f540842. Selected at 6863 ms, confirmed 61679 ms, no manual rebuilding. Earlier failed host attempts retained.
