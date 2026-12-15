# 25: 从空白网页装载并销毁只读分子视图

**What to build:** 宿主开发者可以在独立页面加载已授权的本地结构，从而把专业视图嵌入自己的产品。

**Blocked by:** 05 验证网页选中与领域定位的双向一致性

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** viewer

**Integrated commit:** 292bbec6f7b3f0e7e885bec1292f25829c733651

**阶段** M2 · VIEW-01 · US-25  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** Viewer 装载

## 入口与交付边界

使用 05 核实的渲染适配器，在普通 DOM 宿主注入只读资源和事件端口。首次载入、切换、卸载、再次挂载。

相应的计划完成条件为“只读数据源可用，独立安装并释放资源”。

## Acceptance criteria

- [x] 首个正确可交互画面才报告就绪，用户可旋转、平移、缩放、复位，离线读取同一对象。
- [x] 只读用法无需 Core 服务。
- [x] 快速切换或在加载中卸载，迟到结果不得覆盖新对象。
- [x] 取消后释放订阅、GPU、Worker 和临时 URL，WebGL 不可用时明示原因。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

空白宿主重放、渲染身份、加载事件和卸载计数。展示慢加载期间切换对象后最终目标正确。

主责边界为Viewer 装载。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 26 把点击结果准确投射到 A 版检查器、28 从 MVS 和 Studio 往返同一场景、36 在独立视角和显式跟随之间切换。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 71c08950723278e34f13899a69b3f696411a346d Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 3d83b3bba2ff5068fb94c0fdb6cc0d182acf8791 Independent browser replay and scope review.

2026-12-15 PM integrated 3d83b3bba2ff5068fb94c0fdb6cc0d182acf8791 PM independent replay and integrated browser test. CI 49586774824. Three offline samples, WebGL unavailable, cancellation, remount and 5 context releases.
