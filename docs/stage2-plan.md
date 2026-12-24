# Open AI4S Studio · Stage 2 开发计划（M6–M11）

**版本**：Stage 2 Baseline v1.0 · 2026-12-24  
**基线提交**：`f0ca7e18d1d47ac769833181405e70b438528d7c`（Stage 1 `1.0.0-rc.1`，M0–M5 全部技术集成）  
**对应提案**：[GitHub Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69)  
**关联文档**：[术语表](../GLOSSARY.md) · [Stage 2 父规格](project/stage2-spec.md) · [开源复用调研](research/stage2-reuse-audit.md) · [新功能评估与复用指南](feature-development.md) · [ADR-0007](adr/0007-core-studio-and-open-artifacts-boundary.md) · [ADR-0008](adr/0008-layered-open-source-reuse-boundary.md)

---

## 1. 北极星与产品定位

Stage 1（M0–M5）已跑通 **Agent-native Scientific Artifact Core** 的技术闭环（Core Library/Service、单写入者工作区、固定引用、修订、候选审阅、CLI、TS/Python SDK、Mol* Viewer 与外部 Harness 交接）。Stage 2（M6–M11）的目标不是再造一个 Agent Harness，也不是重复建设外部计算/预测模型平台，而是把已跑通的内核升级为**面向 AI4S（以 AIDD 为首发垂直领域）的轻量、高效、人可用、Agent 可用的科研基础设施平台**。

### 1.1 两条明确解耦的产品线（[ADR-0007](adr/0007-core-studio-and-open-artifacts-boundary.md)）

| 产品线 | 核心定位 | 用户与场景 | 对 Open Artifacts / 外部宿主依赖 |
| :--- | :--- | :--- | :--- |
| **Core（主产品 · 独立可嵌入）** | 科研产物内核、本地服务、契约、TS/Python SDK、CLI、模块化 Skills，以及独立可嵌入的 `@open-ai4s/molecular-viewer` 与轻量视图包 `@open-ai4s/artifact-views` | 集成开发者、第三方 AIDD 软件/ELN、外部 Agent Harness（Claude Code、Codex、Cursor、Antigravity、Orca 等） | **零依赖**。可脱离 Studio 与 Open Artifacts 独立安装、嵌入和验收 |
| **Studio（独立一站式科研平台）** | 面向科研人员的本地 Web 平台：研究目录首页（拖入本地文件即用 + 公开 AIDD 案例包 + 待审提案续看）+ 组合工作台（3D/化学/序列/矩阵联动 + 批注/审阅/出图） | 结构生物学、计算化学与 AIDD 研究人员直接完成日常查看、对比、审阅与交付 | **可选伴生集成 Open Artifacts**：无 Open Artifacts 时可离线秒开完成全部核心科研任务；按需连接 Open Artifacts 生成科研报告（`docs`）、演示（`slides`）、自定义看板（`data`）或小工具页（`page`） |

### 1.2 首发垂直主战场：AIDD 4+1 核心科研产物

Stage 2 聚焦 **AIDD（蛋白-小分子复合物、蛋白设计/突变复核、虚拟筛选与候选评估）** 四大高频专业 Artifact 加一个多视图组合容器：

1. **3D 分子结构与复合物（`structure` + `measurement` + `annotation`）**：任意合规实验 PDB/mmCIF 与 AlphaFold/Boltz/Chai 预测结构、非共价相互作用（氢键/盐桥/疏水/π 堆积）、语义图层栈、pLDDT 着色、完整几何测量、4K 论文级出图与通用 MVS。
2. **2D 化学与小分子化合物集（`chemical` + `mapping`）**：SMILES/Molfile/SDF 化合物集浏览、2D 分子图、基础理化性质/子结构筛选与原子级 2D–3D 联动；按需启用专业 RDKit 口径与骨架对齐/R-Group SAR。
3. **序列与多序列比对（`sequence` + `mapping`）**：FASTA 与外部 MSA/保守性/突变特征导入、缩放多轨与 Sequence Logo，以及带显式缺口/歧义诊断的 1D–3D 联动。
4. **科学矩阵与外部结果表（`matrix` + `result` + `evidence`）**：新增第 13 种内置类型 **`matrix`** 承载 PAE/接触/距离矩阵热图与单元格语义选区；强化既有 **`result`** 承接 CSV/TSV/JSON 大表分页与证据溯源。
5. **组合研究场景（`scene`）**：在既有 **场景（Scene）** 产物内统一保存多视图资源固定引用、图层、相机、面板布局与状态，实现断网冷重开与一键交接。

