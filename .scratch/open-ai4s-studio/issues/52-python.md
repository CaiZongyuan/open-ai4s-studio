# 52: 从干净的 Python 环境完成同一结果往返

**What to build:** Notebook 用户可以在自己的环境中接入现有 Core，从而复用现有脚本并与 CLI 交叉验证。

**Blocked by:** 51 将有来源的证据关联到精确结果行

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** python

**Integrated commit:** 0db690d80c72f40bfb5e49aefe2a5c84e2d3b0d2

**阶段** M4 · PY-01 · US-52  
**验收依据** 计划 v0.5 §5.6、§8、§10.1，Spec D05、D09 · T1、T3  
**负责范围** Python SDK

## 入口与交付边界

安装轻量 Python HTTP SDK。通过已启动服务发现版本、读取固定资源、上传与提交外部结果，并取得任务回执与事件。用独立协议夹具或已发布 CLI 对照。

相应的计划完成条件为“跨入口读写契约一致”。

## Acceptance criteria

- [x] 从干净 uv 环境完成示例，读取结果、单位、来源、警告与引用一致，事件能重连。
- [x] 客户端关闭后服务仍可用，Core 单独运行不要求 Python。
- [x] 覆盖协议不兼容、超限传输、重复请求及权限撤销。
- [x] SDK 保留原始错误码和可重试原因，失败后检查无重复产物。
- [x] 同一原始文件从另一客户端读回，核对固定引用、来源类别及未知值。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

安装依赖、独立脚本输出、跨入口引用及一例失败恢复。用同一结果在终端回读。

主责边界为Python SDK。隔离外部工具环境和工作区。使用已有结果，不在 Core 安装外部计算环境。

直接下游为 54 实录三类案例、Python 往返与证据解释、62 分别验收 TS、Python 和 CLI 的安装与兼容性。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed d22ab558806df5ac00d5e610028dc03cc866efc4 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review e5f7e568517d2a6dd21c034e4a0f9a4d9daf7ef6 CPython wheel in isolated environment and cross-check with CLI.

2026-12-15 PM integrated e5f7e568517d2a6dd21c034e4a0f9a4d9daf7ef6 Independent PM wheel installation and CLI replay on CPython 3.13.14, Linux package CI 49652458086. 413, 403, 404, protocol mismatch and reconnect passed.
