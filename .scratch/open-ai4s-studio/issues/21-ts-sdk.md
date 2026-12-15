# 21: 从第三方工程用 TS SDK 读取固定版本

**What to build:** 应用开发者可以在独立工程调用类型安全的资源方法，从而减少手写协议和处理错误的成本。

**Blocked by:** 19 让独立服务和库宿主暴露同一组操作

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** ts-sdk

**Integrated commit:** fb0ebc395cfd4c374ee656ae06c588edc9cefdcb

**阶段** M1 · CLIENT-01 · US-21  
**验收依据** 计划 v0.5 §4、§8、§15 M1，Spec D01、D02、D05 · T1、T3  
**负责范围** TS 客户端

## 入口与交付边界

安装已打包 TS 客户端，使用外部服务创建项目、上传文件、读取固定版本、调用通用入口、订阅事件。

相应的计划完成条件为“§4.4 四种工作区状态与占用恢复通过，固定引用与 HTTP 一致”。

## Acceptance criteria

- [x] 资源方法与通用调用返回同一修订。
- [x] 类型声明能在独立工程解析，客户端发现服务版本和可选能力，重连明示游标。
- [x] 无共同协议时在写入前失败。
- [x] 对端缺少能力、目标不存在或授权撤回时保留原错误语义，关闭客户端后无迟到事件污染。
- [x] 取同一组契约样例，核对获准能力、固定引用、错误和重复请求结果。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

独立消费工程记录和编译结果、与 HTTP 的调用及错误差异。展示通用与便捷调用结果一致。

主责边界为TS 客户端。使用独立服务发现目录与端口，分别从本票打包产物启动，保留外部消费环境清单。

直接下游为 23 交付无需 Viewer 的 Core Developer Preview、29 从第三方项目真正读写同一份产物、62 分别验收 TS、Python 和 CLI 的安装与兼容性。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 036b222aa44cde93850bbb397310ddfbf7f14907 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 567b792759403aa01ffee4e2db2783373feac10f Independent SDK consumer verification.

2026-12-15 PM integrated 567b792759403aa01ffee4e2db2783373feac10f Reviewer baseline. CI 49610629377. PM reran SDK clean install. Fixed revision, events 1 to 2, incompatible protocol no writes.
