# 31: 用搜索、固定引用和历史找回旧内容

**What to build:** 标注作者可以搜索已保存对象并确认恢复的版本，从而在改动后保留可追溯的上下文。

**Blocked by:** 30 交付 A 版三栏工作台与完整首屏路径

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** studio-history

**Integrated commit:** 41198678b529b4bf35890e6b8d0c1e2858905172

**阶段** M2 · UI-01 · US-31  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** A 版历史

## 入口与交付边界

从 A 版资源搜索进入已保存选区和场景，查看来源并复制引用。在历史中比较标注或场景的两版，确认恢复旧版。

相应的计划完成条件为“Alpha 1 默认案例”。

## Acceptance criteria

- [x] 恢复创建新修订并显示恢复来源。
- [x] 刷新后原版与新版本均能回读。
- [x] 键盘打开搜索、清空、关闭后焦点返回触发控件。
- [x] 发生并发编辑时禁止覆盖，保留输入并可重新加载差异。
- [x] 旧对象不可定位时提供原因与原版本入口。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

搜索、差异、冲突和恢复前后截图，附回执与旧引用读回。录下重启后再次定位。

主责边界为A 版历史。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 33 改选并关闭浏览器后仍能通过 CLI 读回选区 A、53 在 A 版工作台完成三类科研场景、57 在受限宿主里打开并保存完整编辑器。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 8b0da6d448a25db1e60869e0984198ef9c92bc70 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 2729669db852c58f4e51a5f604f4140d6fdd01e9 Browser history and stale references.

2026-12-15 PM integrated 2729669db852c58f4e51a5f604f4140d6fdd01e9 PM reviewed search, scope and restore on clean candidate and integrated build. CI 49631067652. Two editors, restored v1 as v4, old content preserved.
