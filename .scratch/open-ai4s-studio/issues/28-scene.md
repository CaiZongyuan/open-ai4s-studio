# 28: 从 MVS 和 Studio 往返同一场景

**What to build:** 研究人员可以在清缓存后离线恢复布局和视角，从而把保存场景作为可靠的交接单位。

**Blocked by:** 06 验证清缓存后场景能离线复现、17 用预制场景比较版本并恢复旧内容、18 取消耗时导入并从游标继续观察、25 从空白网页装载并销毁只读分子视图

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** scene

**Integrated commit:** dc403b67314350c22c844e6a15724616f2070ed8

**阶段** M2 · SCENE-01 · US-28  
**验收依据** 计划 v0.5 §6–7、§11、§15 M2，Spec D06 · T2、T3  
**负责范围** 场景互换

## 入口与交付边界

在最小页使用固定资源保存两版场景，导出受支持 MVS，重新导入并通过 Core 读回原修订。区分场景布局、选区引用和 MVS 内容。

本票主责的公开操作为 `scene.exportMVS`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 核对相机、表示、显隐、颜色、标签、面板、已保存选区和资产摘要。
- [x] 历史版与当前版可分别冷启动，记录渲染版本。
- [x] 外部 URI 未授权时停止，缺失资产或不支持字段有逐项解释。
- [x] 无法无损恢复的内容明确披露，场景写入冲突保留用户草案。
- [x] 取消正在加载的场景后旧任务事件不能污染新场景。
- [x] 真实浏览器下按 A 版执行主要路径、失败恢复、键盘访问与卸载检查。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M2 Ship 票 34。

## 复验与交接

冷缓存录像、MVS 样例、原场景和重开后的规范化对照。录下一个不可表达字段。

主责边界为场景互换。共享布局和路由的接线由 UI 主责合入。各票以独立消费页或指定面板验证。

直接下游为 30 交付 A 版三栏工作台与完整首屏路径、32 复测切换、后台导入和资源回收。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed e81ce47a73558a227f779b1ef35257a985ee535f Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 993ec9f39b858320fc328ee1aa21ff7e8db45952 New M2 scene export changes catalog. Retain exact M1 contract baseline for preview.

2026-12-15 PM integrated f580fabef5e4d6cf0dcf0c70d5d13677e8c51d9d Reviewer fixtures. CI 49615885177. PM verified MVS, picks, edits, CLI, full 27 Core checks and packed preview replay with additive M2 catalog at dc403b6.
