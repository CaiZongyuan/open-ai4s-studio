# Open AI4S Studio · Stage 2（M6–M11）父实施规格

**Status:** ready-for-triage-approved（M6 子票 70–75 已发布 `ready-for-agent`，76 标为 `ready-for-human`；M7–M11 待 M6 过门禁后逐批拆票）

**基线**：Stage 1 `1.0.0-rc.1`（`f0ca7e18d1d47ac769833181405e70b438528d7c`）。对应 [GitHub Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69) 与 [Stage 2 规划](../stage2-plan.md)。行为受 [GLOSSARY.md](../../GLOSSARY.md) 与 ADR-0001 至 ADR-0008 共同约束。Stage 1 历史规格保留在 [spec.md](spec.md)。

## Problem Statement

Stage 1 证明了 Agent-native Scientific Artifact Core 的架构可行性，但在真实科研落地前存在四类核心缺口：
1. **数据适用面过窄**：`archive-v1` 身份解析器仅接受 3 份固定字节样例（`1HHO.cif`、`1HHO.pdb`、`1AKE.cif`）；MVS 硬编码 `1HHO.cif`（且 `instance_id` 存在 `'1'/'2'` vs `'ASM-1'/'ASM-2'` 兼容 Bug）；导出/导入硬编码许可白名单；`structure.js` 硬编码 `HEM`；注册表写死操作版本 `1.0.0` 与 `schemaVersion: 1`。
2. **专业科研能力停留在骨架层**：3D 仅暴露 `cartoon`/`spacefill` 与单点距离，未释放本机 Mol* 5.14 已自带的非共价相互作用、图层、角度/二面角、pLDDT/PAE 与 4K 出图；2D 化学仅画 5 节点合成 JSON，不支持 SMILES/SDF 与化合物表；序列缺 MSA/保守性/特征轨；缺少 2D 科学矩阵（PAE/接触图）类型与 CSV/TSV 结果表。
3. **独立平台体验与长尾分析不完整**：Studio 启动直进空白工作台且仅有一键加载 1HHO，缺少本地文件拖放即用、公开 AIDD 案例库、待审提议续看，以及科研报告/PPT/自定义图表看板的长尾交付闭环；Agent 全量目录发现缺少按需控 token 机制与多宿主一键安装。
4. **真实数据性能与真人验收缺口**：M5 压力集为人工拼接 4×1AON，首次拾取仅 3 样本且基础档 p95 达 267.8 ms（超 50 ms 目标），缺单进程/GPU 细粒度内存指标；真实科研人员参与数为 0；第一方包仍标 `UNLICENSED`。

## Solution

保持 **Core（主产品 · 独立可嵌入）** 与 **Studio（独立科研平台）** 严格分层（[ADR-0007](../adr/0007-core-studio-and-open-artifacts-boundary.md)），采用 **成熟科学引擎分层复用 + 自研语义状态/UI SDK/Agent 控制面** 路线（[ADR-0008](../adr/0008-layered-open-source-reuse-boundary.md)），聚焦 **AIDD 4+1 核心科研产物**，经 M6–M11 分阶段打通任意真实数据接入、专业分子/序列/化学/矩阵视图、Studio 首页与 Open Artifacts 伴生集成、多宿主轻量化 Agent 生态，并在 M11 完成真实科研人员签收与 Apache-2.0 首次正式 `v1.0` 发布。

## Stage 2 User Stories（M6 已落票 70–76；M7–M11 为阶段级目标）

