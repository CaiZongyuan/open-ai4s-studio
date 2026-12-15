# Open AI4S Studio

先读 [PM 入口](docs/plan.md)和[实施规格](.scratch/open-ai4s-studio/spec.md)。用 v0.5 计划、六项 ADR 和选定的 A 版工作台核对本票范围。Core Library 与 Service 共用操作契约和工作区写入权。

## Agent skills

### Issue tracker

本仓库使用本地 Markdown 追踪器。见[追踪器约定](docs/agents/issue-tracker.md)和[正式票据清单](.scratch/open-ai4s-studio/breakdown.md)。

### Triage labels

[分诊标签](docs/agents/triage-labels.md)描述需求就绪程度。PM 按实际集成结果核对所有直接阻塞和负责人。

### Domain docs

采用单一领域上下文。见[领域资料](docs/agents/domain.md)。

## 并行开发

PM 使用[调度清单](.scratch/open-ai4s-studio/dispatch.json)和[交接手册](.scratch/open-ai4s-studio/pm-handoff.md)分派任务。每张票使用独立分支及主仓库 `.worktrees/` 下的工作树。由 PM 在集成分支维护领取和验收状态，开发者交付候选提交与可重放证据。每阶段通过后执行对应的 [Ship 视频票](.scratch/open-ai4s-studio/ship.md)，交付真实录屏、中文配音、同步字幕和章节索引。
