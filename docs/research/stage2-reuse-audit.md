# Stage 2 开源项目“直接复用 vs 自己开发”源码调研报告

**调研日期**：2026-12-24 · **仓库基线**：`f0ca7e18d1d47ac769833181405e70b438528d7c`（`1.0.0-rc.1`）  
**调研范围**：本机已安装的 `molstar@5.14.0`、`.references/` 浅克隆的 8 个 AIDD / 生物信息参考仓、以及跨仓对照的 `open-artifact`（`95e061f`）与 `medical-spatial`。结论直接支撑 [ADR-0007](../adr/0007-core-studio-and-open-artifacts-boundary.md) 与 [ADR-0008](../adr/0008-layered-open-source-reuse-boundary.md)。

## 1. 参考源码基线清单

`.references/` 已加入 `.gitignore`，仅用于本地源码精读与设计对照；运行时依赖一律以工作区 `package.json` 与 `pnpm-lock.yaml` 为准。

| 本地目录 / 依赖 | 上游仓库与实测版本 | 许可 | 核心结论 |
| :--- | :--- | :--- | :--- |
| `node_modules/molstar` | `molstar@5.14.0`（已安装） | MIT | **深度复用内核**（含纯 JS `mol-io/reader`、MVS、相互作用、测量、pLDDT/PAE、高清截图）；不采用 Node 原生 `gl`/`canvas` Headless 渲染 |
| `.references/mol-view-spec` | `molstar/mol-view-spec` @ `45c11f9`（v1.8.1+） | MIT | **以 Mol* 5.14 内置 MVS 运行时为准**；不另引 Deno/JSR 包；修正 Stage 1 `instance_id` 兼容 Bug |
| `.references/levin-harness` | `levinthal/levin-harness` @ `951406b` | 专有商业（仅非商用预览） | **严格 Clean-Room 需求借鉴**：零代码、零 Schema、零文案/素材复制，仅参考 AIDD 多结构图层、上下文交接与门禁审阅范式 |
| `.references/openchemlib-js` | `cheminfo/openchemlib-js` @ `bed6742`（v9.26.0） | BSD-3-Clause | **采用为默认轻量 2D 化学引擎**（纯 JS ~350 KB gz、零 WASM、SDF/SMILES、基础物化性质、全原子可点击 SVG） |
| `.references/rdkit-js` | `rdkit/rdkit-js` @ `2c0f400` + npm `@rdkit/rdkit@2026.9.3` | BSD-3-Clause | **采用为按需懒加载高级药化引擎**（7.49 MB WASM、独立 Web Worker，用于 Python RDKit 同口径对齐、骨架对齐、R-Group 分解） |
| `.references/smilesDrawer` | `reymond-group/smilesDrawer` @ `bfda73a`（v2.4.2） | MIT | **淘汰**：仅支持 SMILES，无 SDF/Molfile、无物化性质、无 SVG 原子 ID，且强耦合 DOM 无法跑 Web Worker |
| `.references/nightingale` | `ebi-webcomponents/nightingale` @ `81ee26d` | MIT / ISC | **选择性复用 1D/MSA 组件**（100% 离线，Canvas 分片 MSA + 保守性 + Logo + 特征/折线/变异轨）；**拒绝** `nightingale-structure` |
| `.references/rcsb-saguaro` | `rcsb/rcsb-saguaro` @ `2fe6363`（v3.3.0） | MIT | **淘汰**：无真正 MSA/保守性引擎，重度依赖 SCSS Modules / SVGR / 嵌套 React root，与 esbuild 冲突 |
| `.references/rcsb-saguaro-3d` | `rcsb/rcsb-saguaro-3d` @ `d9faef7`（v5.0.0） | MIT | **拒绝**：强行创建并托管自有 `@rcsb/rcsb-molstar` 实例且绑定 RCSB 线上 API，直接破坏 Core 单一权威状态 |
| `medical-spatial/.references/open-artifact` | `openartifactsai/open-artifacts` @ `95e061f` | Apache-2.0 | **Studio 伴生集成**（通过 `harness-kit`/本地 daemon 补齐 `docs`/`slides`/`data`/`page`），**Core 保持零依赖** |

---

