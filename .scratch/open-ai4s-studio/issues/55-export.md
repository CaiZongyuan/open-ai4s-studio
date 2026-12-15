# 55: 从同一项目生成完整包和成果分享包

**What to build:** 研究负责人可以选择可迁移与可交付的内容范围，从而在复现所需依赖和讨论隐私之间作明确选择。

**Blocked by:** 41 按原始版本回看一次已审阅交接、51 将有来源的证据关联到精确结果行

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** export

**Integrated commit:** 1d0660551ac63290ee5a23c265750a48b7119611

**阶段** M5 · PROJ-01 · US-55  
**验收依据** 计划 v0.5 §5.5、§13.2、§15 M5，Spec D10 · T1、T3  
**负责范围** 项目导出

## 入口与交付边界

同一项目准备旧版场景、讨论快照、草稿、已拒和待审候选、正式证据与资产。默认完整导出，再选择固定成果以分享方式导出两次切换评论选项。

本票主责的公开操作为 `project.export`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 完整包保留全部内容和协作历史，分享包只包含选定正式内容与必要历史，附带评论时带齐对应快照。
- [x] 两种模式均排除本地令牌和宿主凭据。
- [x] 导出期间并发编辑应固定一致的状态。
- [x] 缺依赖、无授权、不可分发或取消时报告具体阻塞并保持源项目完整，不能发布半包。
- [x] 在隔离工作区检查完整和分享两种范围，独立遍历固定引用并逐一解析。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

三份清单的逐项差异、摘要、引用闭包校验及故障点记录。展示同一场景引用旧版的依赖追溯。

主责边界为项目导出。隔离输入、输出、暂存与副本身份，迁移旧版使用只读样例副本。

直接下游为 56 在另一台离线机器恢复项目及历史。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 5094c526348992d5b512b98e2fe5f8cd5f02d742 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 301649d374b5da775a049d849df3ac4594fe4fe1 Check full and scoped packages, cancellation, original IDs and asset closure.

2026-12-15 PM integrated 301649d374b5da775a049d849df3ac4594fe4fe1 PM independently checked 3 package scopes and interrupted publish failures. CI 49655818261. Integrated 44 tests on 1d06605; Library AbortSignal, in-memory snapshot.
