<h1 align="center">Open AI4S Studio</h1>

<p align="center">
  <strong>在三维视图里选中一组原子，让脚本和 Agent 找回同一批对象。</strong>
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml"><img src="https://github.com/CaiZongyuan/open-ai4s-studio/actions/workflows/packages.yml/badge.svg?branch=main" alt="Core 包检查"></a>
  <a href="docs/research/m6-gate-signoff.md"><img src="https://img.shields.io/badge/Stage_2-M6_门禁通过-087f72" alt="Stage 2 M6 门禁通过"></a>
  <a href="tools/release/suite/README.md"><img src="https://img.shields.io/badge/RC-1.0.0--rc.1-5558e8" alt="1.0.0-rc.1"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-24.18%2B-087f72?logo=nodedotjs&logoColor=white" alt="Node.js 24.18+"></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#架构与开源复用边界">架构边界</a> ·
  <a href="#stage-2-m6-真实数据集性能基线">M6 基准</a> ·
  <a href="#开发者指南">开发者指南</a> ·
  <a href="#版本状态与路线图">进展与路线图</a>
</p>

[![工作台左侧选中 HEM 143，中央展示 1HHO 三维结构，右侧检查器显示 43 个原子位置，下方为序列轨道](docs/references/workbench.png)](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866)

Open AI4S Studio 是面向 AI4S（以 AIDD 为首发垂直领域）的 Agent-native 科研产物内核与本地分子工作台。你可以导入任意真实实验或预测结构，在三维视图、脚本或 Agent 中精确指向同一批原子与对象，保存选区、标注、测量与证据，并在不丢失修订与实例身份的前提下跨工具交接和冷重开。

## 快速开始

准备 **Node.js 24.x（至少 24.18）**、**pnpm 11.22.0** 和支持 WebGL2 的浏览器。

```sh
git clone https://github.com/CaiZongyuan/open-ai4s-studio.git
cd open-ai4s-studio
pnpm install --frozen-lockfile
pnpm --filter @open-ai4s/studio... --filter @open-ai4s/cli... build
node apps/studio/server.mjs ../ai4s-demo
```

打开终端打印的本地地址。工作区保存在仓库同级的 `../ai4s-demo` 目录。下次启动时使用同一路径即可继续之前的项目。

### 导入任意真实结构，或用随附示例体验跨入口交接

- **导入真实 AIDD 结构**：点击顶部 **导入** 按钮上传本地 `.cif` / `.mmcif` / `.pdb` 文件（也可直接使用仓库随附的 Stage 2 公开案例 `examples/fixtures/stage2/data/`，如凝血酶复合物 `2ZC9.cif`、新冠主蛋白酶二聚体 `7VH8.cif`、10 模型 NMR `1E0L.cif` / `1E0L.pdb` 或 AlphaFold DB v6 预测结构 `AF-P01116-F1-model_v6.cif`）。默认 `structure-v2` 通用识别非血红素配体、插入码、替代构象、多模型、生物装配与内嵌许可元数据。
- **或复验 1HHO 跨入口交接**：
  1. 点击 **载入 1HHO 示例**，在左侧第一个结构实例下选择 **HEM 143**（右侧检查器显示 **43** 个原子位置）。
  2. 点击 **保存选区**，命名为 `heme-A` 并提交。
  3. 按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索 `heme-A`，按 <kbd>Enter</kbd> 打开，点击 **复制产物引用**。
  4. 改选 **HEM 147**，另开终端进入仓库根目录，先用精简操作发现检查工作区，再按复制的固定引用读回原选区：

```sh
node apps/cli/dist/main.js workspace inspect --workspace ../ai4s-demo --include-operations --json
node apps/cli/dist/main.js selection get --workspace ../ai4s-demo --project PROJECT_ID --id SELECTION_ID --revision REVISION --json
```

返回的 `output.anchor.objectIds` 仍精确包含最初选中的 43 个位置。详见[跨入口交接示例](apps/studio/handoff/README.md)。

> [!NOTE]
> **结构输入范围与历史兼容**：新导入结构默认使用 **`structure-v2`**，支持任意合规实验 **mmCIF**、**AlphaFold / Boltz / Chai 预测 mmCIF** 与受限标准 **PDB** 子集（覆盖多模型、插入码、替代构象、通用生物装配及显式许可/再分发策略元数据），对畸形/截断、缺坐标、>99,999 原子 / Hybrid-36 PDB、未声明装配/模型及晶体对称扩展一律 fail-closed 显式拒绝。历史 Stage 1 **`archive-v1`** 工作区（`1HHO.cif`、`1HHO.pdb`、`1AKE.cif`，`user_version = 8`）保持零修改只读兼容且绝不静默改写旧 ID。详见[支持与拒绝矩阵](packages/identity/README.md)和[Stage 2 AIDD 公开样例](examples/fixtures/stage2/README.md)。

