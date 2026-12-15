# 63: 让空白前端项目离线使用浏览器包

**What to build:** 第三方前端开发者可以只安装 Viewer 取得读写端口示例，从而确认独立嵌入与回收行为。

**Blocked by:** 32 复测切换、后台导入和资源回收

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** release-viewer

**Integrated commit:** 9788eaf86f6476f56f82f10a57ad08876b28daaa

**阶段** M5 · REL-03 · US-63  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** Viewer 发布

## 入口与交付边界

以正式候选在最小宿主中从零安装，使用只读数据源和所声明的编辑端口，加载已有场景和固定选区。

相应的计划完成条件为“最小宿主离线恢复、切换、释放通过”。

## Acceptance criteria

- [ ] 交付包清单、类型、许可、SBOM、兼容范围及示例。
- [ ] 冷缓存离线恢复后核对对象集合与支持的显示属性，切换并释放资源。
- [ ] 脱离 Studio 和私有模块重放。
- [ ] 缺资产、上下文丢失和旧视图回调按已定义行为处理，不静默忽略。
- [ ] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [ ] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

独立宿主安装、性能和卸载报告，附一次无外网打开与切换录像。

主责边界为Viewer 发布。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 9ca27f6ce54456f56282964bf543d053c501d200 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 8293b1928136cee39d374b51099334dea991106a Check cold host and bundled third-party dependencies.

2026-12-15 PM integrated 8293b1928136cee39d374b51099334dea991106a Reviewer fixtures, CI 49676942473. Integrated Viewer RC offline replay on 9788eaf, 1123 IDs and 5 WebGL releases, bundled component graph verified.
