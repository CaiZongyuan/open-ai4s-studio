# 73: 打通任意合法结构的跨入口导入、拾取与历史工作区零回归

**What to build:** 研究人员与集成开发者可以通过 Core Library、Core Service、TS/Python SDK、CLI 与 Viewer 导入、拾取、保存、重开并导出任意合法的真实结构（含非血红素配体、多模型、通用生物装配与真实数据许可），同时既有 Stage 1 历史工作区零修改正常打开与使用。

**Blocked by:** 71 用 Mol* 纯 JS 解析器升级通用结构身份解析 structure-v2、72 解除单版本硬编码并升级 Core 多版本契约与历史兼容

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** dev-73-ingest-viewer

**Integrated commit:** bb263e0f6e02e04ace0cc66bdd4f3726e2881412

**阶段** M6 · INGEST-02 · US-73  
**验收依据** [Stage 2 规划](../../stage2-plan.md) §1–3，[Stage 2 规格](../stage2-spec.md) S2-D02、S2-D03，[ADR-0007](../../adr/0007-core-studio-and-open-artifacts-boundary.md)  
**负责范围** Core 导入、Viewer 适配与导出兼容

## 入口与交付边界

把 71 的 `structure-v2` 与 72 的多版本能力全链路贯通到 Core、Service、SDK、CLI、`@open-ai4s/molecular-viewer` 与 Studio 基础加载路径，彻底清理 Stage 1 遗留的三处样例硬编码：
1. **Core 导入与历史并存**：新结构导入默认使用 `structure-v2`（记录源文件 SHA-256、格式、数据来源、`parserVersion` 与 `license` 元数据），打开既有工作区中的 `archive-v1` 结构修订时自动按 `archive-v1` 解析回放，不静默迁移历史 `objectId`、选区、标注或证据；
2. **解除 Viewer 与 Studio 硬编码**：移除 [packages/molecular-viewer/renderer.ts](../../../packages/molecular-viewer/renderer.ts) 中 `assembly.id !== '1'` / `operator ['1','2']` / `modelNum !== 1` 的写死限制，移除 [apps/studio/src/structure.js](../../../apps/studio/src/structure.js) 中仅认 `HEM` 为配体的硬编码，解除 [packages/contracts/src/mvs.ts](../../../packages/contracts/src/mvs.ts) 与 [packages/molecular-viewer/mvs.ts](../../../packages/molecular-viewer/mvs.ts) 对 `1HHO.cif` 的写死并修复 `instance_id` 为标准 `'ASM-*'` 格式；
3. **解除导入导出许可硬编码**：移除 [packages/core/src/export.ts](../../../packages/core/src/export.ts) 与 [packages/core/src/import.ts](../../../packages/core/src/import.ts) 中硬编码仅允许 `CC0-1.0` / `project-grant` 的白名单，改为显式声明并校验各资产/结构的原始数据许可与再分发标记（如 `CC0-1.0`、`CC-BY-4.0`、`project-grant` 或受限非公开数据拒绝打进公开分享包），同时保留旧包兼容回读。

## Acceptance criteria

- [x] 通过 Library、Service、TS SDK、Python SDK 与 CLI 分别导入 70 中的真实新结构（至少覆盖多链+插入码+alt loc 复合物、多模型结构、AlphaFold/Boltz 预测结构与列重排 mmCIF），在 `@open-ai4s/molecular-viewer` 与 Studio 中成功渲染、点击拾取、保存选区与标注、重启后按原固定引用 100% 读回一致对象集合。
- [x] 不修改一份冻结的 Stage 1（`archive-v1`）历史工作区，直接用新版 Core/Service/Viewer 打开：原有 `1HHO`/`1AKE` 选区、标注、测量与场景全部可读可恢复，且可在同一项目内新导入 `structure-v2` 结构共存而无静默重解释。
- [x] MVS 导出/解码不再锁死 `1HHO.cif`，且装配实例选择器使用标准 `'ASM-*'` 格式并经真实 Mol* `loadMVS` 验证可命中对应实例（无静默 0 原子匹配），同时阻断未授权外部 HTTP URI。
- [x] 完整项目包与成果分享包支持带声明数据许可（如 `CC-BY-4.0`、`CC0-1.0` 等）的 `structure-v2` 导出与跨工作区离线导入；未获分发授权的受限资产打入 `share` 包时明确报错阻塞。
- [x] 不支持的格式、损坏文件、越界 PDB 与跨版本无映射锚点在所有入口均返回明确错误码，无静默回退或半提交。

## 复验与交接

跨入口（Library / Service / TS SDK / Python SDK / CLI / Viewer）端到端测试记录、Stage 1 历史工作区只读回归证据、MVS `loadMVS` 实测与导出导入回读记录。

主责边界为 Core 导入、Viewer 适配与导出兼容。协调 `packages/core`、`packages/contracts`、`packages/molecular-viewer`、`apps/studio` 的联动变更。

直接下游为 74 建立真实数据集性能基线并定位修复首次拾取超标瓶颈。交接时附集成提交与可重放验证命令。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人在独立工作区复跑「冻结 Stage 1 工作区回归 + 新 AIDD 结构全入口导入拾取导出」两条主路径与三类负例。

## Comments

2026-12-24 PM created from Stage 2 planning baseline `f0ca7e18d1d47ac769833181405e70b438528d7c` (GitHub Issue #69).

2026-12-24 PM claimed `30b649323e0666bd930bf3676f0e7a2e82abf0f8` `dev/73-general-ingest-and-viewer`, isolated worktree `.worktrees/73-general-ingest-and-viewer`, evidence `.scratch/stage2-m6/73`. Upstreams `#71` (`30b649323e0666bd930bf3676f0e7a2e82abf0f8`) and `#72` (`25f4736990eab6a35204131f6f30e71218040a6d`) integrated on `main`.

2026-12-24 PM in-review `9edcd9a19558fe87d46aea3a94dcd7fcb6ddffa9` Two independent reviewers (`reviewer-73-standards`, `reviewer-73-spec`) confirmed visual screenshots and core paths, flagged 4 blocking defects (un-imported assembly operator click forging anchor/desyncing WebGL, MVS omitted model_index & bare structure-v2 instance_id & omitted assembly instance_id, contradictory restricted+allowed license policy, tampered manifest.assets[].license bypass); batched back to `dev-73-ingest-viewer`.

2026-12-24 PM integrated `bb263e0f6e02e04ace0cc66bdd4f3726e2881412` (repaired candidate `e90b5ea15012d4f0e90153f85a5aa48ed92e526c`). Both independent reviewers refreshed and passed Standards & Spec (including real Chromium single-operator `7VH8` pick check, `loadMVSOffline` `ASM-*` proof, and license tampering checks). PM replayed `pnpm build`, `pnpm test:packages`, `stage2-ingest.mjs`, `versioning.mjs`, Chromium `stage2-viewer.mjs`, `cli`, and `python/sdk` on integrated `main` (all passed). Unblocks `#74`.