## 架构与开源复用边界

- **Core 与 Studio 严格解耦（[ADR-0007](docs/adr/0007-core-studio-and-open-artifacts-boundary.md)）**：
  - **Core（主产品 · 独立可嵌入）**：`@open-ai4s/contracts`、`@open-ai4s/identity`、`@open-ai4s/core`、`@open-ai4s/server`、`@open-ai4s/sdk`、`python/sdk`、`@open-ai4s/cli`、`@open-ai4s/molecular-viewer` 与 Skill 对 Studio 及 Open Artifacts **零依赖**。既可作为进程内库嵌入 Node.js，也可作为本地 HTTP 服务运行，同一工作区遵循单写入者锁（[ADR-0003](docs/adr/0003-core-library-and-service.md)）。
  - **Studio（独立科研工作台）**：无外部宿主依赖即可离线启动完成核心结构查看、对照、批注、证据溯源与 Agent 提议审阅；面向科研报告/演示/自定义看板的可选 **Open Artifacts** 伴生集成规划在 Stage 2 M10 接入，不影响 Core 解耦边界。
- **成熟开源分层复用（[ADR-0008](docs/adr/0008-layered-open-source-reuse-boundary.md)）**：
  - 底层科学解析、渲染与独立核验深度复用成熟开源库（`molstar@5.14.0` 纯 JS `mol-io/reader` 与 WebGL2/MVS 渲染核、Python `gemmi==0.7.5` 离线预言机，M8 规划引入 Nightingale / OpenChemLib / 按需 RDKit.js Worker）；权威对象身份、单写入者修订、UI SDK 交互壳与人机对称操作契约由本项目统一掌控。

## Stage 2 M6 真实数据集性能基线

在固定硬件（Windows 11、i7-12700H、RTX 3070 Ti、Chrome ANGLE D3D11、Node 24.18.0）使用 `#70` 锁定的三档真实公开结构（零人工拼接 `4×1AON`，每档 `N = 20`）实测。完整协议、原始 `.jsonl`、单进程/GPU 分项内存与未达标项披露见 [docs/benchmarks/m6/README.md](docs/benchmarks/m6/README.md)：

| 档位（真实结构 / 原子数） | 冷 / 热可拾取 p95 | 冷首次拾取 p95（改前 → 改后） | 稳态拾取 p95 | 20 轮真实切换强制 GC 堆增长 |
| --- | ---: | ---: | ---: | ---: |
| **Small**（`6VXX.cif`，23,694） | 1,652.0 / 1,148.0 ms | 166.9 → **5.9 ms**（-96.5%） | 6.0 ms | **+4.70%**（目标 ≤ 10%，40/40 WebGL 上下文干净释放） |
| **Medium**（`5GJQ.cif`，98,461） | 3,051.6\* / 1,787.3 ms | 317.7 → **10.1 ms**（-96.8%） | 7.2 ms | |
| **Large 压力档**（`6QZP.cif`，219,527） | 5,376.6\* / 3,247.2\* ms | 332.0 → **8.6 ms**（-97.4%） | 7.9 ms | |

- **精简操作发现**：`operation.list({ detail: 'summary' })` 相比全量载荷缩减 **-97.23%**（默认本地 49 项操作：8,492 B vs 307,039 B；含审阅全部 51 项操作：8,901 B vs 310,631 B，-97.13%）。
- \* **如实披露的后续优化项**：Medium 冷加载超出 3,000 ms 目标 +51.6 ms，Large 核糖体压力档（219.5k 原子）因主线程双次 mmCIF 文本解析耗时较长；无界面 Core `selection.resolve` 每次全量读取并反序列化 7–67 MiB 索引 JSON（p95 52.3 / 290.3 / 817.3 ms），已登记至 M7/M10 增加只读内存 LRU 缓存或 SQLite 索引表。

## 工作台功能

| 任务 | 可以核对什么 |
| --- | --- |
| [联动二维图和三维结构](docs/research/m4-chemistry.md) | 在任一视图选择有明确对应关系的位置。遇到缺口或歧义时，检查器会显示原因。 |
| [对照结构](docs/research/m4-compare-view.md) | 并排查看两份修订，从序列轨道定位到三维结构，重新打开已保存的布局。 |
| [追溯结果与证据](docs/research/m4-cases.md) | 按来源筛选或重排结果表，仍能通过原行 ID 核对数值、单位和出处。 |
| [审阅 Agent 提议](docs/research/m3-review-ui.md) | 发问时固定当前选区。具备审阅权限的用户可以核对差异，采纳或拒绝提议。 |

## 开发者指南

