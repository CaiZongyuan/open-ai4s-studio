# 41: 按原始版本回看一次已审阅交接

**What to build:** 研究负责人可以从决定回到观察、操作和输入，从而独立核查当时的上下文。

**Blocked by:** 40 处理旧目标、版本冲突和并发相反决定

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** archive

**Integrated commit:** 93e58b44b808cbbffd310b0834022ec485070f06

**阶段** M3 · REVIEW-01 · US-41  
**验收依据** 计划 v0.5 §5.4、§9.4、§13.2，Spec D08 · T1、T3  
**负责范围** 研究记录

## 入口与交付边界

显式归档已完成和被拒的交接，关联固定输入、观察、提议、决定、回执和外部运行标识，作为独立研究记录回读。

本票主责的公开操作为 `record.archive`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 重启后按原版查看，正式目标修订不变。
- [x] 记录标明观察缺项，可核对证据来源及审阅人，回放全程只读。
- [x] 对缺失或无权读取的引用列出可见范围和原因。
- [x] 回放无重新投递、重新计算或重复归档，记录不含外部完整会话。
- [x] 候选提交者和审阅者分开执行，用回执及历史核对正式内容变化。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

一份可回放的引用链、前后版本和外部调用计数。演示从结果反查原快照。

主责边界为研究记录。使用独立审阅身份及可恢复工作区，公共历史接口变化与修订主责协调。

直接下游为 42 在 A 版检查器内完成提问和原位审阅、55 从同一项目生成完整包和成果分享包、57 在受限宿主里打开并保存完整编辑器。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed f8ba35db3c5778a59b0aa1907780b53d0c70651e Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 3e24c50ae41ece238090b0f5591b0182fe991d9d Read-only replay and retention review.

2026-12-15 PM integrated 3e24c50ae41ece238090b0f5591b0182fe991d9d PM independent and integration replay of accepted/rejected records, read-only original observation, and restricted fields. CI 49644719131. 9 tests at 93e58b4.
