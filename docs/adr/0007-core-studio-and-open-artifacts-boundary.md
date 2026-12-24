# Core 独立嵌入边界与 Studio 伴生集成 Open Artifacts

Open AI4S Studio 同时服务两类用户：将科研产物能力嵌入自有应用或 Agent 系统的集成方，以及希望在一个平台内一站式完成 AIDD 研究分析与汇报的科研人员。我们延续 [ADR-0001](0001-core-as-product.md) 与 [ADR-0003](0003-core-library-and-service.md)，将 **Core**（含契约、本地内核/服务、TS/Python SDK、CLI、Skill 与独立可嵌入的科研视图包）保持为完全独立、对 Open Artifacts 零依赖的主产品；将 **Studio** 定位为独立的科研工作台平台（含研究目录首页与多视图组合工作台），并以**可选伴生集成**的方式在 Studio 内引入 [Open Artifacts](https://github.com/openartifactsai/open-artifacts)，承接科研报告（`docs`）、组会演示（`slides`）、自定义分析看板（`data`）和长尾交互页（`page`）。

## Considered Options

- **将 AI4S 科研视图直接做成 Open Artifacts 插件（`.oatype`），放弃独立 Studio**：能直接借用 Open Artifacts 的分发和宿主插件，但会把科学语义内核绑死在通用办公运行时上，且难以支撑单屏多视图共享单一 Core 权威修订与选区。
- **以 Open Artifacts Daemon + Shell 作为 Studio 底座**：能复用其现成的十余款 Agent 宿主插件，但导致 Studio 无法脱离 Open Artifacts 离线轻量启动，并引入双存储/双状态源冲突与上游耦合。
- **在 Studio 内自研自由 HTML `page` / 报告 / 幻灯片编辑器**：重复造 Open Artifacts 已经做得很完整的通用办公与长尾看板轮子，分散 AIDD 科研核心精力。

## Consequences

- Core 及其独立视图包（`@open-ai4s/molecular-viewer`、轻量视图包）可在无 Open Artifacts、无特定 Agent Harness 的环境下独立安装并嵌入第三方产品。
- Studio 可零外部依赖离线秒开完成核心 AIDD 浏览、对比、批注、审阅与出图；启用 Open Artifacts 伴生集成时，通过固定引用与导出的资产（高清图、筛选表、证据）生成汇报或自定义看板，并保留从报告回跳原分子场景的溯源链接。
- 未来可按需反向提供一个轻量 `.oatype` 封装，使已有 Open Artifacts 用户也能预览或打开 AI4S 科研场景，而不改变 Core 的权威写入边界。
- 面向 Stage 2 首次正式公开发行（M11），确立第一方代码的目标开源许可为 **Apache-2.0**（与 Open Artifacts 一致，兼容 Mol* MIT 与 OpenChemLib/RDKit BSD-3-Clause）；公开数据与外部结果保留各自原始许可元数据，不再硬编码单一许可白名单。
