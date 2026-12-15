# 20: 在两个干净环境交替接管同一工作区

**What to build:** 集成验证者可以仅凭 Library 或 Service 发布物完成工作，从而验证 Core 的独立安装和交付能力。

**Blocked by:** 19 让独立服务和库宿主暴露同一组操作

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** core-install

**Integrated commit:** c586cbcadf4c3dd094d292264b1b9fd77d053672

**阶段** M1 · CORE-01 · US-20  
**验收依据** 计划 v0.5 §4、§8、§15 M1，Spec D01、D02、D05 · T1、T3  
**负责范围** Core 独立验收

## 入口与交付边界

环境一安装库及声明依赖，环境二只装服务发布物，使用外部 HTTP 校验端。脱离源码、浏览器、前端包、TS SDK、CLI 与模型环境。

相应的计划完成条件为“§15 M1 的 Core 验收通过，独立安装库可无端口读写，独立服务可用 HTTP 核对”。

## Acceptance criteria

- [x] 从库保存后关闭，服务按同一引用读取并重试同一请求。
- [x] 反向再做一次，核对回执、事件、权限、对象集合及单位。
- [x] 逐行签核计划 §15 M1 的 Core 项。
- [x] 库单独运行时无监听端口。
- [x] 并发争用和异常退出后无双写。
- [x] 缺声明、依赖源码提升或越权成功均令本票失败。
- [x] 取同一组契约样例，核对获准能力、固定引用、错误和重复请求结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

从零安装记录、两个发布物摘要、无端口证据与双向接管报告。录屏至少各保留一次原引用和重试回执。

主责边界为Core 独立验收。使用独立服务发现目录与端口，分别从本票打包产物启动，保留外部消费环境清单。

直接下游为 23 交付无需 Viewer 的 Core Developer Preview、35 无浏览器时返回可核对的复合观察、45 把外部已有的明确对应关系带入 Core、50 从普通文件回读外部结果、字段和局限。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 4bb8f2e35bcb24b31da92f1a6c4c47de229aa313 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 34dd328232baf4d03a7e8f9abc0fa9e4d4c214fb Bidirectional isolated package handoff.

2026-12-15 PM integrated 34dd328232baf4d03a7e8f9abc0fa9e4d4c214fb PM independent Windows and integrated clean install replay. Linux CI 49608366607. 6 writes each way and termination recovery. Two isolated directories on same host.
