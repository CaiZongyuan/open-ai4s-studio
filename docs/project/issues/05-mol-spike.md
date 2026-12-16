# 05: 验证网页选中与领域定位的双向一致性

**What to build:** Viewer 开发者可以在最小网页中往返同一组对象，从而确定渲染适配器的可用边界。

**Blocked by:** 04 让同一对象在重载后仍能被准确指出

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** mol-spike

**Integrated commit:** ed436f4c04019fb024eec4b77a9838ba00f16e2f

**阶段** M0 · MOL-01 · US-05  
**验收依据** 计划 v0.5 §6、§13.1、§14.1–14.2，Spec D03、D06 · T2、T4  
**负责范围** Viewer 验证

## 入口与交付边界

用已验证的数据和最小独立网页评估可发布的 Mol*、构建工具及 UI 依赖。点击原子、残基、链和不同结构实例。

相应的计划完成条件为“选区往返一致，明确报告歧义”。

## Acceptance criteria

- [x] 从网页选择生成语义对象集合，再用该集合回显。
- [x] 重载及视图切换后两向集合与 04 一致，记录序列能力与销毁行为。
- [x] 复制体、无法表示对象、卸载后的迟到事件要能区分。
- [x] 出现身份分歧回报 04，并标记受影响能力未通过。
- [x] 最小网页和独立对照同时保留，重载前后核对语义目标及清理结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

依赖选择记录、页面重放步骤、两向 ID 对照和销毁观察。拍下重载前后的同一集合。

主责边界为Viewer 验证。使用只读样本副本和独立浏览器环境，性能计量时独占指定设备。

直接下游为 06 验证清缓存后场景能离线复现、07 测出可比较的渲染与资源基线、25 从空白网页装载并销毁只读分子视图。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 705abd3edcbafa11f03eea649371342e9fe22424 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 7e3e7ea531dd792811ae39493e4376ef397ec9ef Two assembly operators, six browser clicks, late event review.

2026-12-15 PM integrated 7e3e7ea531dd792811ae39493e4376ef397ec9ef Reviewer baseline. CI 49562375832. PM regenerated combined lock and replayed full build and six clicks at ed436f4, including remount, stale event and disposal. See apps/mol-spike/README.md.