## 2. 3D 分子、结构解析与 MolViewSpec（M6 & M7）

### 2.1 结构解析：直接复用 Mol* 纯 JS 读取器 + 自研身份层 + Gemmi 离线校验
- **实测结果**：在纯 Node.js 24（无 DOM/浏览器全局对象）下验证，`molstar/lib/mol-io/reader/cif/text/parser.js`（23.3 KB JS，含完整 mmCIF schema 合计 322.5 KB）、`mol-io/reader/pdb`（0.8 KB）与 `mol-io/reader/sdf`（7.9 KB）可直接解析任意合规 mmCIF、BinaryCIF、PDB/PDBQT/PQR 与 SDF。
- **取舍**：不在 `@open-ai4s/identity` 从零手写 CIF 词法/loop 解析器，也不引入带 C++/WASM 体积与 MPL/LGPL 分发顾虑的 Gemmi 运行时依赖。复用 MIT 许可的 Mol* 纯 JS 读取器提取原始字段，上层仍由 `@open-ai4s/identity` 掌控确定性 `objectId`、SHA-256 来源绑定、`instanceId`、`frameId` 与 fail-closed 拒绝策略；Python **Gemmi** 继续承担离线/CI 独立交叉验证预言机。

### 2.2 Mol* 5.14 已内置但 Stage 1 未启用的五大高价值模块
Stage 1 的 [packages/molecular-viewer/renderer.ts](../../packages/molecular-viewer/renderer.ts) 仅暴露了 `cartoon` / `spacefill`、单一颜色与基础拾取。本机已安装的 `molstar@5.14.0` 免费自带以下生产级能力（零新增外部包）：

1. **完整 MVS v1.8.1+ 引擎**（`extensions/mvs/`）：支持多结构、组件与 MolQL/PyMOL 选择器、图层透明度/裁剪、标注、3D 几何原语（距离/角度）、多快照与自包含 MVSX。需显式向 `spec.behaviors` 注册 `MolViewSpec`（不在 `DefaultPluginSpec` 中），并参照 `loadMVSX` 在 `plugin.managers.asset` 预注册本地工作区字节，彻底阻断未授权外链。
   - **已发现的 Stage 1 兼容 Bug**：[packages/contracts/src/mvs.ts](../../packages/contracts/src/mvs.ts) 与 [packages/molecular-viewer/mvs.ts](../../packages/molecular-viewer/mvs.ts) 写出 `instance_id: '1' | '2'`，而标准 MVS 与 Mol* 5.14（`SymmetryOperator.getAssemblyOperatorName`）要求 `'ASM-1'` / `'ASM-2'`。因 Stage 1 未真实走 `loadMVS` 载入，该问题被掩盖，须在 M6/M7 修正。
2. **非共价相互作用**（`mol-model-props/computed/interactions/` + `extensions/interactions/`，16.4 KB）：支持氢键、弱氢键、盐桥、疏水、π-堆积、阳离子-π、卤键、金属配位与水桥；`computeContacts` 可编程输出配体-受体/结合界面接触清单供 Agent 消费；`CustomInteractions` 支持导入外部工具（如 PLIP/ProLIF）结果。须记录 Mol* 5.14 算法版本与加氢前提。
3. **3D 几何测量管理**（`mol-plugin-state/manager/structure/measurement`）：已随 `DefaultPluginSpec` 实例化，支持跨结构距离、角度、二面角、平面与标签。Core 保持数值、单位与锚点的权威事实源，Viewer 仅负责锚点 ↔ Loci 映射与呈现。
4. **AlphaFold / Boltz / Chai 质量评估**（`extensions/model-archive/quality-assessment/`）：内置 `plddt-confidence` 四段配色（自动回退 `B_iso_or_equiv`）与交互式 PAE 热图（`MAPairwiseScorePlot`）。需显式注册 `MAQualityAssessment` 行为，并补 ~30 行轻量适配器兼容 AF3/Boltz/Chai PAE JSON 格式及 `[0, 1]`/`[0, 100]` pLDDT 量纲归一化。
5. **论文级高清截图**（`mol-plugin/util/viewport-screenshot`）：替代 Stage 1 原始 `canvas.toDataURL`，原生支持 `hd` / `full-hd` / `ultra-hd` / `8k-ultra-hd` / 自定义分辨率、透明背景、方向坐标轴、自动裁边与路径追踪光照（`illumination`）。

