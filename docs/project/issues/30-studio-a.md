# 30: 交付 A 版三栏工作台与完整首屏路径

**What to build:** 研究人员可以在一个工作台导入并查看对象、保存与重开，从而无需在页面间重复定位。

**Blocked by:** 29 从第三方项目真正读写同一份产物、28 从 MVS 和 Studio 往返同一场景

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** studio-a

**Integrated commit:** dcf26db67c61396c9576bd2702ad41ab8f8d9eb6

**阶段** M2 · UI-01 · US-30  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** A 版布局

## 入口与交付边界

采用 A 版基线。顶部项目与场景、左侧结构和保存项、中心真实 Viewer、右侧检查器、底部标注测量与连接状态。导入受支持文件后显示首帧和来源。

相应的计划完成条件为“Alpha 1 默认案例”。

## Acceptance criteria

- [x] 从资源树显隐、切换场景、选择对象、定位属性、保存场景并重开。
- [x] 视角对比保持共同来源。
- [x] 为 M3/M4 能力保留自然扩展位置。
- [x] 空项目、导入失败、只读、未保存、服务离线和恢复有真实反馈。
- [x] 桌面、窄屏抽屉与键盘焦点可操作，工具条不遮住目标，未交付动作不伪装可用。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

同案例 1440×900、1280×720 与窄屏截图及键盘演示，逐条对照 A 版和真实回执，解释必要偏差。

主责边界为A 版布局。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 31 用搜索、固定引用和历史找回旧内容。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 08a144d957c739e36ca25c58c4708fd8918c856b Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 843212bf2cf9d378f179218f7027c53ee1b6c566 Compared against studio-a baseline, replaying browser tests.

2026-12-15 PM integrated 843212bf2cf9d378f179218f7027c53ee1b6c566 PM independent Chromium & integrated tests. CI 49627295052. A-layout screenshot compared with studio-a. Two scenes, dirty state, offline reconnect, mobile drawers, read-only and failed import.