### M6 · 通用科研数据接入与基线（首批拆票）
1. **US-70 · M6** 作为验收人员，我希望从全新公开 AIDD 案例清单离线重取真实复合物、多模型、预测结构及真实大结构压力样本，以便告别固定三样例与人工拼接压力集。
2. **US-71 · M6** 作为研究人员，我希望导入任意合规 mmCIF（含实验与 AlphaFold/Boltz 预测结构）和标准子集 PDB 并获得经独立核验的稳定对象身份，同时不破坏历史 `archive-v1` 工作区。
3. **US-72 · M6** 作为集成开发者与 Agent 宿主，我希望契约与注册表支持多版本操作/Schema 演进，并能先获取精简可用操作清单再按需拉取详情，以免全量目录撑爆上下文。
4. **US-73 · M6** 作为跨入口用户，我希望用 SDK、CLI、Service 和 Viewer 端到端导入、拾取、保存并导出带真实许可元数据的任意合法结构，同时旧工作区零回归。
5. **US-74 · M6** 作为性能负责人，我希望在真实大中小结构上测得稳定样本量的冷/热加载、首次拾取与分项内存基线，并定位修复首次拾取超过 50 ms 的瓶颈。
6. **US-75 · M6** 作为 PM，我希望完成 M6 全链路门禁复验、支持矩阵文档与关键复现录屏，以便安全解锁 M7–M9 并行拆票。
7. **US-76 · M6 (`ready-for-human`)** 作为产品负责人，我希望对接真实 AIDD 科研试用者收集高频文件格式与痛点基线，校准 M7–M9 优先级并确立 M11 人工签收任务。

### M7–M11 · 阶段级用户故事（待 M6 门禁后细化拆票）
- **M7 Molecular Artifact Pro**：研究人员与 Agent 可用同一语义命令管理命名**图层**（表示/颜色/透明度/可见性/标签）、查看并提取蛋白-配体非共价相互作用、按 pLDDT 置信度着色、执行距离/角度/二面角测量与多结构叠合、导出 4K 透明背景论文图及通用离线 MVS 场景。
- **M8 Sequence & Chemistry Artifacts**：研究人员与第三方宿主可独立嵌入轻量视图包查看 FASTA/MSA/保守性/Sequence Logo，以及基于 `OpenChemLib` 秒开浏览数百分子的 SDF/SMILES 化合物表与 2D–3D 原子联动，并在需要严格 Python RDKit 同口径或骨架对齐/R-Group SAR 时按需启用 `RDKit.js` Worker。
- **M9 Scientific Matrix & Data Artifacts**：研究人员与 Agent 可导入带行列实体引用、单位与来源的 2D **科学矩阵**（PAE/接触/距离矩阵）做热图交互与单元格定位，并在强化后的外部结果表导入 CSV/TSV 与分页筛选大表，保留未知字段原值不隐式排序。
- **M10 Composable Workbench & Ecosystem**：研究人员打开独立 Studio 即可从研究目录首页拖入真实本地文件、打开精选 AIDD 案例或继续审阅 Agent 提议；在组合工作台实现 3D/序列/化学/矩阵/表格的跨视图双向联动与场景保存恢复；需要写报告/PPT/自定义看板时通过可选 Open Artifacts 伴生集成一键流转；外部 Agent 通过 CLI + 模块化 Skills + 轻量按需发现 + 多宿主一键安装（含薄层可选 MCP）稳定接入。
- **M11 Real Research Validation & Release**：在真实公开 AIDD 三类工作流（A 复合物与配体证据、B 野生型/变体结构与序列对照、C 外部候选打分表核对与审阅）上完成全套技术回归、真实数据 benchmark、真实科研人员独立签收与 Apache-2.0/SBOM 许可审计，正式发布 `v1.0`。

## Implementation Decisions

### S2-D01 · Core 与 Studio 解耦边界（ADR-0007）
- **Core 发布物**（`@open-ai4s/contracts`、`@open-ai4s/core`、`@open-ai4s/server`、`@open-ai4s/sdk`、`python/sdk`、`@open-ai4s/cli`、`@open-ai4s/molecular-viewer`、新增 `@open-ai4s/artifact-views` 及 Skills）对 Open Artifacts 零依赖，独立安装并嵌入第三方产品。
- **Studio**（`apps/studio`）升级为独立两级入口（研究目录首页 + 多视图组合工作台），iframe 嵌入模式直达指定项目/视图不强制显示首页；Open Artifacts 作为可选伴生集成，仅在用户/Agent 触发报告/PPT/看板/`page` 时通过本地 daemon/`harness-kit` 桥接，传递固定引用与导出资产，不影响 Core 单写入者与离线启动。

