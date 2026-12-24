# 新功能评估与开源复用指南

从研究人员或外部 Agent 要完成的一件真实 AIDD 任务出发。先用现有 Core、CLI、SDK 或 Studio 跑通最小闭环，定位真正缺失的能力，再决定改动落在哪一层，以及复用成熟开源库还是自研。

## 1. 参考源码与 `.references/` 规范

本地参考源码统一放在仓库根的 `.references/`（已列入 `.gitignore`，禁止提交到 Git）。运行时依赖以各包 `package.json` 和 `pnpm-lock.yaml` 为准。大型外部仓库优先浅克隆（`git clone --depth 1 --single-branch`）或稀疏检出。

| 本地目录 | 上游来源与查阅基线 | 重点查阅内容 | 当前状态 |
| :--- | :--- | :--- | :--- |
| `node_modules/molstar` | `molstar@5.14.0`（MIT） | `mol-io/reader`、`extensions/mvs`、`extensions/interactions`、`extensions/model-archive/quality-assessment`、`viewport-screenshot` | 生产依赖（深度复用内核） |
| `.references/mol-view-spec` | `molstar/mol-view-spec` @ `45c11f9`（MIT） | `docs/docs/tree-schema.md`、`docs/docs/selectors.md` | 规范对照（复用 Mol* 内置运行时） |
| `.references/openchemlib-js` | `cheminfo/openchemlib-js` @ `bed6742`（BSD-3-Clause） | `SVGDepictor`、`fromMolfileWithAtomMap`、`SDFileParser`、`MoleculeProperties` | M8 默认轻量化学引擎候选 |
| `.references/rdkit-js` | `rdkit/rdkit-js` @ `2c0f400` + `@rdkit/rdkit@2026.9.3`（BSD-3-Clause） | `RDKit_minimal.d.ts`、`returnDrawCoords`、`SubstructLibrary`、`RGroupDecomposition` | M8 按需高级药化 Worker 候选 |
| `.references/nightingale` | `ebi-webcomponents/nightingale` @ `81ee26d`（MIT/ISC） | `nightingale-msa`、`nightingale-manager`、`nightingale-track-canvas`、`conservation/logo/linegraph` | M8 1D/MSA 复用候选（排除 `structure`） |
| `.references/levin-harness` | `levinthal/levin-harness` @ `951406b`（专有） | 仅公开工作流示例与产品能力说明（严格 Clean-Room，严禁复制代码/素材） | AIDD 工作流参考 |
| `.references/smilesDrawer` | `reymond-group/smilesDrawer` @ `bfda73a`（MIT） | 对比记录（缺 SDF/描述符/原子热区） | 已淘汰留档 |
| `.references/rcsb-saguaro` / `-3d` | `rcsb/rcsb-saguaro*` @ `2fe6363` / `d9faef7`（MIT） | 对比记录（托管独立 Mol* + 线上 API + Webpack/SCSS 耦合） | 已拒绝留档 |
| 跨仓参照 `open-artifact` | `openartifactsai/open-artifacts` @ `95e061f`（Apache-2.0） | `docs/integrating.md`、`packages/harness-kit`、`docs/custom-types.md` | M10 Studio 伴生集成参考 |

详细对比与技术陷阱见[Stage 2 开源复用源码调研](research/stage2-reuse-audit.md)。

## 2. 需求归属与分层原则

| 需求类型 | 归属层 | 必须遵守的边界 |
| :--- | :--- | :--- |
| 真实科学文件读取、对象身份与锚点 | `@open-ai4s/identity` | 纯 JS 同构（Node + 浏览器），零 DOM 依赖；不支持的特征 fail-closed，独立工具（如 Gemmi）交叉校验 |
| 产物 Schema、操作契约与版本演进 | `@open-ai4s/contracts` + `@open-ai4s/core` | 单一定义驱动发现与执行；保持历史修订只读回放；提供精简操作清单，避免全量 schema 撑爆 Agent 上下文 |
| 3D 渲染、图层、相互作用、测量视觉、出图 | `@open-ai4s/molecular-viewer` | 独立可嵌入 DOM/React 包，复用 Mol* 内部模块但通过公开语义端口受控，不暴露 Mol* 原始状态树为公共契约 |
| 1D 序列/MSA、2D 化学、矩阵、结果表视图 | 轻量可嵌入视图包（如 `@open-ai4s/artifact-views`） | 不依赖 Mol*；100% 离线；通过 Core 固定引用与 `mapping` 事件端口联动；卸载时必须清理 Worker/WASM 资源 |
| 研究目录首页、多视图组合工作台、Open Artifacts 伴生集成 | `apps/studio` | 仅消费公开 SDK/视图包；无 Open Artifacts 时仍可离线完成核心 AIDD 任务；嵌入模式直达目标项目/视图 |
| Agent 发现、操纵与多宿主一键安装 | `apps/cli` + `integrations/skills/` + 可选薄层 MCP | CLI + 模块化 Skills 为第一公民；薄层 MCP 与 CLI 复用同一 Core 操作契约，不造第二套业务逻辑 |

## 3. 引入或替换开源依赖的门槛

任何新增生产依赖或替换现有引擎前，必须记录以下五项证据：
1. **解决的具体科研任务**：明确当前实现卡在何处，以及该依赖如何消除自研风险。
2. **权威状态与离线边界**：确认组件不会另立持久化事实源、不会暗发外网请求、不会破坏单写入者与固定引用。
3. **包体、内存与生命周期**：测量构建增量、冷/热首帧、切换 20 轮后的内存/Worker/WASM 释放。
4. **许可证与 SBOM 兼容**：核对与第一方目标许可（Apache-2.0）兼容，并能被 `tools/release/common.mjs` 纳入 CycloneDX SBOM 与第三方声明。
5. **退出路径与引擎溯源**：所有计算与解析结果在元数据记录 `engineVersion` 与定义口径；通过适配层隔离，确保可替换。

## 4. Agent-native 验收闭环

每个新功能上线前，先写一条**关闭 Studio 后仅凭 CLI/SDK + 真实公开文件即可跑通的端到端验收任务**，再验证 Studio 交互与跨视图联动得到完全一致的固定引用、数值、单位、来源与审阅记录。遇到高逆转成本、存在真实取舍且无上下文难理解的架构决定，补一篇精简 ADR；新增核心领域概念同步写入 [GLOSSARY.md](../GLOSSARY.md)。
