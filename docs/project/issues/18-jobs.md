# 18: 取消耗时导入并从游标继续观察

**What to build:** 调用方可以查询进度、取消任务并在重连后补取事件，从而防止重复执行或误报成功。

**Blocked by:** 12 按当前身份发现并调用项目操作、15 保存可独立核对的距离记录

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** jobs

**Integrated commit:** acb8f9c80bc1b1390ed2d17d934dbebe79975ee6

**阶段** M1 · REV-01 · US-18  
**验收依据** 计划 v0.5 §5.4、§8.2–8.3、§14.1，Spec D04、D05 · T1、T3  
**负责范围** 任务与事件

## 入口与交付边界

通过公开操作启动可取消的大文件导入，在另一客户端查询状态，保存事件游标后主动断开，再连接原实例。

本票主责的公开操作为 `job.get`、`job.cancel`、`events.subscribe`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 成功任务有可读取的最终回执。
- [x] 取消在提交前生效时无可见新产物。
- [x] 断线按原作用域游标补取后去重，客户端状态一致。
- [x] 覆盖取消与提交竞争、重复取消、任务期间重启和撤权。
- [x] 终态对应真实提交结果，未授权用户看不到任务及其事件。
- [x] 两名调用者重放成功、冲突与重启后的同一请求，比较外部可见状态。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

按顺序的事件和查询结果、终态与资产清单。拍下断开前游标、取消、重连和最终读回。

主责边界为任务与事件。协调用到的事务版本和回执约定。共同注册文件交由集成人一次更新。

直接下游为 19 让独立服务和库宿主暴露同一组操作、28 从 MVS 和 Studio 往返同一场景。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 70e6db51134632afabfe3cfba735303335ab69d7 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 7ae913cf7d99a31e93ab979c3309cf30c3c8ef25 Background import cancellation and event history.

2026-12-15 PM integrated a798ac341273413793425032e054bb7414e03c31 Reviewer baseline. CI 49592152126. PM merged annotation storage and 20-operation registry, 26 tests. Stable replay for queue and cancellation after a798ac3.