| 目标 | 接入文档 |
| --- | --- |
| 了解结构身份与支持边界 | [结构身份（`structure-v2` & `archive-v1`）](packages/identity/README.md) · [Stage 2 AIDD 样例](examples/fixtures/stage2/README.md) · [Stage 1 历史样例](examples/fixtures/README.md) |
| 运行 Core 与多版本契约 | [操作契约与精简发现](packages/contracts/README.md) · [开发者预览](examples/core-preview/README.md) · [HTTP 与事件](docs/research/m1-service.md) |
| 从其他工具读写数据 | [TypeScript SDK](packages/sdk/README.md) · [Python SDK](python/sdk/README.md) · [命令行 CLI](apps/cli/README.md) |
| 嵌入界面 | [分子 Viewer](packages/molecular-viewer/README.md) · [DOM 与 React 示例](apps/embed/README.md) · [Studio iframe](apps/studio/iframe/README.md) |
| 接入 Agent | [安装 Skill](integrations/skills/scientific-artifacts/README.md) · [已验证宿主](docs/research/m5-harnesses.md) |
| 离线迁移项目 | [完整导出与成果分享](docs/research/m5-export.md) · [恢复项目副本](docs/research/m5-import.md) |

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| [apps](apps) · [packages](packages) | 工作台、命令行、服务端和共享库 |
| [python](python) · [integrations](integrations) | Python SDK 和智能体集成 |
| [examples](examples) | Core 示例、[Stage 2 AIDD 样例](examples/fixtures/stage2/README.md)与[Stage 1 样例](examples/fixtures/README.md) |
| [docs](docs) | [Stage 2 规划](docs/stage2-plan.md)、[M6 门禁签核报告](docs/research/m6-gate-signoff.md)、[M6 性能基线](docs/benchmarks/m6/README.md)、[架构决策](docs/adr)与[项目票据](docs/project/breakdown.md) |
| [tools](tools) | [跨包测试](tools/tests/packages)和[发行脚本](tools/release) |

在仓库根目录运行 `pnpm test:packages`。临时文件放在 `.scratch/`，本地构建产物放在 `artifacts/`，Git 会忽略这两个目录。

## Stage 1 六阶段实录

每个 Stage 1 GitHub Issue 均附有实际操作录屏、中文旁白、同步字幕与章节索引（Stage 2 M6 按规划留存自动化验收报告与无剪辑关键操作复现录屏，详见[M6 门禁签核报告](docs/research/m6-gate-signoff.md)；完整配音 Ship 成片将在 M7、M10、M11 交付）。

| 阶段 | 演示内容 | 时长 |
| --- | --- | ---: |
| [M0 · #8](https://github.com/CaiZongyuan/open-ai4s-studio/issues/8#issuecomment-7740142301) | 公开样例、对象身份与渲染基线 | 4:30 |
| [M1 · #24](https://github.com/CaiZongyuan/open-ai4s-studio/issues/24#issuecomment-7746359840) | 安装 Core，在库和服务之间交接工作区 | 5:57 |
| [M2 · #34](https://github.com/CaiZongyuan/open-ai4s-studio/issues/34#issuecomment-7749017866) | 保存选区，关闭工作台后从 CLI 找回 | 8:09 |
| [M3 · #44](https://github.com/CaiZongyuan/open-ai4s-studio/issues/44#issuecomment-7752280950) | 审阅 Agent 提议，处理版本冲突 | 7:30 |
| [M4 · #54](https://github.com/CaiZongyuan/open-ai4s-studio/issues/54#issuecomment-7751296747) | 用三组案例核对映射、证据与 Python 回读 | 7:09 |
| [M5 · #67](https://github.com/CaiZongyuan/open-ai4s-studio/issues/67#issuecomment-7755467337) | 核验发行候选，离线恢复项目 | 8:32 |

## 版本状态与路线图

- **Stage 1（`1.0.0-rc.1`）**：M0–M5 技术基线已合入（`f0ca7e1`）。
- **Stage 2 M6 技术门禁**：**已通过**（`#70`–`#75` 联合复验绿灯，详见 [M6 门禁签核报告](docs/research/m6-gate-signoff.md) 与 [M6 性能基线](docs/benchmarks/m6/README.md)），正式解锁 **M7–M9** 并行拆票。
- **科研人员样本校准（`#76`，`ready-for-human`）**：**待人工执行（open）**，与 M6 技术门禁独立记账，禁止用自动化脚本替代真人反馈与签收。
- **后续阶段**：**M7**（Molecular Artifact Pro）、**M8**（序列/MSA 与 2D 化学 `@open-ai4s/artifact-views`）、**M9**（第 13 种类型 `matrix` 与大表分页 `result`）、**M10**（组合工作台首页、可选 Open Artifacts 伴生集成与多宿主 Skill/CLI）、**M11**（三类真实 AIDD 案例验证、真人独立签收与 Apache-2.0 / SBOM 审计，正式发布 `v1.0`）。当前 `1.0.0-rc.1` 阶段第一方包仍标记为 `UNLICENSED`。[Stage 2 规划](docs/stage2-plan.md) · [PM 入口](docs/plan.md)
