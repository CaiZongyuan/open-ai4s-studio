# Open AI4S Studio · PM 入口

- **当前开发阶段（Stage 2 · M6–M11）**：技术路线见 [Stage 2 规划（M6–M11）](stage2-plan.md)，父规格见 [Stage 2 实施规格](project/stage2-spec.md)（对应 [GitHub Issue #69](https://github.com/CaiZongyuan/open-ai4s-studio/issues/69)）。开源复用决策见 [Stage 2 源码调研](research/stage2-reuse-audit.md) 与 [新功能评估与复用指南](feature-development.md)。当前已优先拆解 **M6（票号 70–76）**，待 M6 过门禁后再分批拆解 M7–M9。
- **Stage 1 历史基线（M0–M5 · `1.0.0-rc.1`）**：见 [Open AI4S Studio Plan v0.5](open-ai4s-studio-plan.md)（2026-12-15）与 [Stage 1 实施规格](project/spec.md)。M0–M5 共 67 张票（01–67）均已在基线 `f0ca7e1` 完成技术集成并保留历史记录；真实科研人员签收与 **Apache-2.0** 首次正式公开 `v1.0` 发行统一纳入 Stage 2 M11 门禁。

当前视觉基线沿用 **A 版三栏工作台**，并在 Stage 2 扩展为「研究目录首页 + 组合工作台」。完整中文配音 Ship 实录聚焦 **M7、M10、M11** 三个关键对外里程碑；M6、M8、M9 以自动化验证报告与关键操作复现录屏入账。

## 领取任务前

1. 阅读当前阶段的[实施规格](project/stage2-spec.md)（Stage 1 历史见[P0 规格](project/spec.md)）、[领域词汇表](../GLOSSARY.md)与[架构决策](agents/domain.md)（ADR-0001 至 ADR-0008）。
2. 用[编号分解与依赖总表](project/breakdown.md)选择目标。Stage 1 已集成 67 张票（01–67）；Stage 2 首批发布 M6 共 7 张票（70–76，其中 76 标为 `ready-for-human`，68/69 对应 GitHub Stage 1/2 父规格）。每张独立票面含直接阻塞、角色、输入、验收、反例和证据。
3. 按[并行开发手册](project/pm-handoff.md)与[追踪器约定](agents/issue-tracker.md)核对集成提交、领取状态和[依赖清单](project/dispatch.json)。每票使用独立分支及 `.worktrees/` 下的工作树。未合入的上游票按实际状态登记。
4. 涉及引入或替换开源依赖、视图组件或解析引擎时，先对照[新功能评估与复用指南](feature-development.md)与[Stage 2 源码调研](research/stage2-reuse-audit.md)。
5. 按[Ship 制作与复核手册](project/ship.md)在关键里程碑验收后录制。技术结果、人工走查、集成状态与成片状态逐项分别记账。

## 已确认的交付边界

- **Core（主产品 · 独立可嵌入）**：Core Library、Core Service、Contracts、TS/Python SDK、CLI、Skill，以及独立可嵌入的 `@open-ai4s/molecular-viewer` 与轻量科研视图包（`@open-ai4s/artifact-views`）。对 Open Artifacts 与任何特定 Agent Harness 保持零依赖，可嵌入第三方科研软件、ELN 或 Agent 产品。
- **Studio（独立科研平台）**：面向研究人员一站式完成 AIDD 任务（研究目录首页 + 本地文件拖放即用 + 组合工作台 + 候选审阅），以可选伴生方式集成 Open Artifacts 承接科研报告（`docs`）、演示（`slides`）、自定义看板（`data`）与自由页（`page`）。
- **分期演进**：M0–M5 已建成技术基线（`1.0.0-rc.1`）；M6 打通任意真实结构数据接入、多版本契约与性能基线；M7–M9 交付专业 3D、序列/MSA/化学、科学矩阵与结果表；M10 升级 Studio 首页、组合场景、Open Artifacts 伴生集成与多宿主 Agent 体验；M11 完成真实 AIDD 三场景、真人科研人员签收与 Apache-2.0 正式 `v1.0` 发布。

## A 版视觉基线

[原型 30f7a98](https://github.com/CaiZongyuan/open-ai4s-studio/tree/30f7a98cf3efee3e02e63eabd18db47f2e5a349b)。参考画布比例、面板关系、链和配体色彩、工具位置与检查器。正式产品移除底部 A/B/C 切换器，使用真实固定引用、来源、权限与操作回执。计划中的场景 A、B、C 是三类研究资料展示任务，均沿用下图的工作台。

![A 版工作台，包含左侧资源树、中央三维视图、右侧检查器和底部序列轨道](references/studio-a.png)
