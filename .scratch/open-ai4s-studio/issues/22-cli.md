# 22: 让人在终端和 Agent 在脚本中安全接手工作区

**What to build:** Agent 集成方可以只凭命令行发现服务和操作并读取选区，从而无需启动浏览器或抄写对象编号。

**Blocked by:** 19 让独立服务和库宿主暴露同一组操作

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** cli

**Integrated commit:** 5596d9231e7dfdfc1ada212deca46d3f80c17722

**阶段** M1 · CLIENT-01 · US-22  
**验收依据** 计划 v0.5 §4、§8、§15 M1，Spec D01、D02、D05 · T1、T3  
**负责范围** CLI 交互

## 入口与交付边界

从空白终端查询工作区、列出项目，演示帮助、JSON、标准输入及文件参数。逐一覆盖空闲、已有服务、宿主显式暴露和纯库持锁。

相应的计划完成条件为“§4.4 四种工作区状态与占用恢复通过，固定引用与 HTTP 一致”。

## Acceptance criteria

- [x] 前三种分别启动或复用正确实例。
- [x] 纯库持锁返回 WORKSPACE_BUSY，提示开启接口或释放，处理后重试成功。
- [x] JSON 可解析、错误走标准错误并有非零退出码。
- [x] 无授权、协议不兼容、不可达但仍持锁的服务均不得绕开已有写入者。
- [x] 重复提交不会追加第二次修订。
- [x] 取同一组契约样例，核对获准能力、固定引用、错误和重复请求结果。
- [ ] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

四种状态的命令、退出码、回执和恢复步骤。演示从操作描述到按选区引用回读。

主责边界为CLI 交互。使用独立服务发现目录与端口，分别从本票打包产物启动，保留外部消费环境清单。

直接下游为 23 交付无需 Viewer 的 Core Developer Preview、29 从第三方项目真正读写同一份产物、62 分别验收 TS、Python 和 CLI 的安装与兼容性。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 385d30980ded17cc22cf1ac3238b7dd6525e86dc Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 6fd6fe4735ba4de5635523fdecde63973efef07a CLI based on SDK 567b792.

2026-12-15 PM integrated 6fd6fe4735ba4de5635523fdecde63973efef07a Reviewer baseline. CI 49611407540. CLI isolated tests and four workspace states passed; upcoming M2 adds catalog entries.
