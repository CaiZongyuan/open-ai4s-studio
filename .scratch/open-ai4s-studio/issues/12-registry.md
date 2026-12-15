# 12: 按当前身份发现并调用项目操作

**What to build:** 脚本开发者可以用同一入口列出、描述并调用项目能力，从而减少对 SDK 方法和内部表结构的依赖。

**Blocked by:** 11 在 Node 进程内独占打开并安全交还工作区、09 从独立安装包读取首批 24 项操作

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** registry

**Integrated commit:** 3d1e06caaea709a0766ba9f07e57e11fbdaf22de

**阶段** M1 · API-01 · US-12  
**验收依据** 计划 v0.5 §4.2、§8.1–8.3，Spec D01、D05 · T1  
**负责范围** 操作注册

## 入口与交付边界

通过 Library 的通用操作入口创建项目、列出项目并检查工作区。以管理员、项目读者和无权用户分别查询列表和描述。

本票主责的公开操作为 `operation.list`、`operation.describe`、`workspace.inspect`、`project.list`、`project.create`、`project.inspect`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 相同 ID 及版本只绑定一份处理语义，资源方法和通用调用返回相同引用。
- [x] 新增测试定义能自动发现并调用，发现结果随权限收窄。
- [x] 未知版本和无效输入在调用前失败。
- [x] 权限撤回后旧的发现结果不能授权写入。
- [x] 无权限项目的描述与事件均不可见。
- [x] 用两个授权范围调用公开方法，再次对照契约包里的同版本定义。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

按身份导出的能力差异、项目读回、拒绝结果及副作用对照。截取一次新增操作可发现的重放。

主责边界为操作注册。负责注册入口和授权分发，资源票只提供各自定义与执行绑定。

直接下游为 16 两位编辑者并发修改同一条标注、18 取消耗时导入并从游标继续观察。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed ef69e84b5a13bc21fdbe2595545c8d25110e4e94 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review ea4cf6afb4033dd8155835b7e6228fa71a42eadd Registry and installed consumer checks.

2026-12-15 PM integrated ea4cf6afb4033dd8155835b7e6228fa71a42eadd Reviewer baseline. CI 49568797305. PM replay 13/13 at faa5230. Seven bound operations and v1 migration. See docs/research/m1-store.md.
