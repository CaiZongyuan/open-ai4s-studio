# 11: 在 Node 进程内独占打开并安全交还工作区

**What to build:** Node 宿主开发者可以在无端口环境直接使用项目，从而让嵌入式程序控制启停与资源释放。

**Blocked by:** 10 将一次导入完整保存并在中断后恢复

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** library

**Integrated commit:** 877e7d14247315cdd1a357065f2c3a41ecab0732

**阶段** M1 · LIB-01 · US-11  
**验收依据** 计划 v0.5 §4.3–4.4、§5.4，Spec D02、D04 · T1、T3  
**负责范围** 工作区生命周期

## 入口与交付边界

从独立 Node 客户端显式打开、查询、关闭工作区。以两种身份执行项目读取操作，分别记录授权范围与事件游标。

相应的计划完成条件为“进程内打开、争用、关闭和恢复测试”。

## Acceptance criteria

- [x] 单一持锁实例管理写入。
- [x] 关闭后另一实例可继续读取既有修订，事件序号单调。
- [x] 进程内调用无需启动监听器。
- [x] 同一目录不同路径、重复打开、另一进程争用和异常退出均最多一个写入者。
- [x] 未授权身份无法读取项目或其事件。
- [x] 独立进程加故障中断，再从公开入口重开同一工作区对账。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

双进程时序、端口观察与重开回读。演示占用、正常关闭、异常退出各一次。

主责边界为工作区生命周期。独占票内工作区和数据库，迁移标识由 PM 预分配。

直接下游为 12 按当前身份发现并调用项目操作。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 2fa6471289284db2d74aab8e0450f31543868c65 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review d62d3d9ab1edfd30d8eb22944fefa1dc44a84e9a Lifecycle and access checks.

2026-12-15 PM integrated d62d3d9ab1edfd30d8eb22944fefa1dc44a84e9a PM independent Standards and Spec review, CI 49563360404. 10/10 replay, alias contention, process death, cursor 2 to 3 and revoked permissions verified. Data access requires currentIdentity.

2026-12-15 PM integrated af8a7c1e1fb66f881a8a12f2b7e00e31b3e17383 Regression follow-up CI 49577126772 reproduced with forced GC. Retained the Core test handle through SIGKILL. PM reran 16/16 after CI 49578920845 passed.
