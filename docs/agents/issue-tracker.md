# Issue tracker · 本地 Markdown

每个项目使用 `.scratch/<feature>/`。Open AI4S Studio 的[父规格](../../.scratch/open-ai4s-studio/spec.md)、[编号索引](../../.scratch/open-ai4s-studio/breakdown.md)、[依赖图](../../.scratch/open-ai4s-studio/dispatch.json)和[票据目录](../../.scratch/open-ai4s-studio/issues)均随集成基线提交。

## 票据与索引

- 每张票一个 `issues/NN-slug.md` 文件。票号保留前导零，按依赖顺序分配。引用票号时同时写明所属项目。标题、端到端目标、直接阻塞、分诊标签与可勾选验收条件均在票面。
- `Blocked by` 对应依赖图的 `blockedBy`，反向索引为 `unblocks`。更新依赖时同一提交同步修改票面、编号清单和 JSON。`initialFrontier` 仅记录首发时的第一批票。
- 追加讨论和证据到票尾的 `## Comments`，记录日期、角色、候选提交、集成提交与复核结果。涉及新范围时先核对原始计划及 ADR。父规格保留独立状态。

## PM 领取规则

以集成分支的票面为准。`Status` 采用[分诊词表](triage-labels.md)。`Progress` 使用 `open`、`claimed`、`in-review`、`integrated`。`Owner` 初始为 `unassigned`。`Integrated commit` 在实际集成通过后填写可复核的完整提交号。

1. 从集成根读取当前票面。状态为 `ready-for-agent`、进度为 `open`、尚无负责人、直接上游均为 `integrated` 且集成提交仍在当前基线上，才可领取。同步核对共享资源。
2. 由 PM 单点登记负责人和 `claimed`，记录领取所用的基线，随后按[并行开发手册](../../.scratch/open-ai4s-studio/pm-handoff.md)创建工作树。子工作树里的票面是领取时的快照。
3. 候选提交后进入 `in-review`。独立复核、集成和重放通过后，在后续状态提交中记录被验证的集成 SHA、勾选验收项、更新为 `integrated` 并解除相应阻塞。回退时重算受影响下游。
