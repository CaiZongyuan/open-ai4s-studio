# 70: 交付可离线复核的 AIDD 真实公开案例与许可清单

**What to build:** 验收人员与开发者可以从全新公开案例清单离线重取真实的蛋白-配体复合物、多模型结构、预测结构（含 pLDDT/PAE）与真实大结构压力样本，彻底摆脱 Stage 1 固定三样例与人工拼接压力集的限制。

**Blocked by:** 无（前置为已集成的 Stage 1 基线 `f0ca7e1` / 票 66）

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** dev-70-fixtures

**Integrated commit:** d9d01e4b0ae8e0df88e31c87f1984fead14de41e

**阶段** M6 · DATA-02 · US-70  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §1、§3，[Stage 2 规格](../stage2-spec.md) S2-D02、S2-D08  
**负责范围** 数据与许可

## 入口与交付边界

在 `examples/fixtures/stage2/` 建立可离线核验的 Stage 2 AIDD 公开样例清单（`manifest.json`、下载/校验脚本与 Python Gemmi 独立对照导出脚本），保留 Stage 1 `examples/fixtures/` 原样不动。

覆盖范围：
1. **蛋白-小分子复合物边界样例**：多链、非平凡残基编号、插入码（insertion code）、替代构象（alt loc）与真实非血红素小分子配体（来源合法、许可允许再分发或明确重取地址）；
2. **多模型样例**：真实多 `MODEL`（如 NMR/构象集合）mmCIF 与兼容子集 PDB；
3. **外部预测结构样例**：公开 AlphaFold DB / Boltz 风格的合法预测 mmCIF（含 pLDDT，缺少实验 `_refine` 头）及配套 PAE JSON（供 M7/M9 沿用）；
4. **真实压力负载**：真实公开的大中小三档结构（取代 Stage 1 人工拼接的四份 1AON 压力集）；
5. **明确负例集**：列重排合法 mmCIF（必须通过）、>99,999 原子或越界 PDB、损坏坐标/语法文件、未声明装配请求。

## Acceptance criteria

- [x] 清单逐文件记录来源 URL、Accession/版本、原作者/引用、许可证、下载时间、字节长度与 SHA-256，核实均具备合法公开分发或独立重取依据。
- [x] 离线校验命令在断网环境下核对文件集合与 SHA-256；篡改任一字节时非零退出并指出具体文件。
- [x] 独立 Python **Gemmi** 脚本在离线环境下逐文件导出真实链、残基、插入码、alt loc、模型号、原子计数与 Å 坐标对照，无手工硬编码答案。
- [x] 至少包含 1 份列顺序重排但语义等价的合法 mmCIF，以及明确的损坏/越界/不支持输入负例清单。
- [x] Stage 1 原有 `examples/fixtures/` 保持零改动，既有 `node examples/fixtures/verify.mjs` 继续通过。
- [x] 留下可复现的校验输出、许可说明与限制清单，供下游 71 与 76 消费。

## 复验与交接

可离线核验的 `manifest.json`、校验脚本、Gemmi 独立对照脚本及正负样例清单。

主责边界为数据与许可。仅分发可合法再分发的公开原件或提供确定性校验清单，不得包含受版权限制的论文正文或未授权专有数据。

直接下游为 71 用 Mol* 纯 JS 解析器升级通用结构身份解析 structure-v2、76 科研人员试用样本校准与真实痛点基线收集。交接时附集成提交、样例目录路径与许可边界说明。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从空白目录离线复跑校验脚本与 Gemmi 对照，核实每份样本的许可、哈希与负例行为。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `44bec85a4900e5e69833181405e70b438528d7c` `dev/70-aidd-fixtures`, isolated worktree `.worktrees/70-aidd-fixtures`, evidence `.scratch/stage2-m6/70`.

2026-12-24 PM in-review `af7c97d6f93fa5e7162f9bfd330cd6c51a89dd7a` Independent reviewer (`reviewer-70`) passed Standards & Spec with blank-dir offline replay, Gemmi check, and tamper checks.

2026-12-24 PM integrated `d9d01e4b0ae8e0df88e31c87f1984fead14de41e` (candidate `af7c97d6f93fa5e7162f9bfd330cd6c51a89dd7a`). PM replayed Stage 1 `verify.mjs`, Stage 2 `verify.mjs`, and offline Gemmi `stage2/reference.py` on integrated `main` (all passed). Unblocks `#71` and `#76`.
