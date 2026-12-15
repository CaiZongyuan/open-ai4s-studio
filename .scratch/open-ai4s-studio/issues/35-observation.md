# 35: 无浏览器时返回可核对的复合观察

**What to build:** 外部 Agent 开发者可以在预算内获得固定版本的结构化上下文，从而判断哪些信息可用、哪些仍缺失。

**Blocked by:** 20 在两个干净环境交替接管同一工作区

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** observation

**Integrated commit:** 54a8f54cd7ec41408cc6348aa83b8448fe63723b

**阶段** M3 · OBS-01 · US-35  
**验收依据** 计划 v0.5 §9.1–9.2、§13.2，Spec D07 · T1、T2  
**负责范围** 结构化观察

## 入口与交付边界

通过 Library 和 HTTP 对固定对象请求摘要、选区、标注、测量和可选画面，使用分页与字节预算。观察开始时锁定引用集合。

本票主责的公开操作为 `observation.bundle`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 每项带状态、操作版本、证据引用与缺项原因。
- [x] 无在线 Viewer 时保留结构化结果，画面标 VIEWER_UNAVAILABLE，直接截图请求明确失败。
- [x] 读到一半新增正式修订，返回仍使用原基线。
- [x] 越权项不泄露内容，超限可缩小范围重试。
- [x] 观察前后正式版本和资源数一致。
- [x] 分别从无界面和可用视图的公开入口观察，核对权限、基线与每项完整性。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M3 Ship 票 44。

## 复验与交接

完整和部分结果样例、权限与预算对照表。录制无 GUI 请求及对照回读。

主责边界为结构化观察。隔离 Viewer 和观察实例，服务侧可以用缺失画面例独立验收。

直接下游为 36 在独立视角和显式跟随之间切换、37 对未保存选区发问并在重启后重放。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed ec8f7c44c8fa7c2c8a86fb5231f89a878b0de56a Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 885274186967f8ae5793e1241a974e037c92e801 Fixed-reference observation with pagination, resource and permission checks.

2026-12-15 PM integrated 885274186967f8ae5793e1241a974e037c92e801 PM reviewed fixed pagination and denial. CI 49624170705. 4 observation and registry tests passed. Online capture #36.

2026-12-15 PM integrated 885274186967f8ae5793e1241a974e037c92e801 Supplementary live-view verification #36 at 9ab5440. Both headless and online observation now verified.
