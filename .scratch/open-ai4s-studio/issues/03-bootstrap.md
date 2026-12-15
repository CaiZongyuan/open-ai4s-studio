# 03: 让空白 Node 工程和独立服务分别启动

**What to build:** 集成开发者可以从最小发布物启动两个入口，从而及早发现隐式依赖与打包问题。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** bootstrap

**Integrated commit:** e34bdce58050c17876defb25abba20fc78f5d5d2

**阶段** M0 · INF-01 · US-03  
**验收依据** 计划 v0.5 §3.3、§12，Spec D01、D02 · T1  
**负责范围** 工程与依赖

## 入口与交付边界

建立 TypeScript、Node LTS 与 pnpm 工作区。记录锁文件、外部依赖体积、许可、平台与退出路径，核对服务框架和单一 SQLite 驱动的可发布性。

相应的计划完成条件为“在空白 Node 项目导入最小库，另行启动服务”。

## Acceptance criteria

- [x] 在两个独立干净目录分别安装本地打包物。
- [x] Node 导入、初始化、关闭且无监听端口。
- [x] 服务从独立入口启动，外部客户端读健康信息并关闭。
- [x] 隔离仓库源码、提升依赖、浏览器和 Python 环境后复跑。
- [x] 缺声明或类型不可解析时 CI 明确指出失败单元。
- [x] 两个仓库外空目录分别安装打包结果，禁用工作区隐式依赖。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

两份安装清单、版本矩阵、CI 重放命令和清理记录。录下两个环境各自启动及退出。

主责边界为工程与依赖。独占根依赖锁和工作区清单，其他票通过增量请求调整共享依赖。

直接下游为 04 让同一对象在重载后仍能被准确指出、10 将一次导入完整保存并在中断后恢复。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed from main 852c0a6b9c42372f5b5d2b6186e3da7535025ed0. dev/03-bootstrap in .worktrees/03-bootstrap. Evidence M0/03/ under the external evidence root.

2026-12-15 PM in-review 408dd12363881898cbe90713cfc76aadb93140fa Packed consumer replay and Linux CI.

2026-12-15 PM integrated 408dd12363881898cbe90713cfc76aadb93140fa Reviewer fixtures passed Standards and Spec. Ubuntu CI 49555359864. PM replayed pnpm test:packages on e34bdce. Health 200, exclusive writer, clean handoff, missing declarations TS7016. See docs/research/m0-packages.md for #8.
