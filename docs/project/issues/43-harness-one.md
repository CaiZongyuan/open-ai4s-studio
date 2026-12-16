# 43: 用第一个真实 Harness 跑通 Alpha 2

**What to build:** 宿主集成者可以按统一 Skill 从发现到一次完整审阅，从而验证普通外部会话可以接入 Core。

**Blocked by:** 42 在 A 版检查器内完成提问和原位审阅

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** harness-one

**Integrated commit:** 38ef45986bb0255f3a5f959effba6671e20ea3a0

**阶段** M3 · AGENT-01 · US-43  
**验收依据** 计划 v0.5 §9、§11.3、§15 M3，Spec D06–D08 · T2、T3  
**负责范围** 真实 Agent 接入

## 入口与交付边界

打包轻量 Skill 及宿主说明，固定真实宿主、模型、权限与版本，从 A 版发送评论，原宿主离线后重连并观察。

相应的计划完成条件为“至少 1 个真实 Harness 通过 Alpha 2，分开记录接收确认和审阅结果”。

## Acceptance criteria

- [x] 真实会话读取 A、回复并提交候选。
- [x] 用户在原位采纳及拒绝两次独立请求。
- [x] 能按回执验证接收、确认、回复、决定各自的时间与身份。
- [x] 实测撤权、独立视角和重连等关键路径。
- [x] 模拟客户端补充异常覆盖但不可替代真实成功记录。账号缺失需列未通过。
- [x] 在 A 版原位展示锚点、差异与状态。核对宿主收到内容和实际回执。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

真实宿主版本、授权范围、脱敏工具调用、审阅历史与录像。至少保留一次连续跨窗口交接。

主责边界为真实 Agent 接入。按票隔离宿主会话。真实账号与外部预算由 PM 调度，模拟材料单独标记。

直接下游为 44 实录发送快照、自动补投与人工裁决、58 让两个独立真实 Harness 各跑同一任务。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed f935e0b0ecf3e7930c9283e75e044d284eadecf4 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 29af05843bdd24db5b40f00389ecaf3305f93fa5 Real Claude session and two browser-driven user decisions.

2026-12-15 PM integrated 29af05843bdd24db5b40f00389ecaf3305f93fa5 PM integrated live replay at 38ef459. Claude Code 2.1.346, 2 original-session submissions and separate Studio user-role accept/reject/archives via browser automation; zero human participants. Manual mode available. CI 49657053767.