**Stage 2 明确非目标**：自研预测/生成模型、通用 Agent Runtime、GPU 算力调度、分子动力学轨迹（MD）、Cryo-EM 电子密度体数据、重型手绘化学编辑器（如 Ketcher）、组学/材料/知识图谱网络（均留待后续阶段按真实需求与基准评估立项）。

### 1.3 版本发布与开源许可决策

- Stage 1 `1.0.0-rc.1` 定位为内部技术基线，不将仅支持 3 个固定样例且缺少真人签收的 RC 强行标为正式 1.0。
- **Stage 2 M11（通过技术回归 + 真实科研人员独立走查签收 + 许可与 SBOM 审计）** 作为首个正式对外公开发行版 **`v1.0`**（M6–M10 期间以 `1.0.0-rc.x` 演进）。
- 第一方源码与发布包目标开源许可确立为 **Apache-2.0**；公开样例与外部科研结果保留原始许可元数据，解除 Stage 1 `export.ts`/`import.ts` 硬编码仅允 `CC0-1.0` 的限制。

---

## 2. 成熟开源项目“直接复用 vs 自研”总策略（[ADR-0008](adr/0008-layered-open-source-reuse-boundary.md)）

经对 `.references/` 8 个参考仓与 `molstar@5.14.0` 的源码实测（详见 [stage2-reuse-audit.md](research/stage2-reuse-audit.md)），Stage 2 严守**「科学引擎深度复用、权威语义与 UI SDK/Agent 交互层自研掌控」**：

| 能力域 | 直接复用（成熟开源） | 本项目自研掌控 | 明确拒绝/淘汰 |
| :--- | :--- | :--- | :--- |
| **结构解析与核验** | `molstar/lib/mol-io/reader/{cif,pdb,sdf}`（纯 JS 无 DOM，MIT）+ Python **Gemmi** 离线预言机 | `@open-ai4s/identity` 确定性 `objectId`、实例/坐标系、SHA-256 绑定与 fail-closed 拒绝 | 手写 CIF 词法解析器；生产运行时引入 Gemmi WASM |
| **3D 分子视图与出图** | 已装 `molstar@5.14.0` 完整内核（MVS v1.8.1+、9 类非共价相互作用、测量、pLDDT/PAE、`ViewportScreenshotHelper`） | UI SDK 统一轻量交互壳、语义图层管理、Core 锚点 ↔ Loci 桥接、离线本地资产策略与 Agent 对称命令 | 默认暴露 Mol* 原始庞大侧栏；Node 原生 C++ `gl`/`canvas` Headless 渲染 |
| **1D 序列与 MSA** | `@nightingale-elements/*` 1D/MSA/保守性/Logo/特征/折线/变异 Web Components（100% 离线，MIT/ISC） | React 19 轻量包装（含 Worker 清理与 `rowId` 映射）+ 保留 Stage 1 键盘无障碍残基条与 5 类映射缺口诊断 | `rcsb-saguaro-3d`、`nightingale-structure`（托管自有 Mol* + 线上 API）；`rcsb-saguaro`（无真正 MSA + 构建冲突） |
| **2D 化学与化合物集** | **默认轻量**：`openchemlib` v9.x（纯 JS ~350 KB gz、BSD-3-Clause，SDF/SMILES/基础性质/全原子可点击 SVG）；**按需高级药化**：`@rdkit/rdkit` WASM（独立 Worker 懒加载）或外部 Python RDKit | 化合物表格 UI SDK 视图、2D–3D 显式原子映射校验、引擎口径标注与 Worker 生命周期回收 | `smiles-drawer`（缺 SDF/物化性质/原子 ID 且耦合 DOM）；Stage 2 不引重型手绘编辑器 |
| **汇报/看板/长尾页** | Studio 可选伴生集成 **Open Artifacts**（`docs`、`slides`、`data`、`page`） | 固定引用与高清图/证据表投递桥接、从报告回跳分子场景、Core 保持零耦合 | 在 Studio 内重造通用文档/PPT/HTML 自由页编辑器 |

