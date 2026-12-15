# 47: 让序列轨道与结构双向定位

**What to build:** 研究人员可以在结构和序列之间准确跳转，从而复用同一组选中对象。

**Blocked by:** 46 复查两个已有结构间的对照记录、27 从检查器保存选区、标注和测量

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** sequence

**Integrated commit:** e1ae0f7aefa84f0f2f2acfc48ee2778866540da2

**阶段** M4 · SEQ-01 · US-47  
**验收依据** 计划 v0.5 §7.2、§10.2、§11，Spec D06、D09 · T2、T4  
**负责范围** A 版序列轨道

## 入口与交付边界

将 45 的固定映射接入 A 版底栏，展示来源、编号、链、缺口和选中状态。滚动到视口外位置再从结构反选。

相应的计划完成条件为“双向选区与缺口可验证”。

## Acceptance criteria

- [x] 序列到三维再回序列得到同一集合。
- [x] 事件带来源、视图和事件 ID 并去重，跨链、键盘、滚动与再次装载保持目标正确。
- [x] 缺坐标位置仍可见且有原因。
- [x] 歧义项不自动高亮，过期事件不能覆盖新项目，连续选择无循环或焦点跳动。
- [x] 桌面键盘与鼠标双向往返，再核对失败或缺口状态和切换后的回收。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

双向对象对照、一次事件数、缺口截图和联动延迟分布。录下从轨道到三维再返回。

主责边界为A 版序列轨道。各面板独立提供消费样例。共享联动和事件去重由 PM 指定整合人。

直接下游为 49 在两个视图中核对已有对照并恢复布局。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 779f3b76417a4ae7ba578dfdd5fe20689c72753d Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 4b8d3963aeedb31725397b21eb6757f11f47f8db Checking mapped sequence keyboard and browser interactions.

2026-12-15 PM integrated 4b8d3963aeedb31725397b21eb6757f11f47f8db Reviewer fixtures checked 287 mappings plus artificial gap and ambiguity. CI 49641765702. PM Chrome replay 22 events. M4/47 logs.
