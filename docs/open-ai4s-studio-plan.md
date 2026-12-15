# Open AI4S Studio

## Agent-native 专业科研 Artifact 基础设施：技术设计与实施计划

**版本** v0.5 Implementation Baseline · 2026-12-15  
**读者** 产品负责人、前后端工程师、计算生物学研究人员、Coding Agent  
**状态** 产品范围、架构与验收基线已确认。首个对外交付为 M1 Core Developer Preview。依赖版本、数据样本、性能基线与具体接口签名按里程碑验证。  
**术语** [科研产物、固定引用与候选修改](../GLOSSARY.md)  
**设计基线** [Medical Spatial v0.8](https://github.com/CaiZongyuan/medical-spatial/blob/main/docs/plan.md)、[Open Artifacts](https://github.com/openartifactsai/open-artifacts)、[Mol*](https://github.com/molstar/molstar)。

---

## 0. 执行摘要

**Open AI4S Studio Core 是主产品。** 研究人员在一个工具中选中并标注对象，另一个工具、脚本或外部 Agent 可以按固定引用读出同一批对象、同一份修订和相关证据。换工具、关闭浏览器或重启服务后，接收方仍能接着工作，省去重选对象和重述上下文的步骤。

Core 以 **Node 进程内库（Core Library）** 和 **本地服务（Core Service）** 两种形式交付。Node 应用可直接打开工作区，浏览器、CLI、TS SDK 和 Python SDK 可连接本地服务。两条路径共用操作注册表、对象定位、修订、权限与存储，每个工作区同时只有一个写入者。两种入口均可在无浏览器、无 LLM、无 Python/R 的环境中独立运行。

首个集成验收使用已有的蛋白质与小分子结构。集成开发者从空白 Node 工程打开工作区，保存选区和标注，关闭后用本地服务接手。另一个客户端按固定引用读回原对象。若仍需手工重选对象或重述编号，交接即失败。

**首个交付目标为 M1 Core Developer Preview。** 实施入口见 §17.1，任务依赖见 §16。§8.2 定义各阶段的操作范围，§15 定义验收方法，附录 A 给出交付清单。

| 验收节点 | 用户完成的任务 | 必备证据 |
| --- | --- | --- |
| M1 · Core Developer Preview | 集成开发者通过 Node 库和本地服务完成保存、重启与交替接管 | `PREVIEW-01`，五个可安装单元、公开操作目录、标准示例、隔离安装与契约报告 |
| M2 · Molecular Viewer + Studio Alpha 1 | Web 保存后，CLI、外部 Agent 和独立宿主读回同一对象 | `HANDOFF-01`，原始文件与修订一致，离线恢复成功 |
| M3 · Agent-native Alpha 2 | 对当前选区提问，Agent 读取快照、回复并提交候选，用户原位审阅 | `AGENT-01`，至少 1 个真实 Harness 通过离线补投与审阅测试 |
| M4 · Scientific Features Beta | 导入外部结果，在结构、序列和证据间联动 | `CASE-01` 与 `PY-01`，三类案例及独立 Python 示例通过 |
| M5 · Core v1.0 | 迁移完整项目或分享选定成果 | `REL-01`，双入口、历史回读、两种导出范围与引用闭包通过 |
| M5 · Studio v1.0 与完整产品 | 嵌入完整编辑器，跨工具复用三个案例 | `REL-04` 验收 Studio，`SUITE-01` 汇总各单元、至少 2 个独立真实 Harness 及性能报告 |

研究人员负责判断证据与解释。计算结果保留来源与局限，用户采纳仅表示同意把该修改纳入项目。

## 1. 背景、用户与产品边界

### 1.1 为什么需要科研 Artifact

现有科学软件并不缺少高水平算法或 Viewer，但科研人员经常需要在结构文件、命令行、Notebook、图形软件、论文与不同模型的结果之间往返。交互信息通常停留在具体软件的临时状态中：一个被选中的残基、一个比较视角、一组标注、一个证据表与某次模型输出之间的联系无法稳定地被其他工具复用。Agent 只能反复读截图、编写一次性转换脚本或模拟 GUI 操作。

通用 Agent 已具备代码执行、文献理解与工具选择能力。真正需要建设的是一套专业交互与科学对象的基础设施：它无需认识任何特定 LLM，却能够为所有足够强大的 Agent 提供结构化 Observation、精确 Action 和持久化成果。

传统流程：`原始结构/计算结果 → 专用软件查看 → 人工记录 → 另一个工具 → 报告`。

目标流程为 `导入已有成果 → 选中对象 → 交出已保存选区或发问时的快照 → 另一入口复现对象 → 人工核对修改 → 可移植项目`。

### 1.2 用户与角色

| 角色 | 核心任务 | 产品交付 | 责任边界 |
| --- | --- | --- | --- |
| 结构生物学、计算化学研究人员 | 查看、比较结构及解释已有科研结果 | 可编辑分子场景、测量、序列映射、证据记录 | 科学判断、研究结论与是否采纳 |
| 算法/模型开发者 | 输出计算结果，检查模型表现 | 标准导入契约、Python SDK、可复现结果集 | 模型选择、训练、推理及质量评估 |
| Agent 开发者 | 让通用 Harness 操作科研对象 | CLI、TS SDK、Skill、语义操作和评论事件 | Agent 会话、模型调用、上下文及工具授权 |
| 应用开发者 | 将专业能力嵌入已有软件 | 可嵌入 Viewer、编辑器、HTTP API | 宿主身份、项目导航与业务流程 |
| 研究负责人/部署管理员 | 控制数据访问，核查来源与成果 | 本地项目包、记录、权限及验证清单 | 研究合规、数据权利、部署审批 |

首期直接使用者是研究人员与集成开发者。M0 建议观察至少 3 个真实研究任务，记录当前工具间的交接步骤，Alpha 1、Alpha 2 使用相同任务复测。§14.4 给出统计口径。付费主体和实际使用频率仍需调研。

### 1.3 范围与非目标

| P0：v1.0 交付 | P1：验证需求后 | 明确不建设 |
| --- | --- | --- |
| Core Library、Core Service、第一方内置类型、资源/资产/修订、完整项目包与成果分享包、语义选择、场景、评论、历史、统一操作注册 | 跨项目引用，按需评估第三方静态注册与动态插件 | 通用 Agent Harness、多智能体编排、会话系统 |
| Molecular：mmCIF/PDB、结构加载、原子/残基/链选择、表示、颜色、测量、多个结构比较 | 大规模轨迹、电子密度图、Cryo-EM、高级分子编辑 | 自研分子渲染器、蛋白质生成/预测模型、模型训练 |
| 序列轨道、2D 化学结构只读交互、结果/证据表，支持明确映射时联动 | 独立 Sequence、Chemistry、Network、Volume、Simulation 专业编辑器 | 通用 Notebook、通用表格/文档编辑器、完整工作流平台 |
| CLI、TypeScript SDK、Python SDK、操作 Skill、最小宿主、Studio Web、iframe | Open Artifacts 适配器、MCP 或更多宿主原生面板、Pi 客户端 | Python/R 环境安装器、集群调度器、模型管理平台 |
| 外部科学结果文件导入、来源及不确定性标记；用户审查候选 | 受控外部结果适配器、研究模板 | 内置数据库镜像、大型知识图谱、云 SaaS、自动执行科研实验 |

P0 只处理明确支持的数据子集，不承诺所有结构格式、晶体对称操作、动态轨迹、任意分子力场或化学编辑。外部科学计算可以使用任意工具，但 Core 必须验证其结果格式、引用与对象映射后才纳入项目。

### 1.4 三类科研场景与第一阶段选择

场景 A 已确定为蛋白质与小分子的已有结构和研究结果审阅。M1 验证对象身份与版本，Alpha 1 验证交接，Alpha 2 验证审阅。二维联动与外部结果表在 M4 补齐。

| 场景 | 使用者已有输入 | Core 支持的任务 | 输出 Artifact | 验收边界 |
| --- | --- | --- | --- | --- |
| A. 蛋白质与小分子研究（首个验收案例） | 公开实验结构或合法获得的外部计算结果、配体文件 | 对照三维与二维表示、查看已有标注、选择对象、测量与讨论证据 | structure / chemical / selection / annotation / result / scene | 正确定位、单位、标注来源和版本；不承诺结合位点预测 |
| B. 蛋白质复合物与突变研究 | 外部产生的多个结构、序列、显式对应关系及已有结果 | 结构比较、序列与结构联动、展示已有差异和证据、记录意见 | structure / sequence / mapping / comparison / result | 不允许用相同残基编号假定对应；不生成突变建议或结合增强方案 |
| C. 药物靶点研究 | 合法来源的候选与文献/数据库证据，外部科研结果 | 候选证据检查、表格过滤、链接到结构、比较不同来源的证据 | result / evidence / scene | 不把候选、排序或计算评分标为已验证靶点；不实现靶点推断模型 |

选择顺序 A → B → C。A 使用成熟结构渲染与标准公开数据，最容易验证产品的关键差异（结构对象语义和跨入口协作）；B 验证同一内核能处理多结构与序列对应；C 验证通用成果引用与证据表达。C 首期用可联动表格即可，完整图谱编辑器只有在真实使用表明有必要时才建设。

## 2. 设计原则与关键架构决策

1. **Core as Product**：Core 单独安装、运行、验收、发布；Studio 不得有绕过 Core 的第二套持久化业务逻辑。
2. **Harness-agnostic**：领域包不依赖 Pi、Claude、Codex、MCP 或任何模型厂商 SDK。Skill 描述如何调用工具，不负责科学推理。
3. **Human-first, Agent-accessible**：优先保证人类操作的专业性和流畅度；语义化接口与可定位观察使 Agent 不必依赖 GUI 模拟。
4. **Local-first**：数据和项目默认存储于本机，运行与查看不依赖网络；外部访问、上传、模型调用均由宿主明确授权。
5. **Scientific correctness**：对象身份、结构实例、模型、构象、坐标单位、序列映射和来源是显式数据；不能确定时拒绝计算或标记缺失，禁止静默猜测。
6. **Data-oriented performance**：原始资产走文件及二进制流，大型坐标、索引用 TypedArray/Worker；React 只管理轻量 UI 状态，不逐原子重渲染 DOM。
7. **Compose, don't reinvent**：复用 Mol* 及 MolViewSpec；不自建第二套 3D 渲染语言或通用可视化系统。
8. **Single authority** 每个工作区由唯一 Core 实例管理写入，Library 与 Service 争用同一工作区锁。Viewer 只持有交互状态。
9. **Deterministic core** 两个入口复用同一组领域操作。科学模型推理、研究策略和外部代码执行由宿主提供。
10. **Progressive, auditable collaboration**：Agent 默认只读；可获得限定的候选写入权限。人类决定是否采纳，保留原始成果、证据与版本。
11. **Dependency discipline**：每个依赖说明必要性、重叠、包体/性能影响、许可证和退出策略；未通过 M0 spike 不锁定为生产依赖。

| 已采纳的架构决策 | 影响范围 |
| --- | --- |
| [ADR-0001 Core 独立安装、验收与发布](adr/0001-core-as-product.md) | 发布单元与客户端依赖 |
| [ADR-0002 科研产物修订与协作记录分别计数](adr/0002-artifact-revision-and-collaboration.md) | 新建与更新的审阅基线、重试和并发 |
| [ADR-0003 Core Library 与 Core Service 共享一个执行内核](adr/0003-core-library-and-service.md) | 工作区生命周期、操作契约与单写入者 |
| [ADR-0004 交接时固定选区快照](adr/0004-selection-snapshot-at-handoff.md) | 发送时上下文、重启恢复、资源树 |
| [ADR-0005 完整项目与成果分享](adr/0005-project-export-modes.md) | 默认迁移范围、按需分享、跨工作区恢复 |
| [ADR-0006 公开操作契约与第一方类型注册](adr/0006-operation-contract-and-built-in-kinds.md) | 公共兼容范围、一次定义多入口与扩展边界 |

## 3. 参考项目与依赖选型

### 3.1 从 Medical Spatial 迁移什么

设计基线：[plan.md](https://github.com/CaiZongyuan/medical-spatial/blob/main/docs/plan.md)，v0.8 草案，本次从仓库读取的文件 blob SHA：`f2b91c5ee54d11828799f729ecbc3fec1286f6b0`。重点参考 §4–5 产品边界及资源/修订、§7–10 交互、操作及观察、§11–16 宿主和验收。

| Medical Spatial | Open AI4S Studio | 决策 |
| --- | --- | --- |
| Imaging/Annotation Engine | Molecular Renderer/Interaction | 保留独立可嵌入包，替换领域语义和渲染器 |
| Spatial Engine | Molecular Operations | 保留少量确定性科研操作，外部预测不归 Core |
| Artifact、Asset、Revision | 同类资源生命周期 | 借鉴数据模型，不直接共享医学 kind 与空间假设 |
| DICOM LPS/mm、voxel/grid | 结构实例、atom/residue、Å、显式坐标变换 | 重新建立领域不变量 |
| Mask patch、分割审核 | 以选区定位目标，审阅标注、证据和场景的候选修改 | 人工按差异决定采纳或拒绝 |
| Observation/Action、空间评论 | 结构化观察、独立/共享视角、分子语义评论 | 重点继承 |
| Operation Registry、CLI、SDK | 一份领域命令契约多入口 | 继承；避免 UI/CLI 两套科学计算 |
| Studio Web、Pi 宿主适配 | Scientific Studio 与外部 Harness | Studio 首期无内置 Pi，宿主集成可选 |

两个项目保持平级。未来只在真实出现稳定重复实现、并已有独立测试时抽取公共包；不在 P0 建设通用 Universal Artifact Framework，也不要求部署 Medical Spatial。

### 3.2 直接参考的开源项目

| 项目 | 核心能力及决策 | 依赖策略 |
| --- | --- | --- |
| [Open Artifacts](https://github.com/openartifactsai/open-artifacts) | 参考本地服务、类型能力、选区交接、宿主适配和发布检查，源码对照见 §3.4 | P0 独立实现科研产物契约。后续有实际互通需求时，通过独立适配器接入 |
| [Mol*](https://github.com/molstar/molstar) / [Plugin 文档](https://molstar.org/docs/v5/plugin/instance/) | **采用候选**，分子结构读取、渲染、选择、状态及序列联动 | MIT；仅通过内部 renderer adapter 导入。锁定实测稳定 v5 版本，v6 是仍在演进的候选架构，不能直接默认生产可用 |
| [MolViewSpec](https://molstar.org/mol-view-spec-docs/) / [源码](https://github.com/molstar/mol-view-spec) | **优先采用** 标准化场景描述，提供结构引用、表示、选择、颜色、标注及相机 | 不另造完整 3D scene DSL；只定义工作台组合、固定资源引用、版本、评论等外层数据。M0 验证受支持子集、离线 URL 解析和 round-trip |
| [wwPDB PDBx/mmCIF](https://mmcif.wwpdb.org/docs/user-guide/guide.html) | 原子坐标与结构数据的首选标准 | 原始字节保留；label/auth 标识分开；传统 PDB 是兼容输入而非统一内部格式 |
| [RCSB PDB](https://www.rcsb.org/downloads) | 真实结构数据、可视化与数据获取参考 | 公开 PDB 档案文件 CC0，外部集成数据分别核许可；随附来源与引用，不依赖在线 API |
| [RDKit.js](https://github.com/rdkit/rdkit-js) | 2D 化学结构显示候选；SMILES/SDF 读取与结构绘制 | BSD-3-Clause；按需加载 WASM，验证离线打包、对象释放和明确原子映射；不作为启动必需依赖，不重复引入另一套 cheminformatics runtime |
| [Gemmi](https://github.com/project-gemmi/gemmi) | 独立结构解析和坐标/身份验证 | 默认仅用于开发/验收 Python 环境，非 Core 生产依赖；MPL-2.0 或 LGPL-3.0，分发前复核 |
| [Cytoscape.js](https://js.cytoscape.org/) | 关系网络渲染候选 | MIT；P1 按实际图网络需求采用，P0 不引入 |
| [PyMOL](https://pymol.org/) / [ChimeraX](https://www.rbvi.ucsf.edu/chimerax/) | 领域交互、结构呈现和独立对照的参考 | 不嵌入程序、不要求用户安装；分别检查许可及可复现测试条件 |

Mol* 文档区分当前 v5 和尚在演进的 v6；v6 提供更细的 ESM 包及显式插件组合方向，值得持续跟踪，但首期优先验证稳定发布版本。若 v6 已有经过发布和实测的适合版本，在 M0 ADR 中记录取舍，不以开发分支代替可发布依赖。

### 3.3 平台技术栈

| 模块 | 方案 | 原因与约束 |
| --- | --- | --- |
| 语言/构建 | TypeScript、Node.js LTS、pnpm workspace | 首期 modular monolith；确切 Node 版本随依赖 spike 锁定 |
| HTTP | Hono 5.x 候选 | 延续 Medical Spatial；稳定补丁及 API 在 M0 核对，领域层不引用 Hono |
| Schema | Zod / Standard Schema、JSON Schema | 一份契约用于 CLI/HTTP/TS/Python 验证；不并行维护两套业务 schema |
| 存储 | SQLite + 本地文件系统 | 元数据、权限、事务；原始科学文件独立保存。SQLite 驱动只选一个，经原生打包验证 |
| Renderer | Mol* adapter | 浏览器 GPU 渲染和语义选区；不将 Mol* 内部状态树暴露为公共领域 API |
| Web | React + shadcn/ui（UI SDK base 候选） | 参考 Medical Spatial；M0 核验 CLI 生成依赖和 Agent Bridge；Canvas 由领域 renderer 管理 |
| CLI | 项目自身命令，参考 CLI Anything | 统一从 Operation Registry 派生；不通过模拟 UI 实现命令 |
| Python | uv 管理第一方 HTTP SDK 与验证工具 | SDK 不捆绑 Python 科学栈，用户可在自有环境安装；Core 不启动任意 Python/R 代码 |
| 测试 | Vitest、Playwright/Chromium、Python pytest | 仅在开发/CI 使用浏览器；Core 常驻进程无 GUI 依赖 |
| 宿主 | Node 进程内库、本地服务、TS SDK、CLI、HTTP、iframe | 宿主负责 Agent 会话与模型，MCP 和 Open Artifacts 适配按实际需求扩展 |

Hono、UI SDK、CLI Anything 的具体版本与 API 参考 [Medical Spatial §3.2](https://github.com/CaiZongyuan/medical-spatial/blob/main/docs/plan.md#L99-L112)，此文不把另一个项目的草案选型视为本项目已经通过运行验证。

### 3.4 Open Artifacts 源码对照

核对本地 `clinmesh/references/open-artifact` 检出的 [Open Artifacts 95e061f7](https://github.com/openartifactsai/open-artifacts/tree/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69)，daemon 包版本为 `0.28.2`。下表记录源码体现的职责，右栏为 AI4S 的设计与验证要求。

| 关注点 | Open Artifacts 的实现 | AI4S Core 的对应设计 |
| --- | --- | --- |
| 服务与宿主 | daemon 管理作品库与工具，适配器管理宿主会话，Shell 显示页面。[接入分层](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/docs/integrating.zh-CN.md#L13-L41) | 每个 workspace 由一个 Core 写入。宿主可先接 HTTP 或 CLI，再按需接 Viewer、评论和完整 Studio |
| 类型能力 | 类型清单声明存储、评论、导出与操作入口。[Docs 清单](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/artifact-types/docs/artifact-type.json) · [类型加载](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/daemon/src/types.ts#L337-L368) | 科研产物按 kind 声明操作及引用，注册表提供授权后的发现与校验。M0 用同一示例对照无界面和浏览器入口 |
| 协议与可选能力 | Harness 在 `hello` 中协商版本，并查询 `features`。[协议](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/protocol/src/harness.ts#L34-L57) | §8.3 分别公布协议兼容范围、可用操作及版本。实时画面还需已授权的在线 Viewer |
| 选区交接 | 发送时可附选择摘要，`view.context` 另读当前页面上下文。[发送快照](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/protocol/src/wake.ts#L98-L172) · [上下文读取](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/harness-kit/src/context.ts#L1-L30) | 固定引用用于复现交出时的对象集合，显示摘要只供预览。测试在发出 A 后改选 B、关闭页面，接收方仍能读回 A |
| 评论与回执 | 工具可取出收件箱消息，线程可按 ID 回读，宿主回合另有状态。[工具分发](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/daemon/src/tools.ts#L695-L723) · [请求记录](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/packages/daemon/src/requests.ts#L1-L19) | 评论保存在项目中。将投递、回复、候选提交、人工采纳分别取证，投递成功仅表示消息送达 |
| 打包 | 协议、宿主工具包和各类型 core 按清单构建为库。CLI 携带 daemon、Shell 和内置类型。[库清单](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/scripts/build-npm.mjs#L50-L80) · [CLI 打包](https://github.com/openartifactsai/open-artifacts/blob/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69/scripts/build-npm.mjs#L291-L340) | 按发布物检查依赖，Core 可独立安装。用干净环境验证公开接口，检查运行时依赖及类型声明能否脱离源码仓库解析 |

## 4. 总体架构及交付边界

### 4.1 依赖方向

```mermaid
flowchart TD
  NODE[Node 嵌入式宿主] --> LIB
  ST[Scientific Studio / iframe] --> VIEW[Molecular Viewer / 联动面板]
  HOST[第三方浏览器宿主] --> VIEW
  VIEW --> MOL[Mol* Adapter / MVS]
  VIEW --> PORT[ResourcePort / ActionPort / EventPort]
  PORT --> SDK[TS SDK]
  AG[外部 Agent / 脚本] --> CLIENT[CLI / Python SDK]
  AG --> SDK
  CLIENT --> SVC
  SDK --> SVC
  subgraph CORE[Open AI4S Studio Core]
    SVC[Core Service · HTTP / SSE] --> LIB[Core Library · Node]
    LIB --> REG[Operation Registry / 授权]
    REG --> DOMAIN[对象定位与领域操作]
    REG --> STORE[资产与修订]
    REG --> COLLAB[评论、选区快照与审阅]
    COLLAB --> STORE
    STORE --> FS[(SQLite + Filesystem)]
  end
```

Core Library 在调用方进程内管理工作区。Core Service 作为宿主装载该库，负责本地服务发现、身份认证、HTTP 与 SSE。客户端 SDK 负责连接服务和转换请求。CPU 密集的解析与比较可委派给 worker threads，工作区提交统一经由持锁实例完成。

### 4.2 最小交付单元及宿主接入

| 单元 | 责任 | 单独验收 |
| --- | --- | --- |
| 公共契约 | 产物、固定引用、操作描述、JSON Schema、事件与错误 | 空白工程可单独导入，公开目录和运行时发现结果按版本对应 |
| Core Library | Node 进程内的工作区生命周期、操作注册、权限、存储、修订和领域模块 | 从空白 Node 工程导入公开包，不启动 HTTP 即可提交、关闭并重开工作区 |
| Core Service | 装载 Core Library，提供服务发现、认证、HTTP 和事件流 | 只安装服务发布物及其依赖，由外部 HTTP 测试端验证同一套契约 |
| Molecular Browser Package | Mol* 渲染、领域选择、相机、轻量预览、语义事件 | 从独立空白 Vite 工程嵌入、释放、切换，可脱离 Agent 宿主运行 |
| TS SDK | HTTP、操作发现、固定引用、事件、二进制资产接口 | 独立打包安装，不能通过 workspace hoisting 引入隐式依赖 |
| Python SDK | 外部脚本/Notebook 对同一 Core 的访问与结果提交 | 独立 uv 环境读取同一结构，导入结果，CLI 验证相同版本 |
| CLI | 操作发现、固定引用读写、机器可读输出和回执 | 与 TS SDK 共用契约样例，验证已保存选区可直接交接 |
| Agent 集成 | 精简 Skill、宿主接入说明、评论投递和审核用例 | Alpha 1 验证 CLI 读取，Alpha 2 验证至少一个真实 Harness，完整 v1.0 验证至少两个 |
| Studio Web | 项目入口、资源树、编辑器、证据表、评论及历史 | 与最小宿主通过相同 SDK 和操作保存，离线使用 |
| Full Editor Embed | Studio 页面/iframe、限定会话及对象事件 | 外部宿主无需 Fork Studio，完成打开、定位、编辑、保存事件 |

Node 宿主需要直接管理工作区时嵌入 Core Library。需要让多个应用访问同一项目时启动 Core Service，各客户端使用服务契约。只读 Viewer 可以由宿主注入数据源。持久化动作统一提交给 Core。宿主拥有 Agent 会话、模型和工具授权。

**安装边界。** Library 交付公开的 Node API、类型声明、契约、领域模块、存储驱动与迁移。Service 随附或声明所需的 Library 依赖及服务启动入口。Viewer 和 Studio 各自交付浏览器依赖。Open Artifacts 用于设计参考，两个入口在独立环境完成 P0 验收。

### 4.3 状态所有权

| 状态 | 权威所有者 | 生命周期 |
| --- | --- | --- |
| 原始结构/化学文件、规范化索引、外部结果 | Core Asset Store | 不可变、按内容摘要引用 |
| 项目、资源修订、保存的选择集、标注、证据、场景 | Core SQLite + 资产 | 事务化、版本化 |
| 评论、选区快照、投递、回复、候选修改、审阅决定与回执 | Core 事件与 SQLite | 随项目持久化。快照归属交接记录，协作事件序号独立于产物修订 |
| 已归档研究记录 | Core 中的 `research-record` 产物 | 显式归档，拥有自己的修订与固定引用 |
| hover、相机拖动、当前选区、GPU/Worker cache | 浏览器实例 | 临时，不逐帧写 Core |
| 已保存场景与工作台布局 | Scene Artifact | 可版本化、恢复 |
| Agent 对话、模型、Skills、计算环境与执行预算 | 外部宿主 | 与 Core 独立，靠固定引用关联 |

共享视角是显式、可撤销的连接行为，不将 Agent 的独立观察自动映射为用户正在看的视图。

### 4.4 工作区与服务生命周期

- **打开** 两种入口共用工作区识别、加锁和恢复逻辑。打开可写工作区时先核实写入权，再执行迁移、恢复和写入。同一路径的不同写法、同进程重复打开和不同进程并发启动都必须保持单写入者。
- **使用** Library 由宿主提供调用者身份和授权上下文。Service 从已认证连接建立等价上下文。两者对相同身份、范围和请求执行相同的校验。Library 默认在进程内工作。宿主可显式为当前持锁实例挂载服务接口。
- **关闭与恢复** Library 允许宿主显式关闭实例，Service 在正常退出时走同一关闭路径。结束待处理事务、关闭存储并释放写入权后，另一入口可接手。异常退出后先核实原持有者已退出，再恢复工作区、未完成任务和幂等回执。浏览器关闭仅结束客户端连接。
- **本地服务** Service 默认绑定 loopback，使用随机或显式端口与短期访问令牌。工作区路径由宿主授权，客户端通过已授权的资源引用访问。

CLI 按目标工作区发现服务。并发启动时，先取得写入权的一方负责管理工作区，其他请求重新执行发现流程。

| 工作区状态 | CLI 行为 |
| --- | --- |
| 空闲 | 可以启动 Core Service，取得写入权后处理请求 |
| 已有可连接的 Service | 核对工作区、协议与授权，复用现有服务 |
| Library 已持锁，宿主已开放服务接口 | 连接该接口，由原实例执行操作 |
| Library 已持锁，宿主未开放服务接口 | 返回 `WORKSPACE_BUSY`，提示在宿主启用接口或释放工作区后重试 |

服务暂不可达时，先核实持锁实例的状态。仅连接失败不足以接管工作区。授权失败按权限错误处理。跨机器交换通过项目包完成，首期仅支持单机工作区。

## 5. Open AI4S Studio Core 与数据契约

### 5.1 最小领域资源

P0 的 12 种产物类型由 Core 随版本内置。每种类型使用公共 envelope 和专属 payload schema，声明可执行的操作、引用关系、校验规则和历史迁移。下表覆盖完整 P0，交付批次见 §8.2。

| Kind | 含义 | 约束 |
| --- | --- | --- |
| `structure` | 原子坐标、模型、链/分子实例、来源 | 原始文件不可变；身份索引版本化；标明 assembly/model/frame |
| `sequence` | 生物序列和已有特征轨道 | 明确 accession、来源、序列版本及编号体系 |
| `chemical` | 小分子图或结构文件 | 原子身份、原始输入、构象/立体信息与映射可用性 |
| `mapping` | 两个资源之间明确的对应关系 | 每端固定 revision，报告缺失/歧义/覆盖率与方法 |
| `selection` | 已保存选区，可跨会话复用的科学对象集合 | 绑定固定源结构和解析版本，以语义对象身份定位 |
| `annotation` | 带标签、解释、锚点及证据的记录 | 来源、作者、状态、目标 revision |
| `measurement` | 确定性测量结果 | 定义、单位、输入选区、坐标 frame、算法版本 |
| `comparison` | 已有结构或结果的比较 | 固定输入、映射、可选显示变换、差异证据 |
| `result` | 外部计算结果、指标或候选表 | 每个指标定义、方向、单位、来源与不确定性 |
| `evidence` | 实验、计算、数据库、文献或用户解释的证据条目 | 证据类型、引用、来源版本/检索日期、可定位对象 |
| `scene` | 科学显示状态与视图布局 | 固定资源引用，MVS 子资源，独立视图配置 |
| `research-record` | 一组观察、操作与证据的归档 | 关联外部 run ID，不调度 Agent，不持有模型日志全文 |

#### 5.1.1 内置类型的扩展边界

第一方类型在构建时装配。下例展示内部定义形状，操作以 ID 引用 §8 的契约，保持每项操作只有一个定义。

```ts
interface ArtifactKindDefinition {
  kind: string;
  schemaVersion: number;
  schema: ArtifactSchema;
  operationIds: readonly string[];
  validateReferences: ReferenceValidator;
  migrate: ArtifactMigrator;
}
```

新增内置类型时，在同一变更中交付 schema、引用校验、适用操作、迁移规则、合法样例与拒绝样例。新版本必须能按原义读回旧修订。构建检查重复 kind、重复操作版本和缺失的操作引用。遇到未知类型时应报告类型及支持范围，禁止按相似类型静默解释。

首批外部应用通过内置类型、标准文件、`ResultManifest` 和公开操作接入。P0 的类型注册和执行回调仅供 Core 内部使用。出现实际集成需求后，先评估受控静态注册，再评估动态插件与独立的 Open Artifacts 适配器。[ADR-0006](adr/0006-operation-contract-and-built-in-kinds.md)

### 5.2 参考 Schema（拟定）

```ts
type ArtifactRef = { id: string; revision: number };
type ScopedRef = { workspaceId: string; projectId: string; ref: ArtifactRef };
type AssetRef = {
  assetId: string;
  sha256: string;
  byteLength: number;
  mediaType: string;
};
type Provenance = {
  actorId: string;
  createdAt: string;
  operationId: string;
  operationVersion: string;
  engineVersion?: string;
  inputs: ArtifactRef[];
  parametersHash?: string;
  externalRunId?: string;
};
type EvidenceClass = 'experimental' | 'computational' | 'database' |
                     'literature' | 'human-annotation' | 'unknown';
type ArtifactEnvelope<K, P> = {
  schemaVersion: 1;
  id: string;
  revision: number;
  kind: K;
  name: string;
  sources: ArtifactRef[];
  assets: AssetRef[];
  provenance: Provenance;
  payload: P;
};
// Production: validated discriminated union of supported kinds.
```

原始文件不必转换成 JSON。Core 内部建立科学对象索引、坐标数组及反向映射；资产内容哈希用于去重，逻辑 ID 与内容哈希不混用。运行时 schema 校验、语义校验与权限分别执行。每次 schema 升级有版本协商、迁移与旧项目回读测试。

### 5.3 科学对象身份与坐标不变量

医学影像的关键是体素与物理空间映射，分子结构的关键是 **身份与结构实例的映射**。同名链、同一残基编号、相同元素或相同三维坐标都不足以证明两个对象相同。

PDBx/mmCIF 的 `label_asym_id` 与 `auth_asym_id` 语义不同，`label_seq_id` 与 `auth_seq_id` 不等价。保留 insertion code、alt loc、model number 和原始字段。聚合体中的对称/变换复制体必须区分。非聚合物、水分子没有可靠的 polymer 序列编号时，应使用源记录及实例映射，不得用空编号合并不同对象。依据：[wwPDB coordinate section](https://mmcif.wwpdb.org/docs/user-guide/guide.html)、[auth_seq_id dictionary](https://mmcif.wwpdb.org/dictionaries/mmcif_pdbx_v50.dic/Items/_atom_site.auth_seq_id.html)。

```ts
type StructureInstance = {
  structure: ArtifactRef;
  modelId: string;
  assemblyId?: string;
  instanceId: string; // includes a stable assembly/operator instance identity
  frameId: string;
  unit: 'angstrom';
};
type MolecularAnchor = {
  kind: 'molecular-object';
  instance: StructureInstance;
  objectIds: string[]; // validated opaque ids from the canonical index
  granularity: 'atom' | 'residue' | 'chain' | 'component';
};
// Source-facing identifiers remain available for display/interoperability.
type SourceAtomIdentity = {
  atomRecordId: string;
  labelAsymId?: string;
  authAsymId?: string;
  labelSeqId?: number;
  authSeqId?: string;
  insertionCode?: string;
  labelAtomId?: string;
  altLoc?: string;
  modelNumber: string;
};
```

Opaque object ID 由固定解析版本和源记录映射生成，并持久化索引；禁止使用 Mol* 临时 Loci 对象、渲染 buffer offset、数组下标或显示文本作为跨会话 ID。Mol* Loci 与科学 ID 建立双向 adapter；解析器升级不改变旧 revision 的解析语义，无法迁移时保留旧版本并明确告警。

坐标采用 Å，所有测量显式绑定 frame。显示叠合变换与源坐标分离；只有在声明变换方向、矩阵、单位、映射与目标 frame 的情况下才允许跨结构定量比较。对缺失坐标、歧义构象、无法对应的序列位置，返回缺项和原因。首期只支持通过样本验证的 model 与 assembly 子集；不支持的 assembly/operator 或输入格式明确拒绝，不能静默替代为另一结构实例。

### 5.4 文件、存储和版本

```text
workspace/
├── core.sqlite
├── assets/sha256/<prefix>/<hash>        # original bytes and immutable derived assets
├── cache/                              # reconstructible indexes, previews, render caches
├── staging/                            # uncommitted writes, recoverable or disposable
└── logs/                               # bounded diagnostic logs
```

数据库保存项目、artifact、revision、asset 引用、边、评论、候选、receipt/event 和权限。资产写入：临时文件 → 哈希与 schema 校验 → 原子 rename → SQLite 事务发布引用与回执；若崩溃留下孤立资产，下一次启动按引用和安全保留期回收；不能出现已提交记录指向缺失文件。原始数据、重要索引和可重现的派生数据区分存储。缓存可删除重建，但不能替代需要迁移的来源和不可变结果。

读取已有产物时使用固定 `ArtifactRef`。更新已有产物时携带 `expectedRevision`，Core 比较目标产物的当前修订，冲突返回 `REVISION_CONFLICT`。作用域内的产物修订与工作区事件序号分别维护。

| 动作 | 目标产物修订 | 其他记录 |
| --- | --- | --- |
| 提交标注或保存场景 | 对实际保存的产物追加修订 | 来源、输入引用和回执 |
| 恢复历史内容 | 对被恢复的产物追加修订 | 记录 `restoredFrom`，保留旧修订 |
| 固定选区快照、评论、回复、投递、提交或拒绝候选修改 | 保持原修订 | 相应协作记录、事件和回执 |
| 采纳新标注或新增证据 | 新产物获得首个修订，所引用的源产物保持原修订 | 记录原始固定引用、适用的锚点及审阅决定 |
| 采纳对现有产物的候选修改 | 在基线仍有效时追加一次修订 | 审阅决定、事件、正式修订和回执在同一事务提交 |
| 只读观察、读取回执、临时选择或拖动 | 保持原修订 | 归档观察需另行显式提交研究记录 |

持久化操作按工作区、项目、actor、operationId 和幂等键查找回执。确认当前访问权限后，先匹配已有回执及请求摘要，再检查候选状态与目标修订。相同请求返回原回执，同键不同参数拒绝。§9.4 规定两个不同决定竞争同一候选时的结果。

### 5.5 项目包与开放格式

`project.export` 导出目录或 ZIP（拟议 `.sciartifact.zip`）。默认模式为完整项目 `full`，成果分享使用 `share` 并指定正式成果或场景的固定引用。清单记录导出模式、范围、资源和修订、依赖、来源、许可、内容摘要及所选历史。原始文件使用原有标准格式。两种模式都只处理已授权导出的内容。[ADR-0005](adr/0005-project-export-modes.md)

| 内容 | 完整项目 `full`（默认） | 成果分享 `share` |
| --- | --- | --- |
| 正式产物、已保存场景、原始文件与必要资产 | 指定项目全部内容 | 选定成果、场景及其必要依赖 |
| 固定引用、来源与历史修订 | 全部修订与来源 | 沿固定引用追溯到所需版本，含依赖的旧修订 |
| 评论和选区快照 | 全部保留 | 可选，带出评论时带齐所需快照、锚点和来源修订 |
| 未提交草稿、待审或被拒的候选修改 | 全部保留 | 排除 |
| 已采纳的内容、投递、操作和审阅历史 | 全部保留 | 已采纳的正式内容按所选范围带出，相关操作和审阅记录按需附带 |
| 本地访问令牌、宿主凭据 | 排除 | 排除 |

导出时固定一致的项目状态，从选定内容递归收集所需依赖，逐项验证版本、权限、许可与摘要。若某条必需引用无法带出，报告阻塞的对象和原因，由用户调整范围。写完并通过闭包校验后才发布包，失败时源项目保持可用。

```text
project/
├── manifest.json
├── artifacts/<id>/<revision>.json
├── assets/<sha256>                    # original file bytes and derived data
├── scenes/<scene-id>/<revision>/scene.mvsj  # MVS scene for this revision
├── events/                            # scoped collaboration, review and operation records
└── README.md                          # data sources, license, provenance, notes
```

导入时检查路径、大小、哈希、schema、引用闭包、权限与许可，禁止路径逃逸与自动获取外链。跨工作区导入创建副本并保存原身份映射，历史审阅仅作项目记录。副本按新工作区授权，迁入的待投递记录保留历史，用户重新指定目标并授权后才能发起新的投递。重复导入按导入 ID 和摘要返回原副本，用户也可显式新建副本。

**回读验收。** 同一项目含引用旧修订的场景、带快照的评论、草稿、待审及被拒候选。完整包离线恢复后可继续编辑并查看审阅历史。分享包可独立打开所选场景并定位旧修订，检查可选评论开关及排除项。两种清单都应通过引用闭包和凭据排除检查。

### 5.6 结果和证据数据契约

```ts
type ResultManifest = {
  schemaVersion: 1;
  sourceKind: EvidenceClass;
  title: string;
  inputs: ArtifactRef[];
  files: AssetRef[];
  producer: { name: string; version?: string; externalRunId?: string };
  sourceUri?: string;
  methodReference?: string;
  mapping?: ArtifactRef;
  metrics: Array<{
    key: string; label: string; definition: string;
    unit?: string; direction?: 'higher' | 'lower' | 'none';
    value?: number; uncertainty?: string;
  }>;
  limitations?: string[];
};
```

外部结果原样保存，适配器只做明确、可追溯的字段与对象映射；无法确定指标含义时显示原始字段与 `unknown`，不自动推断其物理或生物意义。不同来源的评分不默认同尺度；不将实验结构 B-factor 与预测置信度混用；来源类型、模型版本、实验依据和不确定性始终可见。若有引用的对象不存在或映射不唯一，先保留未关联结果，不能猜测后建立 3D 锚点。

## 6. Molecular Rendering Engine

### 6.1 职责与依赖

采用 Mol* plugin/library 作为领域 renderer 候选，借鉴其 Loci、表示、选择、行为与序列联动。通过自有 adapter 封装读取、装载、对象 ID 映射、渲染状态、交互事件、截图和销毁。用户界面可使用自己的 UI SDK 组件；Canvas 与科学表示由 Mol* 管理。

P0：单/多结构、已验证的 model/assembly、cartoon / surface / ball-and-stick 等成熟表示，按对象选择、颜色、显隐、相机操作、标签、基本测量展示、结构比较视图、序列联动。渲染器只负责表现及预览，不直接写项目文件、修改结构坐标或认定科研结论。

```ts
interface MolecularViewer {
  load(input: SceneInput, signal?: AbortSignal): Promise<LoadReceipt>;
  resolveSelection(anchor: MolecularAnchor): SelectionResolution;
  setSelection(anchor: MolecularAnchor): Promise<void>;
  focus(anchor: MolecularAnchor): Promise<void>;
  applyScene(scene: MolecularScene): Promise<void>;
  capture(): Promise<VisualObservation>;
  subscribe(listener: ViewerEventListener): () => void;
  dispose(): void;
}
```

接口名是本项目草案，不是 Mol* 的现有 API。Renderer 与宿主间注入 `ResourcePort`、`ActionPort`、`EventPort`，避免 renderer 依赖 Hono、SQLite 或 Agent Runtime。

### 6.2 MolViewSpec：直接复用已有场景标准

[MolViewSpec](https://molstar.org/mol-view-spec-docs/) 已提供可复现、声明式、独立于具体 Viewer 的分子场景描述；覆盖资源解析、结构、选择、表示、颜色、标注及相机等。官方还提供 Python 与 JS/TS 构建路径。它与 Open AI4S Studio 的定位不同：MVS 表达可视化场景，Core 表达科学资源、权限、固定修订、证据、评论及操作语义。

因此采用 **MVS + 薄层 scene envelope**，不开发另一种通用分子场景树。

```ts
type MolecularScene = {
  sources: ArtifactRef[];
  mvsAsset: AssetRef; // standard MVS state, generated for supported subset
  layout?: { preset: 'single' | 'compare' | 'sequence-linked' };
  panels?: ArtifactRef[];
  semanticSelections?: ArtifactRef[];
  rendererHint?: { name: 'molstar'; version: string };
};
```

- 导入 MVS 时只接收验证过的 schema/操作子集；外部 URI 先经显式授权、下载及哈希固定，离线资源通过宿主或导入器解析为本地 URL。不得允许任意外链、脚本或服务端请求伪造。
- 保存时将可支持的场景状态导出为 MVS，并记录 Core 固定资源引用。若某项 Viewer 临时状态无法映射到 MVS，作为受版本约束的可选缓存或明确报告不支持；不能宣称所有交互无损 round-trip。
- MVS 不是科学对象的权威选择 ID 或审核格式；Core 对语义 ID 与版本负责，MVS 通过映射表现。
- 验收：从同一项目分别通过外部 MVS 与 Studio 保存场景，清除缓存并离线重开，核对数据、选区、显示属性和视图恢复。必要时视觉回归允许合理 GPU 像素差异。

### 6.3 性能策略

原始坐标采用二进制资产或已验证标准文件传输；解析、索引和大型转换不阻塞交互主线程。共享结构加载缓存按内容摘要 + 解析版本索引；切换项目后释放订阅、GPU buffer、WASM 对象和 Blob URL。对于高成本表面，提供可取消的异步生成、LOD 或明确降级，不在每次选择时重建整个场景。热路径仅更新选区和必要表示；React 不持有原子数组。

规模大时按资源、表示和显存预算延迟装载。资源受限时允许用户继续操作已有结构，清楚显示未加载/降级部分；禁止静默遗漏对象却报告完整。具体基准见 §14。

## 7. Molecular Interaction、跨视图联动与确定性操作

### 7.1 语义选择与标注

悬停只提供临时反馈。用户实际选中对象时，Viewer 将选区映射到来源修订、结构实例与对象 ID。Core 校验对象范围与来源，去重并报告解析失败。三种选区的生命周期见 [ADR-0004](adr/0004-selection-snapshot-at-handoff.md)。

| 形式 | 产生时机 | 生命周期和可见性 |
| --- | --- | --- |
| 当前选区 | 用户或程序改变当前选择 | 由视图持有，随交互更新 |
| 选区快照 | 用户对选区发起交接，如点击 Ask Agent | 随交接记录持久化，内容固定，可按原请求回读。资源树只展示用户主动保存的选区 |
| 已保存选区 | 用户显式执行保存 | 独立的 `selection` 产物，可命名、修订和跨任务复用 |

标注是独立资源而非改变原始分子坐标。可保存名称、分类、解释、可选颜色、对象锚点、来源与证据。已有实验、计算、数据库与人工解释可以分别展示。显示样式变化不被当成科学数据修改。撤销未提交的 UI 编辑在本地；持久化撤销通过追加 revision 完成。

### 7.2 科学对象组合与联动

初期不把每个视图扩展为一套完整应用。所有专业面板使用共享的引用和 selection 事件。

| 面板 | P0 行为 | 参考与约束 |
| --- | --- | --- |
| Molecular | 结构渲染、对象选择、颜色、标注、比较 | Mol*；源数据、视图分离 |
| Sequence | 序列轨道、位置选择、已有映射、缺口、结构联动 | 先复用 Mol* 序列能力；只有缺口才增加独立组件 |
| Chemistry | 2D 小分子展示、已验证 atom mapping 联动 | RDKit.js 按需；不提供任意化学图编辑或自动生成映射 |
| Evidence/Data | 可过滤表、指标说明、出处、源结构链接 | 轻量表格；不自研完整 spreadsheet/BI 引擎 |
| Comparison | 双视图或叠合已有结构，展示明确对应和差异记录 | 分开保存变换与来源；缺映射时只并排查看 |

选择事件包含 origin、viewId、artifactRef、selection IDs、eventId；通过事件去重避免 A→B→A 递归刷新。联动仅在映射明确时生效，缺失部分可见。序列编号不同或 2D/3D 原子顺序变化时，必须使用显式 mapping，而不是以数组位置或化学名称匹配。

### 7.3 确定性科研操作的范围

科学 Artifact 必须具备少量与交互紧密相关、可独立验证的操作，否则它只是 Viewer。P0 包括：结构索引/统计、对象与选区解析、集合操作、显式同 frame 距离测量、已有映射检查、已提供对应关系的几何比较/叠合（M0 验证数值与定义）、标注与场景导出。科学预测、模型训练、分子动力学、突变设计和靶点推断不属于 Core。

可选后端计算采用经测试的库或简单确定性实现，避免为少量操作引入完整 Python 服务。测量结果记录输入 revision、选区、frame、单位、算法与软件版本；缺失定义或映射时拒绝定量比较。独立验证使用手算小样本、Gemmi 等开发环境对照、真实公开结构和已知来源；不以渲染看起来正确替代数值检查。

## 8. Operation Registry 与统一接口

### 8.1 一次定义，多个入口

集成方依赖版本化操作契约。`@open-ai4s/contracts` 描述输入输出及语义，Core 将描述与内部处理器绑定，Registry 按调用者权限提供发现、描述和执行。发布包只导出可序列化描述、类型和校验所需的 schema。以下为接口草案。

```ts
interface OperationDefinition<I, O> {
  id: string;
  version: string;
  description: string;
  inputSchema: Schema<I>;
  outputSchema: Schema<O>;
  mode: 'sync' | 'job';
  effect: 'read' | 'import' | 'derive' | 'draft-write' |
          'comment-write' | 'commit' | 'export' | 'workspace-admin';
  permissions: readonly string[];
  errorCodes: readonly string[];
}

// Internal to Core
interface RegisteredOperation<I, O> {
  definition: OperationDefinition<I, O>;
  execute(input: I, ctx: OperationContext): Promise<O>;
}
```

同一操作只定义一次。发布时从定义生成操作目录、JSON Schema、类型与契约样例清单。Library、HTTP、SDK 和 CLI 的通用入口按同一 ID 和版本发现及调用已授权操作。新增操作可以先经通用调用使用，资源方法与常用 CLI 命令只做参数转换。发现时过滤权限，执行时重新验证身份、作用域、输入、对象归属、固定引用和语义。响应携带回执 ID、操作版本、输入摘要、结果引用、警告及适用的事件序号。耗时操作可返回任务 ID。

| 接口层 | 兼容承诺 | 发布检查 |
| --- | --- | --- |
| Artifact schema 与固定引用 | 保持旧修订可读，迁移后可追溯到原对象 | 冻结旧版样例，升级后对照引用、内容与来源 |
| 操作 ID 与版本 | 同一版本保持输入要求、输出含义、效果及错误语义。破坏性变化发布新操作版本，附迁移说明 | 比对公开目录与成功、拒绝、冲突及重试样例 |
| HTTP 与事件 | 声明协议兼容范围，按可用能力接入 | 验证兼容组合和不兼容组合的写入前拒绝 |
| Node Library、TS/Python SDK、CLI 与 Skill | 按各自发布阶段复用相同操作。预览版标明实验性方法与已知限制 | 逐入口比对发现结果、对象、回执和错误语义 |
| Viewer 与 Studio | 交互可迭代，持久化行为遵守公共契约 | 以固定引用验证跨入口交接 |
| 存储、索引与类型注册 | 表结构、内部索引和处理器生命周期由 Core 管理 | 通过公开入口验证旧项目回读与恢复 |

以下为拟议的 Node 宿主用法。`createCore` 获取工作区写入权，返回限定调用上下文的实例。方法签名和授权上下文在 M1 的最小集成示例中验证。

```ts
import type { ArtifactRef } from "@open-ai4s/contracts";
import { createCore } from "@open-ai4s/core";

async function readRevision(workspace: string, projectId: string, ref: ArtifactRef) {
  const core = await createCore({ workspace });
  try {
    return await core.artifacts.get({ projectId, ref });
  } finally {
    await core.close();
  }
}
```

对同一 `{ projectId, ref }` 输入，`core.artifacts.get(input)`、`client.artifacts.get(input)` 和 `client.operations.call("artifact.get", input)` 都对应 `artifact.get`。HTTP 和 CLI 传递相同项目和固定引用。各入口对相同身份和版本返回同一内容与错误语义。在相同授权范围内重试同一持久化请求，返回原回执。

### 8.2 P0 操作目录与首次交付节点

以下 51 个操作按首次交付阶段归属。M1 的 24 个操作构成 Developer Preview 的目标目录。实例按已实现能力和当前身份的权限返回可用操作与版本。运行时画面另需已授权的在线 Viewer。

| 节点 | 分类 | 操作 ID |
| --- | --- | --- |
| M1 | 发现与项目 | `operation.list`, `operation.describe`, `workspace.inspect`, `project.list`, `project.create`, `project.inspect` |
| M1 | 资源与导入 | `artifact.list`, `artifact.get`, `asset.read`, `structure.import`, `structure.inspect` |
| M1 | 选择、测量与标注 | `selection.resolve`, `selection.save`, `selection.get`, `measurement.create`, `annotation.create`, `annotation.update` |
| M1 | 场景基础修订与历史 | `scene.create`, `scene.save`, `history.diff`, `history.restore` |
| M1 | 任务与事件 | `job.get`, `job.cancel`, `events.subscribe` |
| M2 | 场景互换 | `scene.exportMVS` |
| M3 | 观察 | `observation.bundle`, `viewer.snapshot`（需在线 Viewer） |
| M3 | 候选审阅 | `draft.create`, `draft.apply`, `draft.submit`, `candidate.accept`, `candidate.reject` |
| M3 | 协作与归档 | `comment.create`, `comment.send`, `comment.reply`, `comment.list`, `delivery.get`, `delivery.acknowledge`, `delivery.cancel`, `record.archive` |
| M4 | 跨资源操作 | `sequence.import`, `chemical.import`, `mapping.inspect`, `comparison.create`, `comparison.inspect` |
| M4 | 结果与证据 | `result.import`, `result.inspect`, `evidence.attach`, `evidence.list` |
| M5 | 项目交换 | `project.export`, `project.import` |

M1 用预制的场景内容验证固定引用、保存与历史，M2 在浏览器中验收显示与 MVS 往返。M1 的标准示例用原始文件和初始化调用创建工作区，M5 才使用 §5.5 的可移植项目包。

UI 局部动作如 `view.focus`、`view.setRepresentation`、`view.setSelection`、`view.capture` 通过 viewer bridge 实现。保存这些动作产生的权威状态时走 Core。不是每个 pointermove 都要 HTTP 化；不能给 Agent 注入任意 JS 控制 UI。

### 8.3 HTTP 草案

| 方法和路径 | 作用 |
| --- | --- |
| `GET /v1/health` | 返回服务版本与支持的协议范围，仅含公共服务信息 |
| `GET /v1/operations` | 返回当前身份在给定项目可用的操作、版本、读写效果与 schema |
| `POST /v1/operations/:id` | 调用指定版本的领域操作，附工作区、项目、授权、输入和适用的幂等键 |
| `GET /v1/artifacts/:id/revisions/:rev` | 读取固定元数据 |
| `GET /v1/assets/:assetId` | 经授权读取二进制资产，按需支持 Range |
| `POST /v1/uploads` | 有大小限制的暂存入口，后续由导入操作确认 |
| `GET /v1/jobs/:id` | 查询任务回执 |
| `GET /v1/events?after=...` | SSE 事件重连，序号按 workspace 单调递增 |

客户端分别判断协议兼容性、所需操作是否可用以及实时 Viewer 是否在线。缺少可选能力时展示原因。旧客户端仍能使用双方支持的操作，协议无交集时在写入前报告不兼容。服务端对每次调用重新核对授权。发布验收使用已声明兼容的组合及一个不兼容组合。

统一错误：`INVALID_INPUT`, `NOT_FOUND`, `PERMISSION_DENIED`, `UNSUPPORTED_FORMAT`, `UNSUPPORTED_ASSEMBLY`, `UNRESOLVED_SELECTION`, `AMBIGUOUS_MAPPING`, `FRAME_MISMATCH`, `WORKSPACE_BUSY`, `REVISION_CONFLICT`, `CANDIDATE_ALREADY_DECIDED`, `LIMIT_EXCEEDED`, `VIEWER_UNAVAILABLE`, `CANCELLED`。错误有可操作解释和缺项列表，不返回任意本地路径、密钥或完整敏感输入。

### 8.4 CLI、SDK、Skill

CLI 面向人与 Agent，支持 `--help`、`--json`、结构化 stdin/file 输入、明确退出码、错误写 stderr、版本固定引用、回执和幂等。示意命令（非已实现 CLI）：

```bash
sci-artifact serve --workspace ./research

# 在另一终端查询同一工作区
sci-artifact project list --workspace ./research --json
sci-artifact project create --name demo --json
sci-artifact structure import ./public-example.cif --project demo --json
sci-artifact operation list --json
sci-artifact operation describe structure.inspect --json
sci-artifact operation call structure.inspect --input ./inspect.json --json
sci-artifact operation call annotation.create --input ./annotation.json --json
sci-artifact operation call artifact.get --input ./fixed-ref.json --json

# M5 项目交换示例
sci-artifact project export --project demo --output ./demo.sciartifact.zip
sci-artifact project export --project demo --mode share --input ./selected-refs.json --output ./results.sciartifact.zip
```

`operation call` 是 CLI 通用入口，转发到已注册的操作 ID。TS SDK 和 Python SDK 分别从 M1 和 M4 提供对应的发现、描述、调用、资产与事件接口。Python SDK 可在独立 uv 环境中安装。

Agent 集成单独交付精简 Skill，说明服务发现、读取固定引用、处理缺项、区分来源、受限候选写入和人工审阅。MCP 适配如有实际需求，复用 Registry 的授权与执行逻辑。

### 8.5 Alpha 1 的最小交接契约

1. Web 调用 `selection.save`，Core 返回已保存选区的固定引用。交给接收方的内容包含工作区、项目、产物 ID 和修订，即 §5.2 的 `ScopedRef`。接收方通过自身授权读取。
2. 已授权的外部 Agent 经 CLI 调用 `selection.get`，再用 `selection.resolve` 核对来源修订、结构实例和对象集合。CLI 的结构化结果足以完成核对。用户无需补写对象编号，调用方无需读取浏览器状态。
3. 用户发出选区 A 后改选 B，关闭浏览器并重启服务。接收方重新读取原引用应得到 A。读取不存在或越权的引用应明确失败，禁止悄悄切换到当前选区或最新修订。

M2 验收显式保存并交接选区。M3 的 Ask Agent 同样支持直接交接当前选区，点击时自动捕获 §9.3 的快照，用户可立即继续操作。

## 9. Observation / Action Space：Agent-native 的核心

### 9.1 三层 Observation

Agent 需要科学语义与视觉证据，而不是仅接收截图，也不需要默认把完整结构或巨型数组塞入上下文。

| 层次 | 内容 | 实现 |
| --- | --- | --- |
| Semantic | 项目、结构摘要、对象列表、选择、已保存测量、证据、映射与修订 | Core，无 GUI 可用，支持分页和限定范围 |
| Visual | 当前真实分子画面、相机、选择、表示、关联的资源和 frame | 已授权 viewer capture；P0 无 GUI 时明确返回不可用 |
| Composite | 固定 revision 的对象摘要、选区、测量/标注、证据及可用视觉快照 | `observation.bundle` 按需返回，多项共享同一数据基线 |

```ts
type Observation = {
  observationId: string;
  sources: ArtifactRef[];
  createdAt: string;
  selection?: MolecularAnchor;
  frameIds: string[];
  semantic?: AssetRef;
  image?: AssetRef;
  viewState?: { viewerId: string; scene: ArtifactRef; camera: unknown };
  completeness: 'complete' | 'partial';
  warnings: string[];
};
```

视觉证据绑定实际资源、renderer/scene 版本、相机与选区。截图不是科学坐标或原子 ID 的替代品；若需要由屏幕选区定位对象，必须经当前 viewer picking 与对象映射确认。不能把二维像素直接反推唯一三维对象。没有连接浏览器时仅提供 semantic observation；无头 3D capture 作为 M0/M3 可选验证，不安装 Native GL 或 Chromium 常驻服务作为 P0 的硬依赖。

复合观察先冻结输入 revision，逐项校验权限、字节/像素预算，结果包含每项状态、operationVersion、evidence ref 与可重试原因。部分失败保留已成功结果。写入必须另行调用并返回 receipt，不能藏在只读 observation 中。

### 9.2 Action 语义与独立观察

```mermaid
sequenceDiagram
  participant H as Human Studio
  participant C as Core
  participant A as External Agent
  participant V as Agent Viewer Session
  H->>C: Ask or edit with selection captured at click
  C->>C: Persist comment, immutable snapshot and delivery request
  opt Host temporarily offline
    C-->>H: Pending until the original host and session return
  end
  break Cancelled, expired or authorization no longer valid
    C-->>H: Delivery stopped with reason
  end
  C-->>A: Deliver by ID with the original snapshot via host adapter
  A-->>C: Session acknowledges delivery
  A->>C: Read the referenced snapshot and fixed source revision
  opt Authorized live viewer available
    A->>V: Request independent view
    V-->>A: Visual observation + identity mapping
  end
  alt Reply
    A->>C: Reply on the comment
    C-->>H: Comment event
  else Candidate edit
    A->>C: Submit candidate and evidence
    C-->>H: Fixed candidate + evidence
    H->>C: Inspect diff and accept / reject
    C-->>H: Decision receipt, new revision on acceptance
  end
```

人类与 Agent 可有独立相机和选择。用户显式启用 follow/share 时才同步特定视图，能随时停止；共享视角不是共享写权限。Live viewer 不在线时，Agent 可用结构化数据工作，但不得宣称看到了实时 3D 画面。所有持久化动作走 Core；交互动作限于 viewer bridge 声明的安全动作集合。

### 9.3 语义锚点与评论

对当前选区点击 Ask Agent 时，宿主立即复制完整的语义锚点和来源修订。后续改选只影响当前视图。`comment.send` 接收新评论或已有评论的固定标识。Core 在同一事务中创建或关联评论，保存选区快照、待投递请求和回执。宿主在提交成功后投递。

```ts
type SelectionSnapshot = {
  snapshotId: string;
  capturedAt: string;
  anchor: MolecularAnchor;
  scene?: ArtifactRef;
};

type ScientificComment = {
  schemaVersion: 1;
  commentId: string;
  projectId: string;
  target: ArtifactRef;
  anchor: MolecularAnchor | { kind: 'result-row'; rowId: string };
  scene?: ArtifactRef;
  message: string;
  authorId: string; // assigned by Core
};

type CommentDelivery = {
  deliveryId: string;
  commentId: string;
  intent: 'ask' | 'edit';
  targetHostId: string;
  targetSessionId: string;
  status: 'pending' | 'delivered' | 'acknowledged' | 'cancelled' | 'expired' | 'failed';
  expiresAt?: string;
  selectionSnapshot?: SelectionSnapshot; // required for molecular selections
};
```

分子选区交接必须携带快照。`anchor.instance.structure` 固定来源修订。若有场景，场景引用也固定到发送时的修订。发送已有评论时沿用该评论的原锚点，Core 校验评论和快照定位一致。结果行评论使用目标修订与行 ID。显示摘要或截图只用于预览。

宿主按交接记录提供快照引用。接收方在授权范围内通过 `comment.list` 按评论和投递 ID 回读快照，再用 `selection.resolve` 核对对象。重试同一请求复用原快照及投递 ID。用户选中 A 发问后改选 B，浏览器关闭或 Core 重启后，原请求仍指向 A，资源树中的已保存选区数量保持原值。

| 意图 | 行为 |
| --- | --- |
| 留言 | 只保存项目记录；不自动调用 Agent 或外部模型 |
| 询问 (`ask`) | 经宿主适配器投递给指定会话，允许限定读取和回复 |
| 请求候选修改 (`edit`) | 固定目标、可提议修改的标注、证据或场景，以及允许引用的选区和结果。采纳权归人工审阅者 |

#### 9.3.1 离线投递与确认

只有显式发送才创建投递。Core 保存请求、原目标和进度，宿主适配器负责唤醒、交付与报告接收结果。原宿主和原会话重连时，先复核目标、有效期和当前授权，再自动补投仍待发送的请求。使用原 `deliveryId` 与原选区快照，接收方据此去重。

| 状态 | 判断依据 | 后续行为 |
| --- | --- | --- |
| `pending` | 请求已提交，等待宿主接收 | 用户可取消。原宿主暂时离线时保留，重连后按原目标补投 |
| `delivered` | 宿主已收取请求 | 等待目标会话通过宿主确认接收，授权适配器调用 `delivery.acknowledge`。丢失确认时按原 ID 核实接收结果 |
| `acknowledged` | 目标会话已确认接收 | 回复、提交候选、人工决定分别记录 |
| `cancelled` | 用户在投递前取消成功 | 停止投递，保留评论和取消回执 |
| `expired` | 请求自身的有效期已过 | 停止自动投递，允许用户重新发起 |
| `failed` | 原会话已消失、授权失效或发生不可恢复的投递错误 | 显示原因，等待用户重新指定目标或授权后发起新请求 |

`delivery.get` 可重复读取进度。`delivery.cancel` 只对仍待发送的请求生效。取消与发送竞争时，按原子状态检查确定结果，取消成功后禁止补投。确认丢失、重连或重启时按原投递 ID 对账，迟到的重复通知不得让终态回退。会话暂时离线与已删除需要分别处理。重连后只补投原工作区中仍有有效目标和授权的请求。

### 9.4 简化的候选与历史机制

P0 支持对标注、证据和场景提交候选修改。有权限的人可直接保存正式内容。Agent 将草稿提交为内容固定的提议，后续改动另建草稿。采纳与拒绝由具备审阅权限的人决定。拒绝时保留候选内容和原因。

| 提议 | 审阅基线 | 采纳的结果 |
| --- | --- | --- |
| 新建标注 | 原目标的固定引用和语义锚点 | 创建独立标注的首个修订，仍指向原版本 |
| 新增证据 | 引用的原产物版本和适用的定位信息 | 创建独立证据条目，保留原引用 |
| 更新标注或已有证据 | 被修改产物自身的修订 | 基线匹配时追加修订，过期时报告冲突 |
| 修改场景 | 场景自身的修订 | 校验基线和所引用的固定版本后追加场景修订 |

**旧版本上的新标注。** 提议锚定结构第 3 版，用户已打开第 4 版。审阅界面同时标出“提议目标为第 3 版”和“当前查看第 4 版”，提供回看原目标的入口。只要原引用仍可解析且用户有权采纳，即可在原目标上新建标注。将标注迁往第 4 版需要另行显式定位和核对。原目标缺失或越权时返回相应错误。

**并发验收示例。** 对标注第 3 版提出候选修改后，追加评论或回复仍允许人工采纳。采纳成功得到第 4 版，原评论仍指向第 3 版。若另一人已先保存标注第 4 版，原候选采纳返回 `REVISION_CONFLICT`，审阅者需重新核对差异。两种情形均按 [ADR-0002](adr/0002-artifact-revision-and-collaboration.md) 检查事件和回执。

**同一提议的并发决定。** `submitted` 只能转为 `accepted` 或 `rejected`。在 §5.4 的授权与幂等检查后，Core 在同一事务中核对候选是否待审、采纳时校验适用的审阅基线并提交决定、事件、回执及采纳产生的修订。第一个成功提交的决定生效。校验失败或事务回滚保留待审状态。

| 后到的请求 | 对外结果 |
| --- | --- |
| 原成功请求以相同幂等键和参数重试 | 返回原回执，即使采纳已推进目标修订 |
| 独立的审阅请求抵达时已有终态 | 返回 `CANDIDATE_ALREADY_DECIDED` 与当前决定，保留唯一的审阅结果 |
| 候选仍待审，更新目标的正式修订已改变 | 返回 `REVISION_CONFLICT`，保留候选供重新核对 |

撤销已采纳的内容通过恢复或新修订完成。原审阅结论始终可查。

研究记录仅链接输入、观察、操作回执、候选与外部 run ID，便于回看。Core 不复制 Agent 完整对话、不实现多智能体 trace 平台；回放是只读，不能自动重新执行科学计算。用户审核后可将可复用的 scene、selection、annotation 模板导出给宿主 Skills；是否更新 Skill 由宿主维护者审批并做回归测试，不自改权限或科研事实。

## 10. 外部科研生态集成（非 Core 的模型层）

### 10.1 外部结果是普通科学文件与显式契约

任何 Python/R 脚本、Notebook、第三方科学软件、科研 Agent 或计算服务都可以独立运行并写出结果。导入器接收标准文件 + ResultManifest，经 Core 校验后形成可引用的 Artifact。外部模型不需要依赖 Open AI4S Studio，更无需为每一个模型开发运行时 wrapper。

```mermaid
flowchart LR
  A[Existing Agent / Python / R / External model] --> B[Standard scientific files + provenance]
  B --> C[Import + validate + pin references]
  C --> D[Open AI4S Studio]
  D --> E[Human / Agent inspect and annotate]
  E --> F[Versioned evidence and exported project]
  F --> A
```

P0 验证一个独立 Python 示例与一个 CLI 导入示例，输入为合法获得的公开结构及已有结果，展示从普通文件到可交互 Artifact 的往返；不下载模型权重、不要求 GPU、不执行用户提交的任意代码。未来若宿主接入模型，应由宿主进行资源预算、数据外发审批、科研用途与风险审查；Core 负责结果语义和来源，不替代外部执行环境的控制。

### 10.2 三个参考工作台布局（由资源组合，不独立开发应用）

| 布局 | 左侧资源 | 中间工作区 | 右侧 Inspector | 结果 |
| --- | --- | --- | --- | --- |
| Structure / Ligand | 固定结构、化学资源、已有结果 | 3D + 2D 化学图 | 选区、测量、来源、评论 | 可复用的分子场景与证据 |
| Structure Compare | 多结构、序列、已有 mapping | 双 3D 视图或叠合 + 序列轨道 | 对应、缺失位置、已有差异、标注 | 可追溯比较 Artifact |
| Evidence Review | 外部候选表、数据库/文献证据 | 可过滤证据表 + 选定结构 | 指标含义、来源、局限性 | 带引用的证据集 |

布局以项目模板和引用组合实现。结果表、引用或 mapping 不存在时展示缺项；不自动启动搜索、预测、优化或补全科研数据。科研算法由外部工具独立验证。

## 11. 第一方 Scientific Studio 与嵌入

### 11.1 交互布局

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Project / Scene     Import   Compare   Save    History      Connection      │
├─────────────────┬───────────────────────────────────────┬────────────────────┤
│ Resources       │ Molecular / Compare / Evidence        │ Inspector          │
│  Structures     │                                       │ Object / Source    │
│  Sequences      │       Interactive Molecular Canvas    │ Representation     │
│  Chemicals      │                                       │ Measurements       │
│  Results        │                                       │ Annotations        │
│  Scenes         ├───────────────────────────────────────┤ Comments           │
│  Records        │ Sequence / Linked table / 2D panel    │ Candidate diff     │
└─────────────────┴───────────────────────────────────────┴────────────────────┘
```

Studio 以专业工具为中心，不把聊天窗口作为主 UI。资源树、三维画布、选择 inspector、序列/结果轨道、评论与历史是核心；用户可以隐藏次要面板。使用 React + shadcn/ui UI SDK base（待 M0 验证）构建普通交互组件；UI SDK Action 用于非科学控件可发现操作，领域操作仍由 Core/renderer bridge 授权执行。支持键盘、清晰选区、加载/失败/未保存状态、无模型模式与必要无障碍标签。

### 11.2 宿主 API

按宿主环境选择接入方式。

1. **进程内 Node API** 供希望直接管理工作区的 Node 应用使用，负责在退出时关闭 Core 实例。
2. **本地服务** 供 CLI、TS SDK、Python SDK 及其他 HTTP 客户端共用。无在线 Viewer 时仍可读取语义观察，请求实时截图会返回 `VIEWER_UNAVAILABLE`。
3. **原生浏览器组件** 由 React 或普通 DOM 宿主注入资源与操作 ports，只读模式仅提供读取能力。
4. **完整编辑器 iframe** 由宿主打开授权项目与场景，通过来源校验和结构化消息接收 `ready`、`selection.changed`、`revision.committed`、`comment.created` 等事件。

Iframe capability token 绑定宿主、workspace/project、有效期及权限，URL 不携带长期密钥；postMessage 不接受任意指令，不使用通配 origin，切换项目时取消旧请求并隔离迟到事件。`ready` 在第一份正确资源渲染后发送，`revision.committed` 必须对应 Core receipt 而非 UI 预览完成。Codex App、Claude Desktop 或其他客户端能否直接嵌入专业编辑器取决于其实际插件接口；P0 保证 CLI/外部浏览器路径，不假设所有宿主开放原生面板。

### 11.3 离线与宿主验证

安装 Studio 时随附静态资源、renderer 和所需 WASM，以冷浏览器缓存和断网环境检查随附案例。另行验证需要外部宿主的交接和审阅，按以下门槛收集证据。

| 节点 | 真实使用要求 | 验收记录 |
| --- | --- | --- |
| Alpha 1 | 外部 Agent 通过 CLI 读取用户交出的固定引用 | 调用记录、预期与实际对象集合、来源修订、是否需要手工重选 |
| Alpha 2 | 至少 1 个真实 Harness 完成评论、观察、候选修改和人工审阅 | 宿主版本、投递记录、候选差异、采纳和拒绝的回执、离线补投、丢失确认和重复消息的检查 |
| 完整 v1.0 | 至少 2 个独立真实 Harness 各自完成同一组任务 | 分宿主报告完成项、失败项和版本兼容范围，同一宿主的两个会话只计一次 |

模拟客户端可复测断线和错误分支。真实宿主无法接入时，该项记为待验证，模拟结果单列。Core 按双入口契约独立验收。

## 12. 工程结构与实现纪律

```text
open-ai4s-studio/
├── GLOSSARY.md
├── apps/
│   ├── server/                    # Hono adapter, local service
│   ├── studio/                    # reference Web workspace
│   └── cli/                       # machine-readable commands
├── packages/
│   ├── contracts/                 # schema, errors, refs, operation definitions
│   ├── core/                      # public Node library, workspace, registry, revisions
│   ├── molecular/                 # domain ids, parsers, mapping, deterministic ops
│   ├── molecular-viewer/          # browser rendering and interaction adapter
│   ├── sdk/                       # TS clients, ports, events
│   └── studio-components/         # only reusable UI pieces proven by Studio
├── python/
│   ├── sdk/                       # uv project, lightweight client
│   └── verification/              # development-only independent checks
├── integrations/
│   ├── skills/scientific-artifacts/SKILL.md
│   └── examples/                  # CLI and external result examples
├── examples/
│   ├── core-preview/             # sample inputs and minimal Node / HTTP clients
│   ├── minimal-browser-host/
│   ├── iframe-host/
│   └── external-results/
├── fixtures/                     # small redistributable real data, manifests
├── benchmarks/
├── tests/
└── docs/
    ├── open-ai4s-studio-plan.md
    ├── contracts/
    ├── adr/
    └── research/
```

按任务创建包。M1 由以下五个单元构成，公开名称及方法签名在隔离安装测试中核实。各单元从打包产物安装，运行与类型检查均须脱离仓库源码路径。

| 源码位置 | 预览交付物 | 边界与验收 |
| --- | --- | --- |
| `packages/contracts` | `@open-ai4s/contracts` | 引用、schema、可序列化操作描述和错误类型，空白工程可独立导入 |
| `packages/core` | `@open-ai4s/core` | 组合契约、内置领域模块与存储，持有唯一执行实现。仅安装库及声明依赖即可读写工作区 |
| `apps/server` | Core Service | 装载 Library，提供 HTTP、SSE 与服务发现，使用外部测试端独立验收 |
| `packages/sdk` | TypeScript SDK | 通过服务契约访问项目，在客户端环境检查导出类型和调用结果 |
| `apps/cli` | CLI，拟用 `sci-artifact` | 发现或启动服务，按公开契约调用，输出机器可读结果与错误 |

`packages/molecular` 为第一方内部领域模块。Viewer、Studio、Python SDK 与 Agent 集成分别按 §15 交付。CI 检查发布依赖及声明文件，确保预览安装可脱离前端、外部宿主和 Open Artifacts。

## 13. 数据、科研可靠性与安全

### 13.1 真实公开数据优先

M0 选取一组规模适当、可合法分发、非敏感的公开科研结构作为随附案例与真值对照。优先 [RCSB PDB](https://www.rcsb.org/downloads) 的实验结构。wwPDB 档案数据按 [RCSB 使用政策](https://www.rcsb.org/pages/policies) 可采用 CC0 文件，但第三方整合资源及文章图片有各自权利；每项逐个核实，保留原作者引用。

| 数据集类型 | 选择标准 | 目的 |
| --- | --- | --- |
| 小型蛋白质-小分子复合物 | 明确实验结构、配体、合法可分发、含所需结构元数据 | Alpha 1 与场景 A |
| 普通多链复合物 | 多分子实例与链编号可独立核对 | 结构选择、装配身份 |
| 有公开对应关系的结构对 | 具有明确序列/对象对应与来源 | 比较、序列联动、缺失位置 |
| 真实复杂边界样本 | alt loc、insertion code、缺失残基、非聚合物、多 model 或装配复制等 | M0 对象身份边界与拒绝路径 |
| 已发表、合法可分发的结果/证据表 | 字段、定义、来源及许可可追踪 | 场景 C、结果映射 |

数据 manifest 包含 source URL/accession、下载时间、原始文件哈希、格式、结构版本、原作者、许可证、分发范围、model/assembly 选择、规模及已知边界。具体样本 ID 在 M0 核对后确定，当前不虚构已经采集或验证。独立保留评估样本，不向 Agent 暴露隐藏真值。合成小样本只用于数学/格式边界测试（例如距离、重复编号、恶意输入），不能替代真实科研案例。

### 13.2 权限与科学可信度

| 操作 | 默认权限与控制 |
| --- | --- |
| 读取公开项目资产 | 授权读者；分页/资源预算 |
| 读取用户私有科研文件 | 项目/任务范围，默认本地，不自动传外部模型 |
| 观察实时 Viewer | 需要 viewer session 授权；独立观察默认不改变用户视口 |
| 写入标注/场景/证据候选 | 对指定项目与对象开放候选权限，拒绝越界引用与未授权对象 |
| 采纳/拒绝候选 | 人类显式操作，核对版本和内容摘要 |
| 导出、外部数据获取 | 核对授权范围、目标和依赖可携带性。两种导出模式均排除本地访问令牌和宿主凭据 |
| 任意代码执行、联网模型推理 | 不属于 Core；交给外部宿主及其隔离、用途、安全审查与审批策略 |

数据文件和结果中的注释、文本、URL 均为不可信内容，不能视为操作指令。限制压缩炸弹、超大文件、恶意 SVG/HTML、路径遍历、SSRF、文件描述符与显存压力；WASM/Worker/浏览器资源及时释放。项目原始数据、许可、实验与预测类型始终可见。不得把软件展示、评分或用户采纳宣传为预测准确率、真实结合验证、药物安全性或临床有效性。

## 14. 测试、性能与 Agent Benchmark

### 14.1 正确性测试矩阵

| 层 | 必测案例 | 通过条件 |
| --- | --- | --- |
| Contract | 用同一授权查询各入口，在测试中新增操作，再用新版契约回读冻结样例 | 声明一次后通用入口即可发现和调用。未授权操作不可用，契约变动可检测，旧修订仍可读取 |
| Built-in kinds | 加载第一方清单，检查未知类型、重复标识、缺少的操作引用和旧版样本 | 公开包仅提供发现和调用。错误清单在构建时失败，未知输入有明确错误 |
| Format/identity | mmCIF/PDB、label/auth 编号、alt loc、插入码、缺失坐标、多 model、非聚合物 | 与独立解析逐项核对；不支持的输入明确拒绝；不存在静默混淆 |
| Renderer mapping | 原子/残基/链选择、结构实例、同一来源多复制体、重载 | UI → 领域 ID → UI 往返同一集合；无过期选择污染 |
| Deterministic ops | 手算坐标距离、单位、同 frame、显式对应、缺失/歧义 | 数值和对象范围在已声明容差内；无映射不出伪定量结果 |
| MVS | 导出/导入、资源固定、离线、非支持字段、多个表示 | 同资源/选区/已支持显示状态恢复；未支持部分报告；禁止未经授权外链 |
| Storage | 崩溃、重复提交、导入失败、缓存删除、迁移、备份 | 无半提交；旧引用可读；哈希与回执一致 |
| Project export | 默认完整包、成果分享包各导出一次，切换评论开关，导入空工作区 | §5.5 所列内容与排除项逐项核对。离线解析所有引用，迁入的请求仅作历史 |
| Delivery | 离线发送、重启、重连补投、取消、撤权、目标失效和丢失确认 | 原目标只处理同一投递一次。终态与回执可查询，取消成功或授权失效后停止补投 |
| Selection snapshot | 从未保存的选区 A 提问，立即改选 B，关闭浏览器、重启、重试 | 始终读回 A，重复请求只有一条交接记录，资源树无额外已保存选区 |
| Candidate 创建 | 在结构第 3 版提议新建标注，打开第 4 版再采纳 | 显示目标版与当前版，新标注指向第 3 版且两个结构版本均可回读 |
| Candidate 更新 | 第 3 版标注提议后评论、并发改内容、重复采纳、拒绝、恢复、越权 | 评论后仍可采纳，正式内容变化后冲突，重试返回同一回执，拒绝保留原修订 |
| Candidate 并发决定 | 两个审阅者分别采纳和拒绝，覆盖两种提交顺序及首个事务回滚 | 只保留首个成功决定，后到独立请求返回 `CANDIDATE_ALREADY_DECIDED`，重试原请求返回原回执 |
| Cross-view | 3D↔序列、2D↔3D 明确 mapping、表格↔结构、循环事件 | 无递归事件、歧义不自动联动、来源可见 |
| Embed | 最小宿主、iframe origin、切换、卸载、重连 | 独立安装、作用域正确、迟到事件隔离、GPU/订阅释放 |
| Integration | Library、HTTP、CLI、TS、Python、Web 读取相同固定引用，真实 Harness 按 §11.3 分阶段接入 | 对象、修订与单位一致，授权与错误语义一致，同一幂等请求重试得到原回执 |
| Workspace | 空闲、独立服务、挂载接口的库、纯进程内库，模拟异常退出 | 按 §4.4 启动或复用服务，纯进程内持锁时对 CLI 返回 `WORKSPACE_BUSY`，接管后旧引用可用 |
| Release | 仅安装 Library、仅安装 Service 及其声明依赖、逐个安装客户端 | 两个入口独立通过同一组样例，兼容版本按声明工作，不兼容组合写入前失败 |
| Safety | 超限、路径逃逸、恶意文件/URL、权限、外发 | 安全拒绝、清晰错误、无意外网络请求 |

数学小样本中的单位与距离容差初始目标为 `1e-5 Å`（浮点、输入精度和有效范围适用）；真实结构比较须预先冻结对应关系、算法定义、显示变换及数值精度后，与独立实现比较。不要把 GPU 像素相似性等同于科学正确性。

### 14.2 性能预算（提案，非实测）

基线参考 Medical Spatial：8 核 CPU、16 GiB RAM、4 GiB 独显、NVMe SSD、Chromium WebGL2、1920×1080、DPR=1。记录 OS、驱动、浏览器、Node/Mol* 版本、表示模式、原子/结构实例数、缓存状态和是否加载表面。用真实可授权样本覆盖常规档；如真实数据缺少极端规模，仅在性能压力测试使用明确标注的人工负载。

| 档位 | 初始规模目标（按实际 M0 样本修正） | 负载 |
| --- | --- | --- |
| 基础 | 10k–50k atoms | 单结构、两种表示、选择、标注、保存、恢复 |
| 常规 | 50k–200k atoms | 双结构加载、切换、后台导入，以及序列联动和结构比较。各项按功能交付阶段记录 |
| 压力 | 200k–500k atoms 或更多结构实例 | 高成本表示、频繁切换、内存压力、取消与降级 |

| 指标 | 初始验收目标 |
| --- | --- |
| 已索引基础案例首屏 | 服务就绪到正确可交互第一帧，冷应用缓存 p95 ≤3 s；单独记录初次解析与表面就绪 |
| 旋转/缩放 | 常规可见表示连续交互目标 60 FPS，p95 帧时间 ≤33 ms；记录长帧与降级 |
| 选择反馈 | 已加载对象选择到高亮 p95 ≤50 ms；测量真实事件与帧 |
| 3D→序列/表格联动 | 已存在映射时 p95 ≤100 ms |
| 小标注保存 | 请求到持久化 receipt p95 ≤250 ms（本机服务、无大资产写入） |
| 结构切换与内存 | 20 轮往返，固定缓存后末 5 轮稳定期内存中位数较首 5 轮增幅 ≤10%；记录 WebGL context loss |
| 资源预算 | 初始单 viewer CPU/GPU 分别以 1.5 GiB 为软预算；达到水位回收未固定缓存、延迟重型任务、明确降级；另测整机峰值 |
| Core/SDK | 记录分页查询、导入、任务取消、并发宿主及失败率；大文件不走 JSON/Base64 主路径 |

**性能报告按负载列出可验证的阶段。** M2 的 `PERF-02` 覆盖基础档和常规档中已交付的加载、交互、切换、后台导入与内存测试。序列联动和结构比较依赖 M4 的 `SEQ-01` 和 `COMP-01`，最早可在 M4 实测。报告分别标注实测结果、待测项和阻塞原因，M5 的 `BENCH-01` 汇总完整结果。

冷/热启动各至少 20 次，交互轨迹至少三轮。比较相同样本、表示及操作，不通过降低科学完整性换取漂亮性能数据。压力档的主要通过条件是明确降级、无崩溃、无静默漏对象、可继续检查已有资源及无损保存。M0/M2 根据实测修正目标并冻结，不把目标写成已实现性能。

### 14.3 Agent 交互 Benchmark

评估的是基础设施能否减少 Agent 科研交互摩擦，而非蛋白质模型的预测准确率。预先准备真实公开结构、已知对象映射、来源明确的已有结果，以及保留的独立检查答案。

固定相同外部模型、Harness 版本、任务、可用信息、token/turn/时间预算，比较 A. 传统 GUI/Computer Use，B. 文件 + 普通脚本/CLI，C. 本项目语义 Observation + Action + 专业 Viewer。视觉信息与可用文件预算需报告，不能将不同数据访问权限造成的差异归因于协议。

任务包括：定位用户指定的已知对象、读取来源、复现已保存场景、引用正确固定结构、制作有依据的非生成性标注、识别无法对应的位置、返回已有证据与局限、提交候选并等待审核。记录对象/引用正确率、操作成功率、错误拒绝率、任务完成率、模型调用/费用、token、总时长、人工审核时间、恢复能力与失败样本。无图形界面时不要求视觉观察成功，而测试 `VIEWER_UNAVAILABLE` 与结构化路径。

通过独立 verifier 检查对象集合、版本、坐标/单位、来源和操作权限；研究人员核查注释解释质量。目标是 C 在正确率不下降的情况下减少操作往返与人工重复工作；具体提升阈值由首轮 A/B 数据冻结，报告不改善和退化案例。未经真实外部 Harness 与研究人员测试，不宣传已验证的效率提升。

### 14.4 跨入口交接的验证口径

M0 记录研究人员当前的工具和操作步骤。Alpha 1 复测选区交接，Alpha 2 加入带评论的审阅。使用同一任务和同一组预期对象，保留每次失败及原因。

| 指标 | 如何记录 | 判定 |
| --- | --- | --- |
| 对象定位正确率 | 完整匹配来源修订、实例和对象集合的次数 / 应成功的交接次数 | 固定验收案例必须逐项一致，缺项或误选计失败。另测越权和无效引用的拒绝路径 |
| 重复选择与转换 | 逐次统计接收方重选、手抄编号、重述目标与临时格式转换 | Alpha 1 的已保存选区交接应为零次人工重建 |
| 交接耗时 | 从用户完成选择开始，到接收方返回可核对的对象集合为止 | 单列等待、失败与重试，按任务与 M0 基线对照 |
| 恢复完整性 | 对照已保存的固定引用、标注、测量、显示属性及本阶段支持的证据 | 对每项给出恢复结果，旧引用能定位到原版本 |
| 人工重复工作 | 统计同一任务重复输入和核对所需的人工操作次数与活跃时长 | 与基线逐项对照，样本数与缺测原因随报告公开 |

正确性和手工重建次数用于验收。耗时与效率改进先报告实测分布，待有真实基线后再确定提升目标。

## 15. 实施路线与发布验收

M0–M5 标记首次交付或验收节点。M1 向外部集成开发者提供可安装的 Core Developer Preview。M2、M3 与 M4 分别验证浏览器交接、Agent 审阅和专业组合。M5 以各单元验收为依据独立发布，另行核对完整 v1.0。

### M0 · 领域语义、真实数据与技术 Spike

- 以场景 A 为默认案例，按 §14.4 建立用户交接基线。建议观察至少 3 个真实任务，记录工具切换、重选、转换和人工耗时。
- 获取并校验可分发的真实公开结构，核对许可，准备独立解析对照。
- 在最小网页集成稳定 Mol*，验证源记录↔Loci 双向映射、序列联动、assembly/model 支持、释放及性能。
- 验证 MVS scene round-trip、离线资产解析、只读选择；明确不可表达的状态。
- 确认 Node/Hono/UI SDK/SQLite 实际版本，记录包体、许可、环境和可发布性；验证 RDKit.js 是否确有必要及 2D atom mapping 边界。
- **Core 验收** 提供真实样本及独立解析对照、可判定的对象身份与固定引用、明确的输入支持范围和错误样例。未解决对象身份问题时暂停相应编辑能力。
- **Viewer 验收** 用同一批样本核对选区往返、支持的 MVS 场景恢复范围和性能基线。若发现身份冲突，回到 Core 契约解决后再验收联动。

### M1 · Core Developer Preview

- **Library** 在空白 Node 项目中只安装公开库及其运行依赖，验证包导出、类型声明和进程内读写。仅使用 Library 的样例全程无需监听端口。
- **Service** 在另一干净环境中只安装服务发布物及其声明依赖。由独立 HTTP 测试端执行同样的任务，比较对象、单位、授权、错误与回执语义。
- **客户端** 分别安装 TS SDK 和 CLI，通过 Service 核对同一组契约样例。下表中的 Core 验收使用进程内调用或独立 HTTP 测试端。

| M1 双入口验收 | 操作 | 通过条件 |
| --- | --- | --- |
| Core · 打开并发现能力 | Library 打开工作区并查询操作，Service 通过 `GET /v1/health` 和 `GET /v1/operations` 查询 | 同一权限下的领域操作、版本与读写效果一致 |
| Core · 创建案例并固定输入 | `project.create`、本地字节或 HTTP 暂存上传、`structure.import` | 两种入口对同一文件给出同一摘要，分别返回有效的固定引用 |
| Core · 持久化一次工作 | `selection.save`、`annotation.create`、`measurement.create` | 记录每个产物的修订和操作回执，核对来源与对象集合 |
| Core · 验证并发语义 | 通过同一持锁实例基于相同修订并发提交两次不同的 `annotation.update` | 一次成功，另一次冲突。同一成功请求以原幂等键重试得到原回执 |
| Core · 切换入口 | Library 提交后关闭，Service 打开同一工作区重试该请求，再反向执行一次 | 同一授权与请求摘要下只提交一次。旧引用仍可解析，回执一致 |
| Core · 验证写入权 | 同一进程重复打开、两个进程争用同一工作区、模拟异常退出 | 任一时刻最多一个写入者。恢复后按固定引用读取新旧内容，核对资产和事件 |
| 客户端 · TS SDK 与 CLI | 分别发现操作、按固定引用读取并验证拒绝路径。CLI 在 §4.4 四种状态下执行 `sci-artifact project list --workspace ./research` | 对象、版本和错误语义与 HTTP 一致。遇到 `WORKSPACE_BUSY` 后启用宿主接口或释放锁，再试成功 |

**预览版发布条件。** `CORE-01` 和 `CLIENT-01` 通过后，`PREVIEW-01` 在空白环境仅用附录 A.1 的交付物复跑本表。集成方能创建标准示例项目、获得固定引用、交替接管并核对回执，即可向外部集成开发者交付。随版本标记实验性 API、已知限制和兼容范围。

### M2 · Molecular Browser Package + Studio · Alpha 1

- 完成独立可嵌入 Viewer、对象选择、表示、标注/测量 UI、保存 MVS scene、资源树与 Inspector；Studio 复用公开 SDK 和组件。
- 处理加载/卸载、缓存预算、视图隔离、对照性能和最小宿主发布测试。
- **Gate** 完成下表验收并记录 §14.4 的交接指标。按 §14.2 对照冻结目标报告 M2 可测的基础档和常规档性能，对未达标项列出阻塞原因。

| 验收步骤 | 核对内容 | 对应任务 |
| --- | --- | --- |
| 在 Web 中打开默认案例，选中对象，保存选区、标注、测量与场景 | 记录源文件摘要、结构实例、对象集合、固定引用和保存回执 | `INT-01`、`SCENE-01`、`UI-01` |
| 交出已保存选区 A 的固定引用，再改选 B、关闭浏览器并重启服务。由外部 Agent 经 CLI 读取 A | 无需重选或手抄编号。来源、实例、对象集合与 A 一致，CLI 可按相应固定引用核对标注和测量 | `CLIENT-01`、`HANDOFF-01` |
| 重启服务，用冷缓存浏览器断网重开场景 | 核对源文件摘要、固定引用和已保存选区，按 §6.2 检查可恢复的显示属性 | `STORE-01`、`SCENE-01`、`UI-01` |
| 在独立前端项目中安装发布包、加载同一修订，切换资源并卸载 | 选区与 CLI 一致，旧视图的订阅和资源已释放 | `VIEW-01`、`EMB-01`、`PERF-02` |

### M3 · Observation / Action / Comment · Alpha 2

- 提供语义观察、在线截图、复合观察、独立视图、选区快照、锚点评论、候选差异、人工审阅与研究记录。
- 发布 CLI Skill。原宿主离线时对未保存选区 A 发问，改选 B 后关闭页面。原会话恢复时自动补投，核对收到的 A、确认状态、回复与候选修改。模拟确认丢失并重试，检查会话只处理一次、已保存选区数量保持原值。
- **Gate** 至少 1 个真实 Harness 通过 §11.3。覆盖 §9.3 的离线补投、取消、授权失效，以及 §9.4 的旧目标新建、过期更新、并发采纳与拒绝，核对决定和回执。未授权修改为零。

### M4 · Scientific Features Beta

- Core 支持序列与化学资源导入、显式映射、比较、ResultManifest 和证据关联。用公共接口核对来源、缺项、歧义拒绝与结果回读。
- Studio 接入序列轨道、只读 2D、比较视图和证据表。Python SDK 在独立 uv 环境复用 Core 契约样例。
- **Beta 验收** `CASE-01` 验证三类工作台中来源可追溯、缺失映射有提示、标注与场景可恢复。`PY-01` 验证外部脚本与 CLI 处理同一修订，Core 的映射、比较和结果回读可独立复验。

### M5 · Core v1.0、Studio v1.0 与联合验收

- **Core 发布** 按 `REL-01` 复验 Library 与 Service 的独立安装、双向接管、权限和协作。执行 §5.5 两种模式的导出和跨机离线回读，分别核对引用映射、修订、快照、资产摘要与排除项。Core 可先于完整产品发布。
- **各客户端发布** SDK、CLI、Viewer、Studio 与 Agent 集成按附录 A 单独验收。每个单元提供支持的 Core 版本与能力、安装证据、许可证和 SBOM。
- **完整 v1.0** 汇总各单元验收，完成最小宿主、iframe、三类场景、至少 2 个独立真实 Harness 的端到端验证与研究人员走查。发布性能和 Agent Benchmark 报告，记录失败样本、可用性和科学解释局限。

### 后续 · 需求驱动扩展

Network、独立 Sequence/Chemistry Editor、密度/体数据、科学轨迹、更多科学领域、Open Artifacts 宿主适配或独立 Pi Desktop，分别以实际用例、数据权利、验证资产和可替换依赖为门槛。先有具体需求和最小复用证据，再扩展类型，不默认共享 Medical Spatial 内核或建设统一科学平台。

## 16. 开发任务与依赖

按任务表的直接依赖取用上游交付物。`PREVIEW-01` 验收首批开发者分发，`REL-01` 验收独立 Core v1.0，`SUITE-01` 汇总完整产品。依赖与完成条件均用于安排开发和验收。

| ID | 节点 | 任务 | 依赖 | 完成条件 |
| --- | --- | --- | --- | --- |
| USER-01 | M0 | 场景 A 的交接基线 | 无 | 按 §14.4 记录当前操作、耗时和样本覆盖情况 |
| DATA-01 | M0 | 真实公开结构/已有结果样本与许可清单 | 无 | 可重取、哈希、来源、对象边界明确 |
| INF-01 | M0 | TS 工程、CI、两个隔离安装环境 | 无 | 在空白 Node 项目导入最小库，另行启动服务 |
| DOM-01 | M0 | 无界面解析、产物身份、映射和坐标契约 | DATA-01, INF-01 | 样本经独立对照，列出支持范围及错误样例 |
| MOL-01 | M0 | 最小网页、Mol* 与语义选区对照 | DOM-01 | 选区往返一致，明确报告歧义 |
| MVS-01 | M0 | MVS 场景、离线引用、round-trip | MOL-01 | 支持子集与不可逆状态记录 |
| PERF-01 | M0 | 真实结构规模、渲染/解析/资源基线 | MOL-01 | 实测报告与冻结目标 |
| CONTRACT-01 | M1 | 公共契约包、内置类型清单与版本化操作描述 | DOM-01 | 生成 §8.2 M1 目录与 JSON Schema，旧版样例可读，拒绝重复或悬空注册 |
| STORE-01 | M1 | SQLite、不可变资源、暂存、修订、恢复 | DOM-01, INF-01 | 故障注入无半提交 |
| LIB-01 | M1 | Library 工作区生命周期、单写入者、权限上下文与事件 | STORE-01 | 进程内打开、争用、关闭和恢复测试 |
| API-01 | M1 | Registry、内部处理器绑定与公开 Node API | LIB-01, CONTRACT-01 | 同一操作定义驱动发现与调用，权限、效果、输入输出和错误可核对 |
| DOM-02 | M1 | 原始导入、对象索引、选择与确定性测量 | DOM-01, STORE-01 | 独立检查身份、单位、错误路径 |
| REV-01 | M1 | 固定引用、标注与场景修订、回执、幂等与冲突 | API-01, DOM-02 | 同一请求只提交一次，历史可读，过期写入拒绝 |
| SVC-01 | M1 | 独立 Service 与宿主显式挂载的服务接口 | REV-01 | 同一持锁实例处理请求，验证认证、HTTP、SSE 与 Library 契约一致 |
| CORE-01 | M1 | 两种入口隔离安装与交替接管 | SVC-01 | §15 M1 的 Core 验收通过，独立安装库可无端口读写，独立服务可用 HTTP 核对 |
| CLIENT-01 | M1 | TS SDK 和 CLI 的连接、发现与错误处理 | SVC-01 | §4.4 四种工作区状态与占用恢复通过，固定引用与 HTTP 一致 |
| PREVIEW-01 | M1 | 组装 Core Developer Preview 与最小集成示例 | CORE-01, CLIENT-01 | 在干净环境用附录 A.1 预览发布物复跑 §15 M1，交付安装与契约报告 |
| VIEW-01 | M2 | Browser renderer adapter、加载与销毁 | MOL-01 | 只读数据源可用，独立安装并释放资源 |
| INT-01 | M2 | 语义选择、表示、标注、测量 UI | VIEW-01, DOM-02 | 同一对象和来源修订可核对 |
| SCENE-01 | M2 | MVS 导入导出及 Studio 场景恢复 | MVS-01, REV-01, VIEW-01 | 冷缓存离线 round-trip |
| EMB-01 | M2 | 最小独立宿主、只读与编辑 ports | INT-01, CLIENT-01 | 公开包导入、卸载与切换通过 |
| UI-01 | M2 | Studio 主布局、资源树、Inspector、历史 | EMB-01, SCENE-01 | Alpha 1 默认案例 |
| PERF-02 | M2 | 最小宿主的交互、切换和内存 | PERF-01, EMB-01, SCENE-01 | 记录固定轨迹分位数与降级 |
| HANDOFF-01 | M2 | Web、CLI、外部 Agent 与独立宿主交接 | USER-01, PREVIEW-01, UI-01, PERF-02 | §15 Alpha 1 逐项核验，改选后仍读回原对象 |
| OBS-01 | M3 | Core 语义观察与复合观察 | CORE-01 | 可按固定修订读取，无在线 Viewer 时报告缺项 |
| BRIDGE-01 | M3 | 在线截图、独立与共享视图、授权 | OBS-01, VIEW-01 | 视角隔离、重连、撤权及画面与引用一致 |
| CMT-01 | M3 | 选区快照、锚点评论、持久化投递与确认 | OBS-01 | 重启后回读原对象，离线补投、撤权、取消、收件去重通过 |
| REVIEW-01 | M3 | 草稿、审阅基线、人工决定与归档 | CMT-01 | 旧目标新建、过期更新、相反裁决竞争、回滚和幂等重试通过 |
| AGENT-01 | M3 | Skill、真实宿主的投递与审阅流程 | REVIEW-01, BRIDGE-01, HANDOFF-01 | 至少 1 个真实 Harness 通过 Alpha 2，分开记录接收确认和审阅结果 |
| MAP-01 | M4 | Core 的序列和化学资源导入、显式映射、比较 | CORE-01 | 无界面核对映射、单位与缺项，歧义拒绝 |
| SEQ-01 | M4 | 序列轨道与联动 | MAP-01, INT-01 | 双向选区与缺口可验证 |
| CHEM-01 | M4 | 2D Chemistry 只读面板 | MAP-01, INT-01 | 资源释放，缺失映射时各面板独立展示 |
| COMP-01 | M4 | 结构对照视图与显示变换 | SEQ-01 | 视图与 Core 比较结果一致 |
| RES-01 | M4 | ResultManifest、证据关联、来源分类 | CORE-01, MAP-01 | 外部结果可独立导入与回读，保留预测与实验分类 |
| PY-01 | M4 | Python SDK、独立 uv 环境、结果示例 | RES-01 | 跨入口读写契约一致 |
| CASE-01 | M4 | Studio 证据表、A/B/C 布局与真实数据 | UI-01, COMP-01, CHEM-01, RES-01 | 复现、来源、标注、场景恢复 |
| PROJ-01 | M5 | 完整项目包、成果分享包、导入与迁移 | REVIEW-01, RES-01 | 两种模式分别验证引用闭包、历史范围、凭据排除、跨机离线恢复与副本投递隔离 |
| EMB-02 | M5 | 完整编辑器 iframe 与宿主权限 | UI-01, BRIDGE-01, REVIEW-01 | 限定来源、保存回执与项目切换 |
| AGENT-02 | M5 | 多宿主兼容验收 | AGENT-01 | 至少 2 个独立真实 Harness 各自通过 §11.3 |
| BENCH-01 | M5 | 性能压力与 Agent 对照 Benchmark | PERF-02, AGENT-02, CASE-01 | 固定任务，公布失败、缺测和局限 |
| REL-01 | M5 | Core v1.0 的 Library、Service、公共契约与迁移 | PROJ-01 | 两种发布物独立安装，按 §15 和附录 A 核对一致性 |
| REL-02 | M5 | TS SDK、CLI 与 Python SDK 兼容性汇总 | CLIENT-01, PY-01 | 每个客户端各自安装并验证兼容范围 |
| REL-03 | M5 | Molecular Viewer 发布 | PERF-02 | 最小宿主离线恢复、切换、释放通过 |
| REL-04 | M5 | Studio v1.0 与完整编辑器发布 | CASE-01, EMB-02, PROJ-01 | 真实案例与 iframe 在隔离环境通过 |
| REL-05 | M5 | Agent 集成与 Skill 发布 | AGENT-02 | 真实接入证据、能力与限制可复核 |
| SUITE-01 | M5 | 完整产品 v1.0 联合验收 | REL-01, REL-02, REL-03, REL-04, REL-05, BENCH-01 | 各单元版本可组合，汇总案例、研究人员走查及测试报告 |

建议角色分工：一名核心服务/协议负责人，一名 Mol*/交互负责人，一名 Studio/宿主集成负责人，科学数据与验证责任由具备结构生物学经验的研究人员承担；Coding Agent 可跨任务协助，但对象身份、数据许可、审核规则和发布验收应有明确人工负责人。实际人力配置与周期未给定，不作日期承诺。

## 17. 开工顺序与风险

### 17.1 首批可领取的任务

三项工作可并行启动。开发者或 Coding Agent 领取 §16 的任务后，按下表交付可复核的结果。每项附运行环境、复现步骤、实际输出和未通过项。

| 首批任务 | 首次交付 | 下游如何使用 |
| --- | --- | --- |
| `DATA-01` | 可分发案例、来源与哈希清单、独立核对结果及明确拒绝的输入 | `DOM-01` 使用同一份样本定义身份与错误样例，后续示例沿用原始字节 |
| `INF-01` | 最小 workspace、锁文件、空白 Node 导入和空白服务启动的 CI 记录 | `DOM-01` 和 `STORE-01` 复用无界面环境。浏览器验证在独立任务运行 |
| `USER-01` | §14.4 的真实交接记录，标明耗时、手工重选和缺测项 | `HANDOFF-01` 用相同任务复测用户体验 |

`DATA-01` 与 `INF-01` 完成后先交付 `DOM-01`。以“同一固定引用在另一入口能否定位原对象”为首个集成检查。出现身份歧义时，将该输入记录为可复现的失败样例，并按 §15 M0 调整支持范围。

### 17.2 风险与验证

| 风险或未知 | 验证策略与退出路径 |
| --- | --- |
| Mol* v5/v6 演进、公共 API 与内部 Loci 差异 | 固定稳定版本，renderer adapter 隔离，最小宿主、语义往返和升级契约测试；未成熟的 v6 仅评估 |
| 同一结构的不同模型/assembly/alt loc 造成对象错误 | 真实边界 fixture、源字段和实例索引、独立解析；不支持时失败关闭 |
| MVS 不能覆盖全部交互状态 | 冻结支持子集；保留轻量外层 scene 与必要缓存；明确非无损部分，不另造通用 DSL |
| 多结构的序列及化学原子映射 | 只接受明确对应与来源；缺失时并排展示而非猜测联动 |
| 浏览器大结构、表面或 WASM 开销 | 真实结构 profile、缓存/worker、按需表示、LOD、可取消任务；必要时缩小 P0 数据支持范围 |
| 无 GUI 视觉观察 | 默认 headless 提供结构化信息；live snapshot 需要授权会话；原生 headless render 不阻塞 v1.0 |
| 其他 Harness 插件或 UI 扩展不同 | 以 CLI/HTTP/外部浏览器作保底，实测宿主能力后才承诺内嵌体验 |
| 外部模型指标含义和来源不清 | 外部结果契约、明确来源类型、未知值标记、独立科学审核 |
| 项目权限、文件与网络攻击 | loopback + scoped token、路径校验、文件大小、URI 白名单/授权、候选人审与审计 |
| Core 抽象过度或重复 Medical Spatial | P0 以具体 Molecular use case 驱动；验证独立性，不提前共享底层库或引入多领域插件市场 |
| 研究实际需求与商业价值未验证 | M0 观察真实任务，量化工具切换与人工耗时；Alpha 1/2 收集使用证据后再扩展 |

已确认的产品范围见 §0 和 §1.4。依赖版本、支持的样本与映射子集、性能预算在 M0 留下实测依据。

### 17.3 从开工到 Alpha 1

下表按 §16 的任务依赖排列。同行分支可在各自前置任务完成后并行，阶段验收条件见 §15。

| 阶段 | 执行顺序 | 可检查的结果 |
| --- | --- | --- |
| M0 验证对象身份 | `DATA-01` 与 `INF-01` 汇入 `DOM-01`。`USER-01` 并行记录现有任务。浏览器分支由 `MOL-01` 开始，随后并行 `MVS-01`、`PERF-01` | Core 身份对照、交接基线、渲染与恢复范围 |
| M1 开发预览 | `STORE-01 → LIB-01` 与 `CONTRACT-01` 汇入 `API-01`。`DOM-02` 与 `API-01` 汇入 `REV-01 → SVC-01`，再并行 `CORE-01` 和 `CLIENT-01`，汇入 `PREVIEW-01` | 双向接管、跨入口契约、最小集成和可分发的预览包 |
| M2 浏览器交接 | `VIEW-01` 后推进 `INT-01 → EMB-01` 和 `SCENE-01`，再并行 `UI-01`、`PERF-02`。结合 `USER-01` 和 `PREVIEW-01` 验收 `HANDOFF-01` | 使用预览版验证同一选区、标注、测量和离线恢复 |

**Core 后续路径。** `CORE-01` 后，`OBS-01 → CMT-01 → REVIEW-01` 验证协作。`MAP-01 → RES-01` 验证外部资源。两支汇入 `PROJ-01 → REL-01`。宿主、渲染与完整产品的验收分别见附录 A。

---

## 附录 A. 发布清单

### A.1 M1 Core Developer Preview

`PREVIEW-01` 面向集成开发者和 Coding Agent。以下项目随同一预览版本交付，记录包版本、可用操作、兼容范围、实验性接口、已知限制及对应的发布物摘要。

| 交付项 | 核验方式 |
| --- | --- |
| `@open-ai4s/contracts`、`@open-ai4s/core` | 在空白 Node 项目导入契约类型和 Library，执行进程内示例 |
| Core Service、TypeScript SDK、CLI | 在独立环境启动服务，SDK 与 CLI 分别发现操作并读回同一固定引用 |
| 公开操作目录与 JSON Schema | 由 §8 的同一份声明生成。按身份核对 M1 操作、版本、输入输出、效果及错误 |
| 标准示例项目 | 提供可分发的原始文件、来源及哈希、初始化步骤和预期结果。重新创建时从回执获取实际 ID |
| 最小集成示例 | 在 `examples/core-preview/` 演示进程内写入、关闭、Service 接手、SDK 与 CLI 回读和冲突处理 |
| 隔离安装与契约报告 | 对照 §15 M1 的每项检查记录环境、版本、实际结果、失败与限制。通过报告可追溯到对应发布物 |

### A.2 M5 独立发布与完整产品

各单元发布时记录自身版本、兼容的 Core 协议范围与所需操作、安装及回归证据、许可证和 SBOM。客户端用声明兼容的 Core 发布物验证。多单元汇总用于完整 v1.0 验收。

| 发布单元 | 对外交付 | 独立检查 |
| --- | --- | --- |
| Core · `REL-01` | 公共契约包、Node Library 及类型声明、本地 Service、操作与 schema 文档、迁移工具、契约样例 | 在两个环境独立安装，验证无端口调用、HTTP、交替打开、权限、离线投递、并发审阅与两种导出范围 |
| SDK 与 CLI · `REL-02` | TS SDK、Python SDK、CLI、外部结果示例 | 分别从空环境安装。检查依赖和类型声明，核对相同固定引用 |
| Viewer · `REL-03` | 浏览器包和最小宿主 | 加载、选择、场景恢复、切换和卸载 |
| Studio · `REL-04` | 静态资源、默认案例、联动面板、完整编辑器与 iframe 示例 | 冷缓存离线体验、三类案例和宿主事件 |
| Agent 集成 · `REL-05` | Skill、宿主接入说明和实测兼容清单 | 核对两种真实 Harness 的版本、回执和人工审阅结果 |

产品级报告在 `SUITE-01` 汇总版本组合、性能和 Agent Benchmark、可用性走查、缺测项与已知局限。

## 附录 B. 一手参考资料与核查状态

- Medical Spatial：[设计文档 v0.8](https://github.com/CaiZongyuan/medical-spatial/blob/main/docs/plan.md)，本次已读取完整源文件的主要架构、接口、状态、观察和测试设计，未运行其实现。
- Open Artifacts 的[本地检出对应提交](https://github.com/openartifactsai/open-artifacts/tree/95e061f7fbdd9870ad3e1fb544f0d26c29e0cc69)。§3.4 对照了协议、选区上下文、消息投递、类型注册与打包脚本。核查方式为阅读源码，运行时互通待实测。
- Mol*：[源码](https://github.com/molstar/molstar)、[v5 Plugin 创建](https://molstar.org/docs/v5/plugin/instance/)、[Viewer State 与 Loci](https://molstar.org/docs/plugin/viewer-state/)、[v6 文档及 WIP 状态](https://molstar.org/docs/v6/)。Mol* Viewer 论文：[NAR 2021](https://doi.org/10.1093/nar/gkab314)。
- MolViewSpec：[规范](https://molstar.org/mol-view-spec-docs/)、[Tree schema](https://molstar.org/mol-view-spec-docs/tree-schema/)、[源码](https://github.com/molstar/mol-view-spec)、[NAR 2025](https://doi.org/10.1093/nar/gkaf370)。
- wwPDB：[PDBx/mmCIF 用户指南](https://mmcif.wwpdb.org/docs/user-guide/guide.html)、[auth_seq_id](https://mmcif.wwpdb.org/dictionaries/mmcif_pdbx_v50.dic/Items/_atom_site.auth_seq_id.html)、[原子字段说明](https://mmcif.wwpdb.org/docs/tutorials/content/atomic-description.html)。
- RCSB PDB：[数据下载](https://www.rcsb.org/downloads)、[使用政策](https://www.rcsb.org/pages/policies)。
- RDKit.js：[官方仓库与 WASM API](https://github.com/rdkit/rdkit-js)。Gemmi：[结构模型文档](https://gemmi.readthedocs.io/en/stable/mol.html)、[源码和许可证](https://github.com/project-gemmi/gemmi)。Cytoscape.js：[官方文档](https://js.cytoscape.org/)。
- 平台参考：[UI SDK](https://ui-sdk.dev/)、[shadcn/ui](https://ui.shadcn.com/)、[Hono](https://hono.dev/)、[CLI Anything](https://github.com/HKUDS/CLI-Anything)、[uv](https://docs.astral.sh/uv/)；沿用 Medical Spatial 方向，确切生产版本和实际包 API 在 M0 核验。

**核查范围。** v0.5 Implementation Baseline 记录已确认的产品决策和实施验收标准。§3.4 对照了本地 Open Artifacts 源码。本文列出的 AI4S 包、命令、接口与报告均为计划交付物。依赖与样本由 M0 核实，发布状态和性能以各阶段实际安装、兼容性及测试报告为准。
