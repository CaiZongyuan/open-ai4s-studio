# Open AI4S Studio · PM 入口

技术基线为 [Open AI4S Studio Plan v0.5](open-ai4s-studio-plan.md)，2026-12-15。此页为 PM 导航，后续计划变更统一写入上述正文。当前视觉选择是 **A 版三栏工作台**。M0 至 M5 每阶段交付详细实录、中文讲解和同步字幕。

## 领取任务前

1. 阅读[实施规格](../.scratch/open-ai4s-studio/spec.md)、[领域词汇表](../GLOSSARY.md)与[架构决策](adr/0001-core-as-product.md)。其余决策见正文 §2。
2. 用[编号分解与原计划反查](../.scratch/open-ai4s-studio/breakdown.md)选择目标。本地追踪器已正式发布 61 张开发与验收票和 6 张 Ship 票。每张独立票面含直接阻塞、角色、输入、验收、反例和证据。
3. 按[并行开发手册](../.scratch/open-ai4s-studio/pm-handoff.md)与[追踪器约定](agents/issue-tracker.md)核对集成提交、领取状态和[依赖清单](../.scratch/open-ai4s-studio/dispatch.json)。每票使用独立分支及 `.worktrees/` 下的工作树。未合入的上游票按实际状态登记。
4. 按[Ship 制作与复核手册](../.scratch/open-ai4s-studio/ship.md)在各阶段验收后录制。技术结果、集成状态与成片状态逐项记录。

## 已确认的交付边界

Core Library 与 Core Service 共享操作与写入权。M1 提前交付独立 Developer Preview，M2 引入 A 版与可嵌入 Viewer，M3 完成至少一个真实宿主的交接和人工审阅，M4 用同一工作台展示三类资料组合，M5 复查两个独立真实宿主并分别验收五个发行单元。

## A 版视觉基线

原型分支 `prototype/studio-ui`，提交 `30f7a98cf3efee3e02e63eabd18db47f2e5a349b`。参考画布比例、面板关系、链和配体色彩、工具位置与检查器。正式产品移除底部 A/B/C 切换器，使用真实固定引用、来源、权限与操作回执。计划中的场景 A、B、C 是三类研究资料展示任务，均沿用下图的工作台。

![A 版工作台，包含左侧资源树、中央三维视图、右侧检查器和底部序列轨道](references/studio-a.png)
