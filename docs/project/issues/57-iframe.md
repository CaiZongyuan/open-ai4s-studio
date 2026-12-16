# 57: 在受限宿主里打开并保存完整编辑器

**What to build:** 宿主开发者可以嵌入 A 版编辑器并收到可信的对象事件，从而让业务应用能跟踪编辑与提交。

**Blocked by:** 31 用搜索、固定引用和历史找回旧内容、36 在独立视角和显式跟随之间切换、41 按原始版本回看一次已审阅交接

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** iframe

**Integrated commit:** 6b8a4b9d61e1419049d3f0481f92e0bb8275cff3

**阶段** M5 · EMB-02 · US-57  
**验收依据** 计划 v0.5 §9、§11.2–11.3、§15 M5，Spec D06–D08、D11 · T2  
**负责范围** 编辑器嵌入

## 入口与交付边界

使用独立宿主授予限定来源、工作区、项目、时间和权限的会话。打开场景、定位、编辑、评论、保存、切换项目并卸载。

相应的计划完成条件为“限定来源、保存回执与项目切换”。

## Acceptance criteria

- [x] 首个正确资源渲染后发 ready。
- [x] 选区和评论事件含相应对象，提交事件必须对应 Core 回执。
- [x] 切换后旧请求与事件被隔离。
- [x] 错误来源、过期、错误项目、畸形消息和任意指令均拒绝。
- [x] 地址中没有长期凭据。
- [x] 撤销后旧窗口不能继续操作。
- [x] 记录授权、实际会话和回执，明确宿主能力、真实通过项和未覆盖项。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

宿主事件时序与服务回执配对，包含重连和迟到消息。录像展示在同一宿主切换两个项目。

主责边界为编辑器嵌入。分配独立宿主、端口和用户配置，敏感信息不进入录屏。

直接下游为 64 从发布包运行 A 版完整工作台与 iframe。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed c14c52751a41b528ebbdf385d8d6d8ee471fa7b6 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 044a86f061fe124aec4ecfea2f2f19438cdc8f08 Iframe grant lifecycle and cross-origin browser review.

2026-12-15 PM integrated 044a86f061fe124aec4ecfea2f2f19438cdc8f08 Reviewer fixtures. CI 49665248512. Replayed iframe at 6b8a4b9, three receipts, switch, expiry and revocation. Windows Chrome.

2026-12-16 PM integrated 044a86f061fe124aec4ecfea2f2f19438cdc8f08 M5 handoff verified. Packaged iframe events, cross-origin switching, and expiry on slow networks were rechecked in #66 at 8628a47. Session replay evidence in M5/66/pm-final/studio/iframe-test.
