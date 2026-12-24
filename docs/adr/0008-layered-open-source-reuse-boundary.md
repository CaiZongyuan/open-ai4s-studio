# 成熟科学开源引擎分层复用，统一自研语义状态与 Agent 控制面

AIDD 生态已存在功能完备的开源科学软件（如 Mol*、Nightingale、RCSB Saguaro、OpenChemLib、RDKit.js、Gemmi）。若整体套壳多个第三方完整应用，会导致界面割裂、跨视图状态无法同步，且 Agent 无法以同一语义复现人类在第三方复杂面板中的操作；若从零手写科学解析与渲染算法，则工程成本高且易引入科学计算错误。我们确立分层边界：**科学文件解析、底层渲染、专业化学/生物计算与独立核验深度复用成熟开源库；权威对象身份与修订状态、统一 UI SDK 交互壳、跨视图联动与 CLI/Skill 控制面由本项目统一掌控**。

具体选型与边界见[Stage 2 开源复用源码调研](../research/stage2-reuse-audit.md)：

- **3D 分子与结构解析**：在 `@open-ai4s/identity` 复用 `molstar`（MIT）的纯 JS `mol-io/reader` 解析任意合规 mmCIF/PDB（Node 与浏览器零 DOM 同构），叠加本项目确定性锚点与离线 Python **Gemmi** 独立核验；在 `@open-ai4s/molecular-viewer` 深度释放已装 `molstar` 的 MVS、非共价相互作用、测量、pLDDT/PAE 与高清截图能力，但保持 UI SDK 统一交互壳，不默认暴露 Mol* 原生庞大面板，也不引入依赖原生 C++ `gl`/`canvas` 的 Node Headless 渲染器。
- **1D 序列与 MSA**：选择性复用 EMBL-EBI **`@nightingale-elements/*`**（MIT/ISC）纯离线 1D/MSA/保守性/Logo/特征轨 Web Components；明确拒绝 `nightingale-structure`、`rcsb-saguaro-3d`（二者强制托管各自 Mol* 实例并绑定线上 API，破坏 Core 单一权威状态）以及 `rcsb-saguaro`（无真正 MSA 且与 esbuild 构建体系冲突）。
- **2D 化学与小分子化合物集**：采取轻重分层——默认内置纯 JS 的 **`openchemlib`**（BSD-3-Clause，~350 KB gz、零 WASM 启动延迟，原生支持 SMILES/SDF、基础物化性质、子结构筛选与全原子可点击 SVG 锚点），将 **`@rdkit/rdkit` WASM**（BSD-3-Clause，~7.5 MB，独立 Web Worker 懒加载）或外部 Python RDKit 作为按需启用的高级药化引擎（严格 RDKit 口径对齐、骨架对齐、R-Group 分解与高级 SAR）；明确拒绝 `smiles-drawer`（不支持 SDF、无物化性质、无原子交互锚点）与重型手绘编辑器（Stage 2 不做分子手绘）。

## Considered Options

- **直接整包嵌入完整第三方 Viewer（Mol* 完整 UI / `rcsb-saguaro-3d` / Ketcher）**：单点功能虽快，但会引入多套 Mol* 实例与重复状态树，违背轻量、跨视图联动和 Human/Agent 对称操作原则。
- **全量自研解析器、2D 化学布局与相互作用算法**：维护成本不可承受，且容易在化学立体、键级、CIF 词法与生物装配细节上偏离领域标准。
- **仅使用 `@rdkit/rdkit` WASM 作为唯一 2D 化学引擎**：与 Python RDKit 口径一步到位一致，但 7.5 MB WASM 与手动堆内存管理对轻量化合物浏览首屏负担过大；采用轻重分层并在界面显式标注计算引擎与口径来源，同时兼顾轻量体验与专业上限。

## Consequences

- 所有第三方科学库必须通过本项目适配层接入，外部组件不得绕过 Core 自行持有持久化状态或静默修改对象身份。
- 不同计算引擎（如 OpenChemLib 与 RDKit 的 cLogP/HBA 口径、Mol* 相互作用判定算法）必须在产物与结果元数据中显式标注 `engineVersion` 与定义来源，禁止混算或隐式等价。
- 任何新增或替换大型开源依赖须遵循[新功能评估与接入指南](../feature-development.md)，先在 `.references/` 核对源码、许可、包体与卸载回收后再锁定锁文件。
