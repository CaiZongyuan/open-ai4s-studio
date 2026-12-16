# 60: 比较 GUI、普通文件脚本和语义交接

**What to build:** 评估负责人可以在公平预算下比较三条交互路径，从而判断是否真正节省重复劳动。

**Blocked by:** 32 复测切换、后台导入和资源回收、58 让两个独立真实 Harness 各跑同一任务、53 在 A 版工作台完成三类科研场景

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** benchmark

**Integrated commit:** 4762a2902ae21d4b669725c281c10b7520f3aa4c

**阶段** M5 · BENCH-01 · US-60  
**验收依据** 计划 v0.5 §14.2–14.4、§15 M5，Spec D11 · T4  
**负责范围** Agent 评测

## 入口与交付边界

固定样本、同一外部模型、宿主版本、信息范围、工具预算与隐藏答案。分别执行 GUI、文件脚本及语义入口，记录每轮访问条件。

相应的计划完成条件为“固定任务，公布失败、缺测和局限”。

## Acceptance criteria

- [ ] 核对身份、单位、来源、越权拒绝、任务成功率、恢复、token、费用、时间、审阅耗时与人工重复量。
- [ ] 研究人员复核解释，保留完整分母。
- [x] 权限或可用数据不同的任务单列，失败和退化必须展示。
- [x] 无 GUI 则评估结构化降级。
- [x] 没有真实对照前不声称提效。
- [x] 预注册输入和预算，保留原始分布、失败样本与复算依据。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

可重算原始表、版本与预算、独立核验记录和失败样本。录下同一目标在两条入口的实际步骤差异。

主责边界为Agent 评测。硬件、账号与模型预算串行占用，分析和报告可并行。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 24271117dc7d741efa4161b6e95c2bf3ce09d29f Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 8b90dd5a37adc1aed33a0f38d3d0d98fc4edcce7 Nine preregistered Claude Code sessions. Researcher explanations and timing pending.

2026-12-15 PM integrated 8b90dd5a37adc1aed33a0f38d3d0d98fc4edcce7 Software and report integrated. PM recalculated all 9/9 at 4762a29; CI 49671596817. Human timing, manual repetition and researcher interpretation review pending; no measured human benefit claimed.
