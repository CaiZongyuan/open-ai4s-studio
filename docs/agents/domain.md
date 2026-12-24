# Domain docs · 单一领域上下文

1. 开始任务时先读根目录的[领域词汇表](../../GLOSSARY.md)和[技术计划](../open-ai4s-studio-plan.md)中涉及本票的章节。标题、接口说明、验收与测试沿用统一术语。
2. 从[实施规格](../project/spec.md)定位对应 US、实现决策和测试要求。对照[工作台 A](../references/studio-a.png)复核交互，三类研究案例共用该布局。
3. 读取相关 ADR。若实施准备改变已采纳决策，明确指出 ADR 编号、原约束、原因和受影响的调用方，交由 PM 协调。

| 主题 | 决策记录 |
| --- | --- |
| 独立安装与发布 | [ADR-0001](../adr/0001-core-as-product.md) |
| 产物修订与协作 | [ADR-0002](../adr/0002-artifact-revision-and-collaboration.md) |
| Library 与 Service | [ADR-0003](../adr/0003-core-library-and-service.md) |
| 选区快照与交接 | [ADR-0004](../adr/0004-selection-snapshot-at-handoff.md) |
| 完整项目与成果分享 | [ADR-0005](../adr/0005-project-export-modes.md) |
| 公开操作与类型边界 | [ADR-0006](../adr/0006-operation-contract-and-built-in-kinds.md) |
| Core 嵌入与 Studio/Open Artifacts | [ADR-0007](../adr/0007-core-studio-and-open-artifacts-boundary.md) |
| 成熟开源引擎分层复用 | [ADR-0008](../adr/0008-layered-open-source-reuse-boundary.md) |
