# 19: 让独立服务和库宿主暴露同一组操作

**What to build:** 集成开发者可以通过本地 HTTP 和事件流控制既有实例，从而让多种客户端共用一个写入者。

**Blocked by:** 17 用预制场景比较版本并恢复旧内容、18 取消耗时导入并从游标继续观察

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** service

**Integrated commit:** 0093e04e4e4d3a04b52deb77eb2f849397e87c23

**阶段** M1 · SVC-01 · US-19  
**验收依据** 计划 v0.5 §4、§8、§15 M1，Spec D01、D02、D05 · T1、T3  
**负责范围** 服务与传输

## 入口与交付边界

分别启动独立服务和由 Library 持锁实例显式挂载的服务。调用健康查询、发现、上传、导入、固定读取、更新及事件订阅。

相应的计划完成条件为“同一持锁实例处理请求，验证认证、HTTP、SSE 与 Library 契约一致”。

## Acceptance criteria

- [x] 两种形态都运行 24 项 M1 契约。
- [x] 服务仅本地监听，验证项目和调用者。
- [x] 暂存材料经显式确认才能成为项目产物，大资产以二进制传送。
- [x] 无效授权、超限上传、越界资产和无兼容协议各自失败。
- [x] 服务不可达时先核实锁，不能开启第二个写入者。
- [x] 取同一组契约样例，核对获准能力、固定引用、错误和重复请求结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

服务与库成功及错误的对照、可回放 HTTP 记录、SSE 重连和无敏感内容的诊断样例。

主责边界为服务与传输。使用独立服务发现目录与端口，分别从本票打包产物启动，保留外部消费环境清单。

直接下游为 20 在两个干净环境交替接管同一工作区、21 从第三方工程用 TS SDK 读取固定版本、22 让人在终端和 Agent 在脚本中安全接手工作区。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed e7d549feff38716a567eb77a444b1b84dadfcb3e Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review ba1ae87f0c1830de85c5e751278bcf6ac945bc20 Stand-alone and hosted service HTTP and event review.

2026-12-15 PM integrated 7b3528a1162ae112f4810eec4d20ef0c986a36e5 Reviewer bootstrap. CI 49603116846. PM isolated packed replay on 0093e04. Both hosts executed 24, event cursor 9. Simultaneous shutdown verified after 7b3528a.
