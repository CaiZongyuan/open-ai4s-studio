# 58: 让两个独立真实 Harness 各跑同一任务

**What to build:** Agent 集成者可以用同一份契约核实两个真实宿主，从而识别差异和兼容范围。

**Blocked by:** 43 用第一个真实 Harness 跑通 Alpha 2

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** harness-two

**Integrated commit:** 6b8a4b9d61e1419049d3f0481f92e0bb8275cff3

**阶段** M5 · AGENT-02 · US-58  
**验收依据** 计划 v0.5 §9、§11.2–11.3、§15 M5，Spec D06–D08、D11 · T2  
**负责范围** 多宿主集成

## 入口与交付边界

选择两个独立实现的真实 Harness，分别记录版本、服务能力、同样的任务和信息预算。各自独立启动并完成发现、观察、评论、候选与人工审阅。

相应的计划完成条件为“至少 2 个独立真实 Harness 各自通过 §11.3”。

## Acceptance criteria

- [x] 每个宿主都提供固定引用、回执、重连和授权证据。
- [x] CLI 与外部浏览器保底路径可复现，明确各自可用的嵌入能力。
- [x] 同一宿主两个会话不能计为两个。
- [x] 任一真实宿主不可用时标记该项未验收。
- [x] 模拟仅补充异常覆盖，禁止将其计入通过数。
- [x] 记录授权、实际会话和回执，明确宿主能力、真实通过项和未覆盖项。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

两份独立兼容报告、失败记录和相同目标对照，分别保留完整端到端片段。

主责边界为多宿主集成。分配独立宿主、端口和用户配置，敏感信息不进入录屏。

直接下游为 59 验证完整场景在压力条件下仍可继续检查和保存、60 比较 GUI、普通文件脚本和语义交接、65 交付可重放的 Skill 和真实兼容声明。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed bbe98d0fca264843c485fca6371680d50a3dea8f Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review e0439c7fa062e1c325df5a5bc14c1012b90ff5e7 Independent Codex and Claude host comparison.

2026-12-15 PM integrated e0439c7fa062e1c325df5a5bc14c1012b90ff5e7 Reviewer baseline. CI 49665247973. PM reran compare at 6b8a4b9, two genuine hosts, 43 unique records each. Automated review, zero human participants. Codex runtime via receiver, standalone codex exec unverified.