### S2-D02 · 通用结构身份 `structure-v2` 与历史兼容（M6）
- 在 `@open-ai4s/identity` 中保留 `archive-v1` 只读回放；新增 `structure-v2` 复用 MIT 纯 JS `molstar/lib/mol-io/reader/{cif,pdb}`（Node 24 与浏览器零 DOM 同构）。
- **支持矩阵**：
  - **mmCIF（主格式）**：按真实 `_atom_site` 列名动态解析，支持 wwPDB 实验结构及 AlphaFold/Boltz/Chai 预测结构（不依赖实验 `_refine` 头）、多模型（显式 `modelId`）、插入码、alt loc、非聚合物/水、通用 `pdbx_struct_assembly` 单/多操作实例。
  - **PDB（受限兼容）**：支持标准固定列、插入码、alt loc、多 `MODEL`（`label*` 留空）；超出 >99,999 原子 / Hybrid-36 / 未定义装配 / 缺坐标 / 损坏行即明确 fail-closed 报错并引导转 mmCIF。
  - **明确拒绝/延后**：晶体对称扩展、BinaryCIF（按后续性能需求单评）、静默修补缺失坐标。
- **兼容性**：历史 `archive-v1` 工作区零改动即可原义回读；禁止静默将 `archive-v1` `objectId` 改写为 `structure-v2`，跨版本对应仅经显式映射检查且遇歧义拒绝。所有支持样例由 Python Gemmi 离线独立交叉校验。

### S2-D03 · 多版本契约、轻量发现与数据许可元数据（M6）
- 解除 `packages/contracts` 与 `packages/core/src/registry.ts` 中 `version: '1.0.0'` 与 `schemaVersion: 1` 的硬编码，落地真正的多版本操作路由与读时兼容框架。
- 新增轻量按需发现入口（返回当前授权范围的精简操作 ID/摘要列表，再按操作 ID 获取单条 JSON Schema），避免全量目录塞爆 Agent 上下文。
- 解除 `packages/core/src/export.ts` 与 `import.ts` 硬编码的 `CC0-1.0` / `project-grant` 白名单，升级为显式来源许可、归属与再分发策略元数据校验；解除 `structure.js` 的 `HEM` 硬编码与 `mvs.ts` 的 `1HHO.cif` 硬编码，修正 MVS `instance_id` 为标准 `'ASM-*'`。

### S2-D04 · Molecular Artifact Pro（M7）
- 深度复用已装 `molstar@5.14.0` 五大能力：非共价相互作用（`extensions/interactions` + `computeContacts`）、语义图层栈（归入 `scene` 内而非新建顶层 Kind，支持 17 种表示/透明度/显隐/标签）、`MAQualityAssessment`（pLDDT 着色与 PAE 接口）、`StructureMeasurementManager`（距离/角度/二面角/多结构叠合，数值与单位由 Core 留痕）、`ViewportScreenshotHelper`（4K/透明背景/坐标轴/光照）及完整本地离线 MVS v1.8.1+（预注册 `plugin.managers.asset` 零外链）。
- 全部能力通过统一 UI SDK 交互壳与 CLI/Skill 对称暴露；默认不把 Mol* 原生复杂面板直接暴露到主界面；不引入依赖原生 C++ `gl`/`canvas` 的 Node Headless 渲染器。

### S2-D05 · Sequence & Chemistry Artifacts（M8）
- 新增按子路径导出的轻量视图包 `@open-ai4s/artifact-views`（不依赖 Mol*），同时在 Studio 内组合并支持第三方独立嵌入。
- **Sequence**：升级既有 `sequence` 类型支持 FASTA 与外部 MSA/保守性/特征导入，保留原始文件与工具版本；视图层选择性复用 `@nightingale-elements/*` 离线 1D/MSA 组件（含卸载清理 Worker 与 `rowId` 映射）并保留 Stage 1 键盘无障碍残基条与 5 类映射缺口原因诊断；明确不引入 `rcsb-saguaro` / `rcsb-saguaro-3d` / `nightingale-structure`。
- **Chemistry**：升级既有 `chemical` 类型支持 SMILES/Molfile/SDF 导入与化合物级/原子级显式映射；采用轻重分层引擎——默认纯 JS `openchemlib`（零 WASM、秒开化合物表、基础物化性质与全原子可点击 SVG），按需在独立 Web Worker 懒加载 `@rdkit/rdkit` WASM（或调用 Python RDKit）提供严格 RDKit 口径、骨架对齐与 R-Group SAR；明确标注计算引擎与口径版本，淘汰 `smiles-drawer`。

