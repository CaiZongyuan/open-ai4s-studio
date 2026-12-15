# 27: 从检查器保存选区、标注和测量

**What to build:** 研究人员可以在原位记录解释并精确复查测量，从而减少工具切换。

**Blocked by:** 26 把点击结果准确投射到 A 版检查器

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** edit

**Integrated commit:** d45e4bab6066a13e64d69538a03ef99934ba1315

**阶段** M2 · INT-01 · US-27  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** Viewer 编辑

## 入口与交付边界

经宿主注入的 ActionPort 提交。选中对象、保存命名选区、添加标注，在画布依次选择两点并检查结果，允许取消未完成操作。

相应的计划完成条件为“同一对象和来源修订可核对”。

## Acceptance criteria

- [x] 显示输入、单位、状态和回执。
- [x] Core 确认后更新资源树、标注与测量列表，回点条目定位原对象，读回与程序端相符。
- [x] 使用端口契约夹具演示只读、过期、缺坐标与取消。
- [x] 失败时保留可修改输入，预览不得显示为已提交。
- [x] 真实服务联调由 29 完成。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

三项入口各一次提交、取消和列表定位，夹具与实接证据分栏。录制选择和测量模式的退出。

主责边界为Viewer 编辑。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 29 从第三方项目真正读写同一份产物、47 让序列轨道与结构双向定位、48 在只读二维图和三维视图间核对同一对象。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed e9f56ccbc2972f69ad4790d52dadbfb9d53ae6d1 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review f0c32c84b29ce57a4275bd9600b5597667a68aa1 Core-backed editor tests.

2026-12-15 PM integrated f0c32c84b29ce57a4275bd9600b5597667a68aa1 PM independent edit test, CI 49599695199. Integration 3 receipts, events 4 to 7, 3.21736 angstrom. Fixture refusals. #29 handles real service.