**明确不采用**：`HeadlessPluginContext`（依赖原生 C++ `gl` / `canvas`，Windows/ARM 构建与 WebGL1 限制风险高；若后续确需无界面出图，复用已装的 Playwright Chromium）。

### 2.3 Levin Harness Clean-Room 需求洞察
仅从公开说明与示例工作流提取科研用户预期（零代码/Schema/界面复制）：
- 多结构并排与叠合对比（如设计骨架与独立预测结果叠合 + pLDDT 着色 + 差异化图层透明度）；
- 面向 Agent 的结构化分子上下文交接（含链/残基/配体计数、活跃选区与相互作用摘要），且 Agent 修改视觉参数后能展示可回滚的前后摘要；
- 明确区分设计模型置信度、独立预测结果与实验验证，保留失败记录与人工门禁。

---

## 3. 2D 化学与小分子化合物集（M8）

### 3.1 Stage 1 缺口核查
[apps/studio/src/chemistry.jsx](../../apps/studio/src/chemistry.jsx) 目前仅在固定 `264×188` 视图内用直线 `<line>` 与圆形按钮绘制人工给定的 5 个 HEM 节点坐标，无键级、无立体化学、无布局；[packages/core/src/mapping.ts](../../packages/core/src/mapping.ts) 仅收 ≤512 KiB 的定制 JSON，无法导入 SMILES / Molfile / SDF；[apps/studio/src/structure.js](../../apps/studio/src/structure.js) 硬编码 `authCompId === 'HEM'` 识别配体。

### 3.2 三大候选开源库实测对比

| 维度 | `openchemlib` v9.26.0 | `@rdkit/rdkit` 2026.9.3 | `smiles-drawer` v2.4.2 |
| :--- | :--- | :--- | :--- |
| **许可** | BSD-3-Clause | BSD-3-Clause | MIT |
| **运行时与体积** | 纯 JS，**~330–380 KB gz**，零 WASM，标准 GC（无泄漏风险）；外部 `resources.json` 非必需 | **~7.49 MB WASM** + 106 KB JS（>2× 现有 Studio 总包），需手工 `.delete()` / `[Symbol.dispose]` 释放 | 纯 JS，58 KB gz |
| **Worker / Node 无头运行** | 完整支持（`toSVG` 零 DOM） | 完整支持（需注意 `esbuild` 对 CJS/Node 分支与 `.wasm` 静态路由的适配） | **不支持**（`SvgDrawer` 强依赖 `document`） |
| **格式覆盖** | SMILES、SMARTS、V2000/V3000 Molfile、**多记录 SDF**、RXN、保留 3D 坐标 | SMILES、CXSMILES、SMARTS、V2000/V3000 Molfile、InChI/InChIKey（多记录 SDF 需 JS 拆分） | 仅 SMILES（无 Molfile/SDF） |
| **原子级 2D–3D 联动** | **开箱即用**：`fromMolfileWithAtomMap` 防氢重排 + `SVGDepictor` 为**每个原子**生成 `<circle id="...:Atom:idx" data-atom-map-no>`，支持零重绘 CSS 高亮 + `SSSearcher` 同构验证 | **高保真**：`returnDrawCoords: true` 返回全部原子（含隐式碳）像素坐标用于叠加交互层（须配 `removeHs: false` 与 `addChiralHs: false` 防索引偏移） | **不可用**：无原子 ID/热区，手性氢插入与 `compactDrawing` 破坏索引映射 |
| **物化性质与 SAR** | MW、Actelion cLogP、logS、TPSA、HBD/HBA、旋转键、芳香环、512 位指纹相似度、子结构、MCS | **43 项 C++ RDKit 标准描述符**（与 Python RDKit 100% 一致）、`SubstructLibrary`、骨架对齐（`generate_aligned_coords`）、**R-Group 分解**、MMPA、6 类指纹（QED/PAINS 需薄层 TS 补齐） | 几乎无（无 MW/cLogP/TPSA/HBD/HBA） |