---

## 3. M6–M11 里程碑路线图与门禁

遵循「**数据接入正确性 > 专业交互 > 组合联动 > 平台闭环与扩展**」优先级：

| Milestone | 优先级 | 核心交付 | 依赖 | 交付演示策略 | 拆票状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **M6 通用科研数据接入与基线** | P0 / Blocker | `structure-v2` 通用 mmCIF/PDB 解析与 `archive-v1` 兼容、多版本契约与轻量操作发现、真实 AIDD 公开数据包、许可元数据解耦、修复首次拾取超标与真实性能基线 | Stage 1（`66`） | 自动化报告 + 关键复现录屏 | **已拆票（70–76）** |
| **M7 Molecular Artifact Pro** | P0 | 全面释放 Mol* 5.14：非共价相互作用、语义图层栈、pLDDT 着色、距离/角度/二面角测量与多结构叠合、4K 论文出图与通用 MVS（修 `ASM-*` Bug）、人机对称命令 | M6 | **完整中文配音 Ship 视频** | 待 M6 门禁通过后拆票 |
| **M8 Sequence & Chemistry Artifacts** | P0 | 可独立嵌入的轻量视图包 `@open-ai4s/artifact-views`：Nightingale 序列/MSA/保守性/Logo 视图 + `OpenChemLib` 默认 SDF/SMILES 化合物表与 2D–3D 原子联动 + 按需 `RDKit.js` Worker | M6 | 自动化报告 + 关键复现录屏 | 待 M6 门禁通过后拆票 |
| **M9 Scientific Matrix & Data Artifacts** | P0 | 新增第 13 种类型 `matrix`（PAE/接触/距离矩阵热图与单元格语义锚点）；强化 `result` 支持 CSV/TSV 与大表分页；严格区分来源分类与未知字段 | M6 | 自动化报告 + 关键复现录屏 | 待 M6 门禁通过后拆票 |
| **M10 Composable Workbench & Ecosystem** | P0 | Studio 升级「AIDD 研究首页 + 组合工作台」；多视图双向联动与场景恢复；Studio 伴生集成 Open Artifacts（汇报/PPT/看板/`page`）；CLI + 模块化 Skills + 轻量按需发现 + 多宿主一键安装（含薄层可选 MCP） | M7、M8、M9 | **完整中文配音 Ship 视频** | 待 M7–M9 契约稳定后拆票 |
| **M11 Real Research Validation & v1.0 Release** | P0 / Release | 三类真实 AIDD 案例验证、真实科研人员独立走查签收、全套真实数据 benchmark 与 SDK/CLI/Service/iframe 回归、Apache-2.0 与 SBOM 许可审计、正式发布 `v1.0` | M6–M10 | **完整中文配音 Ship 视频** | 待 M10 前拆票 |

> **滚动拆票原则**：M6 是所有后续视图与基准的底座。当前先冻结并发布 M6 的 7 张票（`70`–`75` 为 `ready-for-agent`，`76` 为 `ready-for-human` 科研人员样本校准）。M6 通过门禁 `75` 后，再基于真实冻结的数据契约与性能基线并行拆解 M7、M8、M9 具体交付票，避免 Agent 基于未验证假设盲目开工。
