# Stage 2 · M6 门禁联合复验签核报告与 M7–M9 拆票前置检查清单（#75）

**结论**：**M6 技术门禁 PASS（全部自动化测试、独立 Gemmi 0.7.5 交叉核验、Stage 1 零修改历史兼容、跨入口全链路验收、17 项显式负例拒绝、真实数据集性能基线核对、6 份核心文档逐条复跑与无剪辑关键操作录屏全部绿灯）**，无未决 M6 技术契约阻塞项，正式满足 **M7–M9 并行拆票与开工条件**。

**独立记账声明（不混淆技术门禁与人工走查）**：**`#76`（`76-m6-researcher-intake`，状态 `ready-for-human` / `open` / `unassigned`）尚未完成（`human recruitment pending`，外部真实科研人员访谈与试用样本收集为 0）**。依据 [Stage 2 规划](../stage2-plan.md) §3 与 [票据 #76](../project/issues/76-m6-researcher-intake.md) 约定，`#76` 不阻塞 M6 技术门禁与 M7–M9 技术拆票，但须独立持续推进以校准 M7/M8 优先级，并作为 M11 正式公开 `v1.0` 发行前的强制人工签收前置项。

---

## 1. 集成基线与复验环境

### 1.1 M6 已集成提交清单（`main`）

| 票号 | 范围 | 候选提交 SHA | 集成分支合并 SHA | 验收状态 |
| --- | --- | --- | --- | :---: |
| 基线 | Stage 1 `1.0.0-rc.1` 出口 / Stage 2 规划冻结 | `f0ca7e18d1d47ac769833181405e70b438528d7c` / `44bec85a4900e5e69833181405e70b438528d7c` | `44bec85a4900e5e69833181405e70b438528d7c` | 已冻结 |
| **#70** | Stage 2 离线可复核 AIDD 样例清单与 Gemmi 0.7.5 预言机 | `af7c97d6f93fa5e7162f9bfd330cd6c51a89dd7a` | `d9d01e4b0ae8e0df88e31c87f1984fead14de41e` | 已集成 |
| **#71** | `structure-v2` 通用身份解析（纯 JS Mol* Reader）与 Metafile SBOM | `d4069db469b6077f589672782775d0f9878248f1` | `30b649323e0666bd930bf3676f0e7a2e82abf0f8` | 已集成 |
| **#72** | 多版本操作路由、`(kind, schemaVersion)` 演进与精简按需发现 | `a468838c2efc093d0ba7bf486f79c1ff22750701` | `25f4736990eab6a35204131f6f30e71218040a6d` | 已集成 |
| **#73** | 跨入口 `structure-v2` 导入/拾取、通用离线 MVS（`ASM-*`）与许可策略解耦 | `e90b5ea15012d4f0e90153f85a5aa48ed92e526c` | `bb263e0f6e02e04ace0cc66bdd4f3726e2881412` | 已集成 |
| **#74** | M6 真实大中小数据集性能基线与首次拾取 `MarkingPass` 预热修复 | `926e0003f454d56a3ca197debc57f1a26ef578c1` | `78fcaa05ba71ccc9c4aecb89bea9530c75e024fd` | 已集成 |
| **#75** | 本次 M6 门禁联合复验、文档对齐与 M7–M9 拆票准备 | 验证起点 `c6bc3ff9d698c29f1930ff13a629c1aaa966744a`（分支 `dev/75-m6-gate-and-docs`） | 待 PM 合入 | 复验通过 |
| **#76** | 科研人员试用样本校准与痛点基线（`ready-for-human`） | — | pending | **独立追踪（open）** |

### 1.2 复验软硬件环境

| 项目 | 实测版本 / 配置 |
| --- | --- |
| 复验日期与工作树 | 2026-12-24 · `.worktrees/75-m6-gate-and-docs`（基于 `c6bc3ff9d698c29f1930ff13a629c1aaa966744a`） |
| 操作系统与架构 | Windows 11 Home China 10.0.26300（`win32-x64`），i7-12700H / 31.73 GiB RAM / RTX 3070 Ti Laptop GPU |
| Node.js / pnpm / TypeScript | Node `v24.18.0`（内置 `node:sqlite`） · pnpm `11.22.0` · TypeScript `6.0.3` |
| 渲染与解析依赖 | `molstar@5.14.0`（MIT） · `zod@4.6.7`（MIT） · `playwright@1.66.0`（Chromium `160.0.8195.19`） |
| 独立 Python 预言机与 SDK | Python `3.13`（via `uv`） · `gemmi==0.7.5`（离线运行） · `ffprobe`（FFmpeg 9.1） |
| 证据目录（不入 Git） | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\` |

---

## 2. M6 门禁全套联合复验矩阵

在干净安装构建（`pnpm install --frozen-lockfile && pnpm build`，32 s，0 错误）后，逐项执行以下全部门禁套件：

| 序号 | 验证域 | 执行命令 | 实测覆盖范围与关键指标 | 结果 |
| ---: | --- | --- | --- | :---: |
| 1 | 干净安装与全仓构建 | `pnpm install --frozen-lockfile && pnpm build` | 11 个 workspace 项目、esbuild `packages/core/dist/ingest.js`（222.6 KB）、Studio `dist/app.js`（3.6 MB） | **PASS** |
| 2 | Stage 1 + Stage 2 离线样例核验 | `node examples/fixtures/verify.mjs` & `node examples/fixtures/stage2/verify.mjs --verify-benchmark <cache>` | Stage 1 原 3 文件零改动；Stage 2 7 随仓 + 5 负例 + 7 负请求 + 3 真实基准结构（`6VXX`/`5GJQ`/`6QZP`）SHA-256 全部吻合 | **PASS** |
| 3 | Identity 双版本单元测试 | `node --test packages/identity/test/identity.mjs packages/identity/test/structure-v2.mjs` | **14/14** 测试通过（`archive-v1` 零漂移、`structure-v2`、显式跨版本映射、esbuild Metafile SBOM） | **PASS** |
| 4 | Gemmi 0.7.5 独立身份对照（Stage 1 + Stage 2 全量） | `uv run --offline --no-project --with gemmi==0.7.5 python examples/fixtures/reference.py` / `stage2/reference.py --benchmark-dir <cache>` + `compare.mjs` / `compare-stage2.mjs` | Stage 1 **8,608 行 × 2 轮** 100% 匹配；Stage 2 随仓 **21,571 行** + 真实压力集共 **363,253 行** + `7VH8` `ASM-1`/`ASM-2` 100% 匹配 | **PASS** |
| 5 | Contracts 多版本与目录校验 | `pnpm --filter @open-ai4s/contracts test` | 51 项操作 + 12 种产物目录校验、仓库外独立安装编译、多版本共存与 `(kind, schemaVersion)` 演进全通过 | **PASS** |
| 6 | 跨包独立安装与交接套件 | `pnpm test:packages` | `@open-ai4s/core` 与 `@open-ai4s/server` 仓库外隔离安装、Library↔Service 接管、崩溃恢复、严格 `.d.ts` 检查全通过 | **PASS** |
| 7 | Core 全量 21 个测试套件 | `node --test packages/core/test/{versioning,stage2-ingest,store,library,registry,ingest,selection,measurement,annotation,history,jobs,observation,comments,delivery,proposals,decision,mapping,comparison,results,export,import}.mjs` | **56/56** 测试通过（含 `versioning.mjs`、`stage2-ingest.mjs`、Stage 1 只读零改动、许可防篡改、离线导入导出） | **PASS** |
| 8 | TS SDK 独立安装验证 | `pnpm --filter @open-ai4s/sdk test` | 仓库外隔离 TypeScript 编译、SSE 游标 1→2、协议 2 拒绝（0 写入）、四种工作区状态恢复 | **PASS** |
| 9 | CLI 独立安装验证 | `pnpm --filter @open-ai4s/cli test` | 仓库外隔离安装、精简发现、全部 4 种工作区状态、退出码 0/1/2/3/4 全验证 | **PASS** |
| 10 | Python SDK 独立 Wheel 验证 | `node python/sdk/test/installed.mjs` | 独立 `uv` wheel 构建与隔离环境运行 `consumer.py`、精简发现、SSE 续读、协议 2 拒绝、撤权拒绝 | **PASS** |
| 11 | Molecular Viewer 全部套件（Chromium） | `pnpm --filter @open-ai4s/molecular-viewer {test,test:pick,test:scene,test:bridge}` + `node packages/molecular-viewer/test/stage2-viewer.mjs` | 独立安装（5 上下文干净释放）、三粒度拾取、MVS 离线冷重开与 `loadMVSOffline`（`ASM-*` 命中 2,382/1,123 原子，对照 Stage 1 裸 `'2'` 命中 0 原子）、单操作 `7VH8` 未导入对称单体点击阻断、`MarkingPass` 首击与 `setStyle` 后 **0 次**惰性 `linkProgram`/`createFramebuffer` | **PASS** |
| 12 | Studio 全部 6 项浏览器套件（Chromium） | `pnpm --filter @open-ai4s/studio {test,test:sequence,test:chemistry,test:comparison,test:review,test:iframe}` | 工作台主流程、序列联动（p95 16.4 ms）、2D–3D 化学映射、跨结构对照、审阅工作流、iframe 授权隔离与到期回收全通过 | **PASS** |
| 13 | M6 基准原始数据交叉核验 | `node docs/benchmarks/m6/report.mjs --raw-dir docs/benchmarks/m6/raw` | 120 次改前 + 120 次改后 Viewer 加载、600 次点击、20 轮切换强制 GC、60 次无界面 Core 采样全部 0 失败，与 [docs/benchmarks/m6/README.md](../benchmarks/m6/README.md) 逐项吻合 | **PASS** |
| 14 | 端到端跨入口门禁脚本（含录屏） | `node docs/research/m6-gate-replay.mjs --record-dir <scratch> --out <json>` | Part 1 Stage 1 零改动校验 + Part 2 六入口全生命周期（含 `share`/`restricted`/`full` 导出重导入）+ Part 3 **17 项**负例全拒绝 + Part 4 Studio 无剪辑真实录屏 | **PASS** |
| 15 | 6 份 README 命令、代码与链接复跑 | 干净构建逐块提取运行并做 `tsc --strict --noEmit`（日志见 `.scratch/stage2-m6/75/logs/readme-replay.log`） | 103+ 相对链接全部有效；`identity` 与 `contracts` TS 示例编译运行双通过；`cli` 6 条导入 + 精简发现 + 6 条负例退出码全通过；`python/sdk` 示例实连服务通过；Gemmi 对照命令全通过 | **PASS** |

---

## 3. 重点专项核验细目

### 3.1 未改动 Stage 1 历史工作区零变异兼容（`archive-v1`, `user_version = 8`）

通过 [`m6-gate-replay.mjs`](m6-gate-replay.mjs) Part 1 构造精确匹配 Stage 1 `1.0.0-rc.1` 落盘布局（`PRAGMA user_version = 8`，去除所有 Stage 2 可选元数据）的冻结工作区副本，包含 `1HHO-legacy.cif`（`assembly 1` 操作 1 与 2）、`1AKE-legacy.cif`、`HEM 143` 选区、标注、Fe–Fe 距离测量（`34.7253 Å`）及历史裸 `instance_id: "2"` MVS 场景：

- 只读打开前后逐文件比对 `core.sqlite` 及 `assets/sha256/*` 共 **7 个文件**的 SHA-256：
  - `core.sqlite` 打开前：`c0991ab16a709c3553831e7c7d48339a55f916e15b8e47c701f7640c860f0a8d`
  - `core.sqlite` 打开后（经 Core Library + 挂载 HTTP Service + TS SDK 读取）：`c0991ab16a709c3553831e7c7d48339a55f916e15b8e47c701f7640c860f0a8d`（**零字节变更**）
- 同项目共存写入测试（Part 4 及 `stage2-ingest.mjs` AC2）：在同一项目继续导入 `2ZC9.cif`、`7VH8.cif`、`AF-P01116-F1-model_v6.cif`（`structure-v2`）并在 Studio 交互后，历史 `archive-v1` 修订行 SHA-256 仍保持 **100% 字节不变**，且跨版本锚点严格失败（`UNSUPPORTED_VERSION` / `UNRESOLVED_SELECTION`）。

### 3.2 跨入口 Stage 2 真实 AIDD 样例与许可策略全生命周期（Part 2）

在空白工作区跑通 6 大入口（Core Library / HTTP Service / TS SDK / Python SDK / CLI / Chromium Viewer & Studio）：

- **Core Library**：导入 `2ZC9.cif`（2,657 原子，37 插入码残基，26 altLoc，非血红素配体 `22U` 27 原子）与列重排 `2ZC9.reordered.cif`（语义字段 100% 一致，独立字节 `frameId`），导入 `7VH8.cif` `assembly:1/operator:1` 与 `operator:2`，保存 `22U` 固定选区与通用离线 MVS 场景。
- **HTTP Service**：导入 `1E0L.cif` `modelId: "2"`（597 原子，`availableModels: ["1".."10"]`），验证 `GET /v1/operations?detail=summary` 精简载荷。
- **TS SDK**：导入 `1E0L.pdb` `modelId: "2"`（与 `1E0L.cif` model 2 坐标 100% 一致、`label*` 为 `undefined`），验证 `workspace.inspect({ includeOperations: true })`。
- **Python SDK**：导入 `AF-P01116-F1-model_v6.cif`（自动识别 `CC-BY-4.0`、`redistribution: "allowed"`、1,517 原子），验证 `client.operations(pid, detail="summary")`、`client.workspace(pid, include_operations=True)`、`client.describe(...)`，保存 KRAS G12（4 原子）选区与场景。
- **CLI**：导入 `Proprietary-NDA`（`--redistribution restricted`），执行 `workspace inspect --include-operations`、`operation list --summary`（51 操作 **8,901 B** vs 全量 **310,631 B**，缩减 **-97.13%**；默认 49 操作为 **8,492 B** vs **307,039 B**，**-97.23%**）、`operation describe` 与 `selection get` 精确读回 `2ZC9 22U`。
- **冷重开 → 导出 → 离线重导入**：关闭并重开工作区后，全部选区 100% 可解析；含 `CC-BY-4.0` 与 `CC0-1.0` 的 `share` 包成功导出并离线重导入至新工作区；含 `restricted` 结构的 `share` 导出被 `PERMISSION_DENIED` 显式阻断；`full` 迁移包完整保留 `CC-BY-4.0` 与 `restricted` 元数据，且迁入新工作区后 `restricted` 仍被阻断 `share` 外发。

### 3.3 完整显式负例拒绝矩阵（17/17 全部显式拒绝、零静默映射、零半提交）

| 类别 | 负例用例 | `@open-ai4s/identity` 错误码 | `@open-ai4s/core` 错误码 | CLI 退出码 / 行为 | 结果 |
| --- | --- | --- | --- | --- | :---: |
| 清单负例文件 | `pdb-hybrid36-serial.pdb`（>99,999 Hybrid-36） | `UNSUPPORTED_FORMAT` | `UNSUPPORTED_FORMAT` | 退出 `1`（Studio 红条拒收） | **PASS** |
| 清单负例文件 | `pdb-out-of-range-columns.pdb`（列溢出与截断） | `UNSUPPORTED_FORMAT` | `UNSUPPORTED_FORMAT` | 退出 `1` | **PASS** |
| 清单负例文件 | `pdb-malformed-coords.pdb`（NaN/文本/空坐标） | `INVALID_INPUT` | `INVALID_INPUT` | 退出 `2` | **PASS** |
| 清单负例文件 | `cif-missing-coords.cif`（`?`/`.`/`NaN` 坐标） | `INVALID_INPUT` | `INVALID_INPUT` | 退出 `2` | **PASS** |
| 清单负例文件 | `cif-truncated-syntax.cif`（截断与未闭合引号） | `INVALID_INPUT` | `INVALID_INPUT` | 退出 `2`（Studio 红条拒收） | **PASS** |
| 清单负请求 | `undefined-assembly-cif`（`2ZC9` `assemblyId="99"`） | `UNSUPPORTED_ASSEMBLY` | `UNSUPPORTED_ASSEMBLY` | 退出 `1` | **PASS** |
| 清单负请求 | `undefined-operator-cif`（`7VH8` `operatorId="99"`） | `UNSUPPORTED_OPERATOR` | `UNSUPPORTED_ASSEMBLY` | 退出 `1` | **PASS** |
| 清单负请求 | `assembly-on-pdb`（`1E0L.pdb` 请求装配） | `UNSUPPORTED_ASSEMBLY` | `UNSUPPORTED_ASSEMBLY` | 退出 `1` | **PASS** |
| 清单负请求 | `unknown-model-cif`（`1E0L.cif` `modelId="99"`） | `UNSUPPORTED_MODEL` | `INVALID_INPUT` | 退出 `2` | **PASS** |
| 清单负请求 | `unknown-model-pdb`（`1E0L.pdb` `modelId="99"`） | `UNSUPPORTED_MODEL` | `INVALID_INPUT` | 退出 `2` | **PASS** |
| 清单负请求 | `crystal-symmetry-unsupported`（晶体对称扩展） | `UNSUPPORTED_FEATURE` | `UNSUPPORTED_FORMAT` | 退出 `1` | **PASS** |
| 清单负请求 | `archive-v1-stage2-source-mismatch`（`archive-v1` 读 `2ZC9`） | `UNSUPPORTED_SOURCE` | `UNSUPPORTED_FORMAT` | 退出 `1` | **PASS** |
| 边界负例 | `missing-atom-site.cif`（缺失 `_atom_site` 表） | `INVALID_INPUT` | `INVALID_INPUT` | 退出 `2` | **PASS** |
| 边界负例 | `unsupported.sdf`（不支持格式/扩展名） | `UNSUPPORTED_FORMAT` | `UNSUPPORTED_FORMAT` | 退出 `2`（`INVALID_INPUT`） | **PASS** |
| 边界负例 | `ambiguous-operator-omitted`（`7VH8` 多操作缺 `operatorId`） | `AMBIGUOUS_OPERATOR` | `UNSUPPORTED_ASSEMBLY` | 退出 `1` | **PASS** |
| 边界负例 | `ambiguous-altloc-query`（未指定 `altLoc` 查多构象位点） | `AMBIGUOUS_OBJECT` | —（不静默合并 altLoc） | — | **PASS** |
| 边界负例 | `cross-version-anchor-isolation`（`archive-v1` 锚点传 `structure-v2`） | `UNSUPPORTED_VERSION` | `UNRESOLVED_SELECTION` | 退出 `1` | **PASS** |

全部 17 项负例执行完毕后，目标项目产物数保持 `0`、事件游标零递增（零半提交）。另在 Studio / Viewer 中验证单操作导入 `7VH8`（`assembly:1/operator:2`）点击未导入单体 1 触发可见提示 `该对称实例未导入当前项目，无法拾取`（`INSTANCE_MISMATCH`）且 WebGL 高亮像素变化为 `0`。

### 3.4 M6 真实数据集性能基线复核（含诚实未达标项与后续优化）

复跑 `node docs/benchmarks/m6/report.mjs --raw-dir docs/benchmarks/m6/raw` 核对 [docs/benchmarks/m6/README.md](../benchmarks/m6/README.md) 全部原始采样（0 失败，100% 身份核验）：

- **已达标核心指标**：
  - **首次拾取延迟（冷/热 p95，目标 ≤ 50 ms）**：Small (`6VXX`) `166.9 → 5.9 ms` / `5.6 ms`、Medium (`5GJQ`) `317.7 → 10.1 ms` / `7.3 ms`、Large (`6QZP`) `332.0 → 8.6 ms` / `8.7 ms`（较改前下降 **96.5%–97.4%**，全部显著优于 50 ms 目标）。
  - **稳态拾取 p95**：Small `6.0 ms` / Medium `7.2 ms` / Large `7.9 ms`；绘制间隔 p95 `6.5–7.4 ms`（`>33 ms` 卡顿帧 `0/2,103`）。
  - **20 轮真实大中小结构切换强制 GC 堆增长（目标 ≤ 10%）**：**+4.70%**（首 5 轮中位数 `45.81 MiB` → 末 5 轮中位数 `47.97 MiB`），堆外 `ArrayBuffer` 恒定 `76.16 MiB`，40/40 WebGL 上下文干净释放。
  - **精简操作发现载荷**：`operation.list(summary)` `8,492 B` vs `307,039 B`（**-97.23%**，p95 `0.96 ms`）。
- **如实记账的未达标项与权衡（带入 M7/M10 跟进）**：
  1. **Medium (`5GJQ`, 98.5k 原子) 冷启动可拾取 p95**：`3,051.6 ms`（超出 3,000 ms 目标 `+51.6 ms`；热加载 `1,787.3 ms` 达标）；**Large 压力档 (`6QZP`, 219.5k 原子)**：冷 `5,376.6 ms` / 热 `3,247.2 ms`。主因为浏览器主线程对大 mmCIF 执行了双次解析（`@open-ai4s/identity` + Mol* `parseTrajectory`）与大规模 cartoon 网格构建，后续可评估共享 CIF AST 或 Worker 解析。
  2. **无界面 Core `selection.resolve` 大结构延迟**：Small `52.29 ms` / Medium `290.27 ms` / Large `817.34 ms`，因 `packages/core/src/store.ts` `readIndex()` 每次全量读取并 `JSON.parse()` 7–67 MiB 索引 JSON；建议在 M7/M10 增加只读内存 LRU 缓存或按 `objectId` 建 SQLite 索引表。
  3. **显存权衡**：`MarkingPass` 预热将 4 个全屏 FBO 从首次点击提前到 `ready` 时刻提交，点击前冷启动 WDDM 专用显存增加 `+135–145 MiB`，首次点击后稳态显存与改前一致且 20 轮切换零增长。

---

## 4. 无剪辑关键操作复现录屏与关键帧回执

按 Stage 2 策略（M6 留存无剪辑关键操作复现录屏，不制作配音长片），由 `node docs/research/m6-gate-replay.mjs --record-dir D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75` 在真实硬件 WebGL2（Chrome ANGLE D3D11，`1440×900`）单次连续录制完成（二进制文件保存于 `.scratch/`，不提交至 Git）：

| 制品 | 本地绝对路径（不入 Git） | 大小 (bytes) | 时长 (`ffprobe`) | SHA-256 |
| --- | --- | ---: | ---: | --- |
| **无剪辑主录屏** | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\recordings\m6-gate-walkthrough.webm` | `6,239,064` | `26.28 s` | `d85444975bb53b7a0fe911d57c3fa4ff631153eab5889fb645abbbcc8f438ca4` |
| 关键帧 01 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\01-frozen-stage1-archive-v1.png` | `282,469` | — | `13e5e9182bd94875e97227e08835d0650611648ac5c831200b7c71387e73624d` |
| 关键帧 02 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\02-2zc9-22u-picked-and-saved.png` | `291,676` | — | `472d85733214d795ff807344f05b1c715d0ade1d8ebda37af21dd47811ee3b07` |
| 关键帧 03 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\03-cold-reopen-2zc9-restored.png` | `329,351` | — | `a6ef5da8f32937cabda59806e61294263b50377e85ea5159710397ddb41ea1a5` |
| 关键帧 04 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\04-7vh8-unimported-mate-rejected.png` | `231,312` | — | `80350b45aa53185dec80efec0775ebc9d89f4d8801f7ffb7b3dd86d2da879bda` |
| 关键帧 05 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\05-af-kras-cc-by-4.0.png` | `118,488` | — | `f9194e8dfd63008d21a6998e3cbc9299d437c5a3e48f512906a75798226877c7` |
| 关键帧 06 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\06-malformed-cif-rejected.png` | `123,157` | — | `a0382054dafa9219ea7ddd664c86d2451a5ae0e6295b19f5f6cb531d6170dee0` |
| 关键帧 07 | `D:\Projects\ai4s\open-ai4s-studio\.scratch\stage2-m6\75\screenshots\07-hybrid36-pdb-rejected.png` | `121,990` | — | `259c00eddc2405d67ed9fe9504389c8565434d88c46324bb93ff1d68a8a6a00e` |

### 录屏时间轴（连续无剪辑单镜）

| 时间点 | 步骤 | 画面实测可见证据 |
| ---: | --- | --- |
| `00:05.26` | 打开冻结 Stage 1 场景 | `Frozen Stage 1 Scene` 恢复 `1HHO-legacy.cif · 1`、`HEM 143`（43 原子位置）、历史标注及展开的 `archive-v1 · model 1` 来源元数据 |
| `00:09.30` | 上传 `2ZC9.cif` 并 3D 画布拾取 | 通用识别非血红素配体 `22U 1501`；清除选区后在 WebGL 画布真实鼠标点击拾取 5 原子残基（`origin = viewer`） |
| `00:11.14` | 保存 `22U` 选区、标注与场景 | 保存选区 `2ZC9 配体 22U`（27 位置）、标注 `Thrombin 抑制剂 22U 实测拾取` 及通用离线 MVS 场景 `2ZC9 抑制剂 22U 场景 · v1` |
| `00:14.55` | 冷重启 Studio 恢复场景 | 关闭并重建 Studio 服务进程后重开 `2ZC9 抑制剂 22U 场景`，精确恢复视角、`22U 1501` 选区与标注 |
| `00:18.27` | `7VH8` 多操作装配与越界单体拒绝 | 切换 `7VH8-dimer.cif · 2`（仅导入 `assembly:1/operator:2`，配体 `4WI 401` 35 位置）；点击未导入单体 1 弹出顶部提示条 **“该对称实例未导入当前项目，无法拾取”**（`INSTANCE_MISMATCH`） |
| `00:21.15` | `AF-P01116-F1` 预测结构与 `CC-BY-4.0` | 加载 AlphaFold DB v6 KRAS，右侧显示 `AlphaFold DB · AF-P01116-F1-model_v6.cif · v1 · CC-BY-4.0` 与 `structure-v2 · model 1`，画布真实点击拾取 `ARG 167`（11 位置） |
| `00:22.64` | 畸形截断 mmCIF 显式拒绝 | 上传 `cif-truncated-syntax.cif`，弹出顶部告警 **“输入无效，请检查文件或字段”**（`INVALID_INPUT`） |
| `00:24.63` | Hybrid-36 越界 PDB 显式拒绝 | 上传 `pdb-hybrid36-serial.pdb`，弹出顶部告警 **“不支持此文件格式”**（`UNSUPPORTED_FORMAT`） |

---

## 5. 冻结的 M6 契约与能力清单（供 M7 / M8 / M9 消费）

1. **`@open-ai4s/identity`（冻结双版本身份契约）**：
   - 常量与入口：`ARCHIVE_V1`、`STRUCTURE_V2`、`SUPPORTED_PARSER_VERSIONS`、`IDENTITY_ERROR_CODES`（17 项）、`loadStructure`、`mapStructureIdentity`、`mapAnchorVersion`。
   - `StructureMetadata` 稳定字段：`entryId`、`format`、`availableModels`、`availableAssemblies`（含 4×4 行主序矩阵与 `mvsInstanceId: 'ASM-*'`）、`selectedOperator`、`hasExperimentalRefine`、`dataUsage`（`_pdbx_data_usage` 许可记录）。
   - `structure-v2` 已打入 `@open-ai4s/core/dist/ingest.js`（222.6 KB）与浏览器 Viewer ESM，SBOM 由 esbuild metafile 精确生成。
2. **`@open-ai4s/contracts`（冻结多版本与精简发现契约）**：
   - 51 项 `1.0.0` 操作、12 种内置产物（`schemaVersion: 1`, `preserve-v1`）、14 个公开 `errorCode`。
   - **M7/M8/M9 扩展锚点**：使用 `defineOperation` 注册 `2.0.0` 操作或新操作 ID；使用 `createArtifactSchemaRegistry` / `artifactSchemas.extend()` + `versionedEnvelope(v)` + `SchemaReadAdapter` 演进既有类型（如 M7 `scene` 图层扩展、M8 `sequence`/`chemical` 升级）或新增第 13 种内置类型（M9 `matrix`），无须破坏 `user_version = 8` 历史数据。
   - **精简发现契约**：`workspace.inspect({ projectId?, includeOperations: true })`、`operation.list({ projectId?, detail: 'summary' | 'full' })`、`operation.describe({ projectId?, id, version? })` 已在 Library / HTTP / TS SDK / Python SDK / CLI / Studio iframe 代理全入口对齐。
3. **`@open-ai4s/core` / `@open-ai4s/server` / SDK / CLI（冻结接入与许可契约）**：
   - `structure.import` 默认 `structure-v2`，支持 `modelId`、`assemblyId`、`operatorId`、`parserVersion`、`symmetryExpansion`、`source`、`license`、`redistribution`（`'allowed' | 'restricted'`）、`attribution`；自动识别 `_pdbx_data_usage` 许可。
   - `project.export` / `project.import` 强制执行 `redistribution` 阻断与 manifest/asset 许可防篡改校验，同时兼容无资产许可字段的 Stage 1 旧包。
4. **`@open-ai4s/molecular-viewer` 与冻结性能门禁预算**：
   - 支持任意 `structure-v2` 与 `archive-v1` 结构、通用 `loadMVSOffline`（`ASM-*` + `model_index` + 本地资产隔离防外链）、单操作未导入实例点击拦截、`MarkingPass` 首击零惰性编译预热。
   - M7–M11 性能回归门禁直接沿用 [docs/benchmarks/m6/README.md](../benchmarks/m6/README.md) §7.2 冻结阈值（首次/稳态拾取三档均 ≤ 50 ms，20 轮切换强制 GC 堆增长 ≤ 10%，精简发现 ≤ 12 KiB）。
5. **诚实记录的 M6 未覆盖/延后边界**：
   - 晶体对称扩展、BinaryCIF（`.bcif`）、PDB >99,999 原子 / Hybrid-36 / 生物装配不在 M6 支持范围内并显式拒绝；
   - 公开 2D 化合物集（SDF/SMILES）与多序列比对（FASTA/MSA）样例随 M8 票据补齐；`matrix` 类型随 M9 票据引入；Open Artifacts 可选伴生集成随 M10 票据接入；第一方包许可当前仍为 `UNLICENSED`，将在 M11 完成 Apache-2.0 与 SBOM 审计。

---

## 6. M7–M9 拆票前置检查清单

### 6.1 M6 技术门禁就绪检查（全部满足，0 阻塞）

- [x] **离线可复核真实 AIDD 样例与压力负载就绪（#70）**：7 随仓 + 5 负例 + 7 负请求 + 3 真实基准结构与 Gemmi 0.7.5 预言机全离线复验通过。
- [x] **通用结构身份 `structure-v2` 与历史兼容冻结（#71）**：363,253 行 Gemmi 100% 一致，17 项错误码与显式跨版本映射冻结，Node/浏览器零 DOM 与 Metafile SBOM 核验通过。
- [x] **多版本契约、Schema 演进与精简按需发现冻结（#72）**：多版本 `(id, version)` 调度、`(kind, schemaVersion)` 演进注册表与 `-97.2%` 精简发现已在全部 6 入口一致落地，可供 M7（场景图层/相互作用/测量）、M8（序列/MSA/化学升级）与 M9（新增 `matrix` 类型）直接复用。
- [x] **全链路通用接入、离线 MVS 与许可策略解耦冻结（#73）**：Stage 1 历史工作区只读零改动（SHA-256 逐字节一致），通用 `ASM-*` 离线 MVS 与 `CC-BY-4.0`/`restricted` 导出导入策略全部通过。
- [x] **真实数据集性能基线与首次拾取瓶颈修复冻结（#74）**：三档冷首次拾取降至 `5.9–10.1 ms`（≤ 50 ms），20 轮切换堆增长 `+4.70%`（≤ 10%），未达标项与后续优化项（`selection.resolve` 索引缓存、大结构双次解析）均已透明建档。
- [x] **开发者与 Agent 文档 100% 源码及干净构建核验（#75）**：`packages/identity/README.md`、`packages/contracts/README.md`、`apps/cli/README.md`、`python/sdk/README.md`、`README.md`、`README.zh-CN.md` 全部与实测代码边界一致并逐条复跑通过。
- [x] **无剪辑关键操作复现录屏与自动化验收脚本沉淀（#75）**：可重放脚本 [`docs/research/m6-gate-replay.mjs`](m6-gate-replay.mjs) 与 `.scratch/stage2-m6/75/recordings/m6-gate-walkthrough.webm` 完备留档。

### 6.2 独立人工校准轨道（`#76`，与技术门禁分离记账）

- [ ] **`#76` 科研人员试用样本校准与痛点基线（`ready-for-human` / `open` / `unassigned`）**：当前状态为 **`human recruitment pending`**（真实科研人员参与数 `0`）。
  - **对 M7–M9 拆票的影响**：**不阻塞** PM 基于已冻结 M6 技术契约发布 M7、M8、M9 交付票；待 `#76` 收集到真人反馈后，按增量微调 M7/M8 字段优先级与默认视图细节。
  - **对 M11 `v1.0` 正式发行的影响**：**强阻塞**；M11 正式公开 `v1.0` 发布前必须由真实科研人员完成独立走查签收，严禁以自动化测试替代真人验收。

---

## 7. 复核人一键复跑清单

在干净工作树根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm build
node examples/fixtures/verify.mjs
node examples/fixtures/stage2/verify.mjs
pnpm --filter @open-ai4s/identity test
pnpm --filter @open-ai4s/contracts test
pnpm test:packages
node --test packages/core/test/versioning.mjs packages/core/test/stage2-ingest.mjs
pnpm --filter @open-ai4s/sdk test
pnpm --filter @open-ai4s/cli test
node python/sdk/test/installed.mjs
pnpm --filter @open-ai4s/molecular-viewer test:pick
pnpm --filter @open-ai4s/molecular-viewer test:scene
pnpm --filter @open-ai4s/molecular-viewer test:bridge
node packages/molecular-viewer/test/stage2-viewer.mjs
pnpm --filter @open-ai4s/studio test
node docs/benchmarks/m6/report.mjs --raw-dir docs/benchmarks/m6/raw
node docs/research/m6-gate-replay.mjs
```
