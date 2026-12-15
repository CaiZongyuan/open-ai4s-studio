# 36: 在独立视角和显式跟随之间切换

**What to build:** 研究人员可以允许 Agent 从独立相机查看同一对象，从而避免研究视角被意外打断。

**Blocked by:** 35 无浏览器时返回可核对的复合观察、25 从空白网页装载并销毁只读分子视图

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** bridge

**Integrated commit:** 9ab544091dfbc73268738fc0b98326bd096ad23a

**阶段** M3 · BRIDGE-01 · US-36  
**验收依据** 计划 v0.5 §9.1–9.2、§13.2，Spec D07 · T1、T2  
**负责范围** 视图桥接

## 入口与交付边界

打开用户视图和获授权的观察视图，分别移动相机与选区。请求截图，显式开始跟随，随后停止并撤权。

本票主责的公开操作为 `viewer.snapshot`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 画面附实际 viewer、场景版本、相机、坐标系与对象引用。
- [x] 默认相机互不影响，跟随仅同步授权视图，停止后立即隔离。
- [x] 捕获期间切换项目、关闭会话或撤回授权。
- [x] 旧画面不得配上新版本，无可用画面时使用 35 的降级路径，共享不增加写权。
- [x] 分别从无界面和可用视图的公开入口观察，核对权限、基线与每项完整性。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

两视口对照录像、截图元数据、撤权前后响应。展示用户相机在独立观察时保持原位。

主责边界为视图桥接。隔离 Viewer 和观察实例，服务侧可以用缺失画面例独立验收。

直接下游为 42 在 A 版检查器内完成提问和原位审阅、57 在受限宿主里打开并保存完整编辑器。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 57e6b4f3813e05e56f7816330e3250f66d24b488 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review cb74c6cb45ca5688aefdf0453dd5123b2927eb74 Online and offline viewer verification.

2026-12-15 PM integrated cb74c6cb45ca5688aefdf0453dd5123b2927eb74 PM exercised dual Chrome views, follow and stop and rejected late frames after switch, close and revoke. 5 combined registry/observation/comments tests. CI 49629343514.
