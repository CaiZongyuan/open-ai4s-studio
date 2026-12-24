# 71: 用 Mol* 纯 JS 解析器升级通用结构身份解析 structure-v2

**What to build:** 研究人员可以导入任意合规 mmCIF（含 wwPDB 实验结构与 AlphaFold/Boltz 预测结构）与标准子集 PDB 并获得经独立核验的稳定对象身份，同时保持 `archive-v1` 历史引用原义可读、绝不静默重解释旧 ID。

**Blocked by:** 70 交付可离线复核的 AIDD 真实公开案例与许可清单

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** dev-71-identity

**Integrated commit:** 30b649323e0666bd930bf3676f0e7a2e82abf0f8

**阶段** M6 · DOM-03 · US-71  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §2–3，[Stage 2 规格](../stage2-spec.md) S2-D02，[ADR-0008](../../adr/0008-layered-open-source-reuse-boundary.md)，[源码调研](../../research/stage2-reuse-audit.md)  
**负责范围** 领域身份

## 入口与交付边界

在 `packages/identity/` 中新增 `parserVersion: 'structure-v2'` 并与既有 `'archive-v1'` 并存：
- 复用 MIT 许可的 `molstar/lib/mol-io/reader/cif` 与 `mol-io/reader/pdb`（实测纯 Node 24 与安全浏览器上下文零 DOM 可运行），禁止引入 WebGL/UI 模块或原生 C++/WASM 解析依赖；
- 上层保持本项目确定性身份模型（`structure` ref、原始字节 SHA-256、`parserVersion`、`modelId`、`assemblyId`、`operatorId`、`instanceId`、`frameId`、opaque `objectId` 与 `MolecularAnchor`）；
- 明确支持矩阵与 fail-closed 错误码，输出显式跨版本身份核对/映射辅助逻辑（不静默改写 `archive-v1` ID，无法建立唯一对应时报错或标记歧义）。

## Acceptance criteria

- [x] `structure-v2` 支持任意合规 mmCIF：按真实 `_atom_site` 列名动态解析（重排列顺序样例解析出一致语义字段），支持多模型（显式 `modelId`）、插入码、alt loc、非聚合物/水、通用 `pdbx_struct_assembly` 单/多操作生物装配实例，且兼容缺少实验 `_refine` 头的预测结构 mmCIF。
- [x] `structure-v2` 支持受限标准 PDB 子集（标准固定列、插入码、alt loc、多 `MODEL/ENDMDL`，`label*` 留空）；超出 >99,999 原子、Hybrid-36、损坏坐标/列或请求未定义装配时明确返回 `UNSUPPORTED_FORMAT` / `UNSUPPORTED_ASSEMBLY` / `INVALID_INPUT`，不静默补全或猜测。
- [x] 70 的全部正例样例经 Node 与浏览器双环境加载，链/残基/插入码/alt loc/模型/原子计数与 Å 坐标与离线 Python **Gemmi** 对照 100% 匹配。
- [x] `archive-v1` 行为与既有测试零回归：对 Stage 1 三份样例按 `parserVersion: 'archive-v1'` 加载产生与历史完全一致的 `objectId` 与锚点解析；禁止静默将 `archive-v1` 锚点当作 `structure-v2` 解析（跨版本解析必须报 `UNSUPPORTED_VERSION` 或走显式映射核对，遇歧义/缺失明确失败）。
- [x] 晶体对称扩展、缺失坐标、未知解析版本与畸形输入均有独立自动化负例测试。
- [x] 核实打包体积增量与 Node/浏览器零 DOM 运行证据，更新 `packages/identity/README.md` 支持矩阵草案。

## 复验与交接

`structure-v2` 与 `archive-v1` 并存实现、支持矩阵、Gemmi 交叉校验脚本输出与全套正负测试。

主责边界为领域身份。冻结 `structure-v2` 锚点字段与错误码，通知 Core、Viewer 与契约消费方。

直接下游为 73 打通任意合法结构的跨入口导入、拾取与历史工作区零回归。交接时附集成提交、包体积变化与 Gemmi 对照报告。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人独立运行 `packages/identity` 单元测试与离线 Gemmi 交叉校验，逐项核查正负样例与 `archive-v1` 零漂移。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `d9d01e4b0ae8e0df88e31c87f1984fead14de41e` `dev/71-identity-vnext`, isolated worktree `.worktrees/71-identity-vnext`, evidence `.scratch/stage2-m6/71`. Upstream `#70` integrated at `d9d01e4b0ae8e0df88e31c87f1984fead14de41e`.

2026-12-24 PM in-review `911e6c02cdc4becbfc606cfed4a3491605b3d73c` Independent reviewer (`reviewer-71`) passed Spec (AC-1..AC-6, 363,253 Gemmi rows, zero-DOM VM & Chromium), flagged blocking release SBOM crash walking unbundled molstar transitive deps; PM authorized minimal cross-package esbuild metafile SBOM fix + 4 low-cost robustness nits.

2026-12-24 PM integrated `30b649323e0666bd930bf3676f0e7a2e82abf0f8` (repaired candidate `d4069db469b6077f589672782775d0f9878248f1`). Refreshed review passed Standards & Spec (core/clients/agent SBOM cleanly includes `molstar@5.14.0` MIT without unbundled transitive deps; `core.tgz` excludes `dist/ingest.meta.json`). PM replayed `pnpm install --frozen-lockfile`, `pnpm build`, 14/14 identity tests, 21,571 Gemmi bundled rows, and `pnpm test:packages` on integrated `main` (all passed). Unblocks `#73` together with `#72`.
