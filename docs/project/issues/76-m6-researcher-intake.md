# 76: 科研人员试用样本校准与真实痛点基线收集

**What to build:** 产品负责人可以基于真实 AIDD / 结构生物学研究人员的日常文件类型、高频操作与试用反馈校准 M7–M9 的功能优先级，并为 M11 真实科研人员独立签收建立明确的任务脚本与受试协议。

**Blocked by:** 70 交付可离线复核的 AIDD 真实公开案例与许可清单

**Status:** ready-for-human

**Progress:** open

**Owner:** unassigned

**Integrated commit:** pending

**阶段** M6 · HUMAN-01 · US-76  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §1、§3，[Stage 2 规格](../stage2-spec.md) S2-D08，[Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69) M11 Gate  
**负责范围** 真实用户研究与人工签收准备（人工主导，不阻塞 M6 技术门禁 75）

## 入口与交付边界

本票标为 `ready-for-human`，专门弥补 Stage 1 中真实科研人员参与数为 0 的缺口：
1. 招募或对接 1–3 位真实 AIDD / 结构生物学 / 计算化学研究人员（若阶段内暂无法招募到外部试用者，须如实登记 `human recruitment pending` 与具体阻塞，严禁用内部自动化或模型模拟冒充真实用户）；
2. 收集其日常非涉密高频输入格式（如 PDB/mmCIF、AlphaFold/Boltz/Chai 输出、对接 SDF 化合物库、MSA/突变表、候选打分 CSV/TSV）及最痛的工具切换环节，对照 70 的公开样本包查漏补缺；
3. 约定 M7/M8 早期体验反馈节点与 M11 三类 AIDD 工作流（A 复合物配体分析、B 野生型/变体结构与序列对照、C 候选结果表与证据审阅）的独立人工签收任务单与计量口径（完成率、耗时、重选次数、可用性问题与科学解释边界反馈）。

## Acceptance criteria

- [ ] 明确记录招募状态（参与人数、匿名背景方向、主要日常工具链；若未招募到则如实标明未完成，禁止伪造）。
- [ ] 对照 70 公开 AIDD 样本清单，确认并记录是否需补充特定真实文件格式或边界样例（如 Boltz/AF3 PAE 字段差异、特定 SDF 属性列等）。
- [ ] 输出可供 M7/M8 早期走查和 M11 正式签收复用的书面人工任务清单与记录模板（匿名代号、完成率、实际耗时、障碍与反馈字段）。
- [ ] 明确保持本票与 M6 技术门禁 75 分开记账，不阻塞技术迭代，但作为 M11 正式公开发行 `v1.0` 的前置准备。

## 复验与交接

真实科研访谈/基线摘要、样本校准建议与 M11 人工签收任务模板。

主责边界为产品负责人 / 人工研究协调。Subagent 可协助整理模板与脱敏记录，但实际访谈、试用观察与签收结论必须来自真人研究人员。

直接下游为 M7/M8 优先级微调与 M11 真人独立签收票。

## PM 复核

由维护者直接核实参与者真实性、脱敏合规性与记录完整性；未完成时保留 `open` 或显式注明待招募状态。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69). Marked `ready-for-human` per Issue #69 §5.