### S2-D06 · Scientific Matrix & Data Artifacts（M9）
- 新增第 13 种内置 Artifact Kind **`matrix`**：声明 `rows`/`cols` 实体或索引引用、`shape`、`metric`、`unit`、`missingValue`、`storage`（按需分块/二进制资产防阻塞主线程）与完整 provenance，首批覆盖 PAE/结构置信度矩阵与接触/距离矩阵，点击任意单元格可通过既有语义接口读写并与 3D/序列联动。
- 强化既有 **`result`** 类型：补充 CSV/TSV 解析与大表分页/筛选/排序，保留来源分类（实验/计算/数据库/文献/人工注释/unknown）与未声明字段的只读原始展示，禁止无依据跨尺度排序。

### S2-D07 · Composable Workbench、Open Artifacts 与 Agent 生态（M10）
- 多视图联动统一走 Core 权威状态（`selection.resolve` + `mapping`/`comparison`/`matrix` 固定引用），禁止各视图自建第二套事实源；**场景（Scene）** 持久化多视图布局、图层、视口范围与固定引用，断网冷重开无损恢复。
- Studio 增加「AIDD 研究首页（本地拖放 + 公开真实案例库 + 待审提议续看）」与可选 Open Artifacts 伴生桥接。
- Agent 生态以 CLI + 模块化 Skills（主 Skill + 领域子指引）为第一公民，配套轻量按需发现、多宿主一键安装命令（Claude Code / Codex / Cursor / Antigravity / Orca）及可选极薄 MCP 适配层（100% 复用同一 Core 操作契约）。

### S2-D08 · 真实科研验收、基准与发布门禁（M11）
- 在固定硬件与真实公开大中小结构上重跑 Stage 1/2 benchmark，报告冷/热加载、p50/p95、首次拾取（充足样本量）、跨视图联动、20 轮切换堆内存与单进程/整机/可测 GPU 内存；目标以 M6 冻结基线为准（初始工程目标：代表性数据首次可用视图 p95 ≤3 s，普通 selection/联动 p95 ≤50 ms，20 轮切换堆增长 ≤10%）。
- 技术自动化验收、真实科研人员独立签收、科学解释边界与 Apache-2.0/SBOM 分发许可四项分别独立记账；任一未过项明确标出阻塞、整改与责任方，不以技术 RC 冒充正式 `v1.0`。

## Testing Decisions

- **跨入口一致性（沿用 Stage 1 T1）**：所有新能力先写关闭 Studio 后纯 CLI/SDK/Library 可跑通的端到端测试，再核对 Viewer/Studio 同一固定引用的对象集合、数值、单位、来源与错误码。
- **独立预言机与负例**：`structure-v2` 100% 经 Python Gemmi 独立交叉校验；测量数值按冻结容差手算/独立对照；所有畸形文件、越界 PDB、无映射、歧义映射、错误矩阵 shape、跨版本冲突与外链阻断均有自动化负例。
- **内存与资源回收**：20 轮切换覆盖 Mol* WebGL 上下文、Nightingale MSA Blob Worker 与 RDKit.js Web Worker 终止回收，确保零泄漏。
- **诚实记账**：真人走查记录真实人数、完成率、耗时与痛点，未完成时显式标明 `human acceptance pending`，禁止自动化脚本替代真人签收。

## Out of Scope

自研蛋白质/小分子预测或设计模型、通用 Agent Runtime 与多智能体编排、内置 Python/R 执行环境、GPU 集群调度、分子动力学长轨迹、Cryo-EM 密度体渲染、手绘分子编辑器（如 Ketcher）、组学/材料/知识图谱专用编辑器、云端多用户实时协同编辑。
