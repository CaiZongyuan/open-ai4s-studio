# 10: 将一次导入完整保存并在中断后恢复

**What to build:** 本地研究人员可以重新打开工作区时取得所有已提交材料，从而中断导入后仍能信任已有结果。

**Blocked by:** 04 让同一对象在重载后仍能被准确指出、03 让空白 Node 工程和独立服务分别启动

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** atomic-store

**Integrated commit:** fda60f6dc1ff8fb158472c1765675887f1814aef

**阶段** M1 · STORE-01 · US-10  
**验收依据** 计划 v0.5 §4.3–4.4、§5.4，Spec D02、D04 · T1、T3  
**负责范围** 项目存储

## 入口与交付边界

从最小本地调用端创建项目，暂存带摘要的原始文件与衍生索引，提交后读回字节和引用。覆盖两个项目复用相同资产。

相应的计划完成条件为“故障注入无半提交”。

## Acceptance criteria

- [x] 相同字节可复用，逻辑产物独立。
- [x] 删去可重建缓存后重开仍可按固定引用读取，已提交回执与资产匹配。
- [x] 分别在文件就位前、就位后与事务提交后停止进程。
- [x] 恢复后只能看到完整旧状态或新状态，按保留期回收孤立资产时仍被引用的内容保留。
- [x] 独立进程加故障中断，再从公开入口重开同一工作区对账。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

三次故障点的提交前后清单、摘要与回执。拍摄中断后重开及跨项目重复字节验证。

主责边界为项目存储。独占票内工作区和数据库，迁移标识由 PM 预分配。

直接下游为 11 在 Node 进程内独占打开并安全交还工作区、13 导入并核对一个真实结构的身份与来源。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed da6c9cfc846d858934880ccf35a27717d35342ed Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 7d73dce646d59cd4c315940ce391ef36091790a4 Atomic storage and 3 real interruption points, cross-package validation.

2026-12-15 PM integrated 7d73dce646d59cd4c315940ce391ef36091790a4 Reviewer baseline, CI 49560210874. PM replay 8/8 at 51b0854 including three crash points. Local filesystem, orphan grace 24h. See docs/research/m1-store.md.
