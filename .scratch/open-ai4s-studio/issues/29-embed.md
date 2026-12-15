# 29: 从第三方项目真正读写同一份产物

**What to build:** 应用开发者可以通过公开包完成只读与编辑两条路径，从而验证独立分发和宿主替换。

**Blocked by:** 27 从检查器保存选区、标注和测量、21 从第三方工程用 TS SDK 读取固定版本、22 让人在终端和 Agent 在脚本中安全接手工作区

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** embed

**Integrated commit:** ea3748122a2c236d73367a1dc411e323357dfd94

**阶段** M2 · EMB-01 · US-29  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** 宿主集成

## 入口与交付边界

从独立普通网页和 React 消费端装包，复用 27 的交互。先注入只读源，再接入 TS SDK 对同一项目保存标注，让 CLI 读取。

相应的计划完成条件为“公开包导入、卸载与切换通过”。

## Acceptance criteria

- [x] 只读实例仅展示获准动作。
- [x] 编辑实例提交与持久化回执相符。
- [x] 无仓库提升依赖、无 Studio 私有导入，两种宿主可各自卸载。
- [x] 同时打开两个宿主，切换项目后旧事件隔离。
- [x] 撤权后编辑失败且已提交历史仍可在原权限范围检查。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

独立安装清单、两宿主录像、CLI 同版本读回与释放记录。清楚展示只读和可写入口差异。

主责边界为宿主集成。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 30 交付 A 版三栏工作台与完整首屏路径、32 复测切换、后台导入和资源回收。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed a8e8039bc7dec6568be801ec30a1191f1ccdc631 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 158a22e024425a2d146782eedb254098e6412c73 Standalone DOM and React browser tests.

2026-12-15 PM integrated 158a22e024425a2d146782eedb254098e6412c73 PM independent and integrated test. CI 49615884622. Two clean DOM/React hosts, SDK and CLI on 43 positions, revocation retained draft, late response isolated.