### 3.3 分层选型结论
- **默认开箱引擎**：**`openchemlib`**（纯 JS、Web Worker 友好、零 WASM 启动延迟），覆盖数百化合物的 SDF/SMILES 表格浏览、基础物化性质、子结构过滤与原子级 2D–3D 联动。
- **按需专业药化引擎**：**`@rdkit/rdkit` WASM**（独立 Web Worker 懒加载并在切换项目/关闭面板时终止回收）或外部 Python RDKit，用于严格 Python RDKit 口径对齐、骨架对齐系列对比、R-Group 分解与高级 SAR。
- **科学严谨性约束**：界面与产物元数据必须显式标明计算引擎名称与版本（如 `openchemlib@9.x` 与 `rdkit@2026.x` 的 cLogP/HBA 口径差异不得混淆）。

---

## 4. 1D 序列、MSA 与 1D–3D 联动（M8 & M10）

### 4.1 候选库实测对比
- **`@nightingale-elements/*`（采用，排除 `nightingale-structure`）**：EMBL-EBI 维护，MIT/ISC，Lit 3 Web Components + D3 v7。全仓扫描确认所有 1D/MSA 组件 **100% 离线零外网请求**，源码精简（`nightingale-msa` 62.7 KB，Canvas 分片 + 26 种配色；含 `conservation-track`、`logo-track`、`track-canvas`、`linegraph-track`、`variation-canvas`、`navigation`、`manager`）。
  - **已确认的 5 个封装注意事项**（用 ~100 行 React 19 包装器一次性解决）：① 包声明 `"sideEffects": false`，须在代码引用类构造器防 `esbuild` 误裁剪；② 自定义事件（`change` / `onResidueClick`）通过 `ref.addEventListener` 绑定；③ `nightingale-msa` 须等待 `el.updateComplete` 后再赋 `.data`；④ `nightingale-msa` 构造的 Blob Worker 卸载时未自动清理，包装器必须在 unmount 调用 `el.worker?.terminate()`；⑤ Core 的非连续/插入码 `rowId` 与 Nightingale 1..N 密集坐标通过显式映射表双向转换。
- **`nightingale-structure`（拒绝）**：打包了 4.27 MB 独立的 `pdbe-molstar`，且请求 EBI AlphaFold API。
- **`@rcsb/rcsb-saguaro`（拒绝）**：无真正的 Canvas MSA/保守性/Logo 引擎，依赖 SCSS Modules + SVGR + 嵌套 `createRoot()`，与现有 `esbuild` 体系不兼容。
- **`@rcsb/rcsb-saguaro-3d`（拒绝）**：强行创建自有 `@rcsb/rcsb-molstar` 实例并绑定 RCSB 线上 API，直接违背 Core 单一权威状态与本地优先原则。

### 4.2 联动架构
保留 Stage 1 [apps/studio/src/sequence.jsx](../../apps/studio/src/sequence.jsx) 的键盘无障碍残基条与 5 种映射缺口原因提示（`no-pair`、`unknown-object`、`duplicate-row`、`multiple-pairs`、`reverse-collision`），叠加 Nightingale 多轨/MSA 视图，所有 1D ↔ 3D ↔ 2D ↔ 矩阵联动继续经由 Core `selection.resolve` 与固定 `mapping`/`comparison` 产物统一路由。

---

## 5. Core/Studio 分层与 Open Artifacts / Agent 接入

- **Core vs Studio 参照 `medical-spatial`**：Core 提供无界面引擎、SDK、CLI、Skill 与独立可嵌入视图包，供任意第三方宿主使用；Studio 提供独立研究首页（本地文件拖放 + 公开 AIDD 案例包 + 待审提案续看）与组合工作台。
- **Open Artifacts 伴生集成**：通过 `@openartifactsai/harness-kit` / 本地 daemon 作为 Studio 可选能力接入 `docs`/`slides`/`data`/`page`，Core 保持零依赖。
- **Agent 轻量按需发现**：参照 `medical-spatial` 实测数据（全量 103 项操作目录 1.57 MB，精简工作区检查仅 ~3 KB），Stage 2 在 M6 就引入精简可用操作列表 + 按需单操作描述，避免把全量 JSON Schema 一次性灌爆 Agent 上下文。
