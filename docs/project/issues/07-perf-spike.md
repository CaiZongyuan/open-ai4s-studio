# 07: 测出可比较的渲染与资源基线

**What to build:** 性能负责人可以用固定负载获得首批基线，从而让后续优化有同口径对照。

**Blocked by:** 05 验证网页选中与领域定位的双向一致性

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** perf-spike

**Integrated commit:** faa523062a88c3b5070171941fabe014766fb180

**阶段** M0 · PERF-01 · US-07  
**验收依据** 计划 v0.5 §6、§13.1、§14.1–14.2，Spec D03、D06 · T2、T4  
**负责范围** 性能验证

## 入口与交付边界

冻结硬件、驱动、浏览器、结构规模、缓存、表示和场景操作轨迹，区分解析、首帧、可交互与表面就绪。

相应的计划完成条件为“实测报告与冻结目标”。

## Acceptance criteria

- [x] 按计划 §14.2 记录基础、常规和压力档，冷/热启动各至少 20 次、交互至少 3 轮，报告原始数据、分位数、峰值与样本缺口。
- [x] 压力不足可标注人工负载，样本缺失留空。
- [x] 记录卡顿、崩溃、降级及失败轮次，不能用少加载对象换速度。
- [x] 最小网页和独立对照同时保留，重载前后核对语义目标及清理结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

基线报告、冻结目标、轨迹与异常样例。录像展示一次真实运行和完整分布的对应关系。

主责边界为性能验证。使用只读样本副本和独立浏览器环境，性能计量时独占指定设备。

直接下游为 08 实录可核验的范围和第一条失败路径、32 复测切换、后台导入和资源回收。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed cc7403e2d3099c4b33595a2ad7cd6c0505b7f5ba Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 4b11a716f5491442e678adad9035693695410002 120 samples and nine trajectories under review.

2026-12-15 PM integrated 4b11a716f5491442e678adad9035693695410002 Reviewer bootstrap. CI 49568797673. PM replayed Gemmi check of 120 rows plus 6 Chrome loads at faa5230. Basic and stress feedback over 50 ms. See benchmark README for missing metrics.
