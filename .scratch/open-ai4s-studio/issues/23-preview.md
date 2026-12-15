# 23: 交付无需 Viewer 的 Core Developer Preview

**What to build:** 首批集成开发者可以从一个预览发行版本初始化真实示例并接手，从而在浏览器实现之前试用全部首批契约。

**Blocked by:** 20 在两个干净环境交替接管同一工作区、21 从第三方工程用 TS SDK 读取固定版本、22 让人在终端和 Agent 在脚本中安全接手工作区

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** preview

**Integrated commit:** 70be6539f3666344cf8d0ad74188c9178e78445e

**阶段** M1 · PREVIEW-01 · US-23  
**验收依据** 计划 v0.5 §15 M1、附录 A.1，Spec D05、D11 · T1  
**负责范围** 预览发行

## 入口与交付边界

组装契约包、Library、Service、TS SDK、CLI，附目录与 schema、标准示例、最小集成和隔离安装报告。用原始文件和初始化调用创建示例。

相应的计划完成条件为“在干净环境用附录 A.1 预览发布物复跑 §15 M1，交付安装与契约报告”。

## Acceptance criteria

- [x] 从发布物获取实际 ID，按 §15 M1 全表复跑。
- [x] 目录的 24 项操作与权限子集、类型、回执、版本及错误相符。
- [x] 列出实验性 API、已知限制与对应产物摘要。
- [x] 移除源码依赖和全部后续阶段产物仍可使用。
- [x] 故意移走一个必要交付件时报告缺项。
- [x] 示例不得要求后续项目包导入。
- [x] 用五个安装单元和随附示例复跑预览验收表，记录已支持与未覆盖。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

附录 A.1 逐项索引、可安装包清单和外部工程重放记录。展示从空环境到首次成功接管。

主责边界为预览发行。负责组装和发布候选清单，仅使用各生产者提供的发布物与摘要。

直接下游为 24 实录预览安装、交接与恢复、33 改选并关闭浏览器后仍能通过 CLI 读回选区 A。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 43ec2018f797dbb0c55702dca554f9c6e1072924 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 4f814fd3da8844e96a052ea793579f1054459fe8 Standalone five package replay and missing-file checks.

2026-12-15 PM integrated f199547f9a42367f244b273085ce5c31f16ad686 Reviewer fixtures verified f199547. CI 49615992116. PM packed 70be653. Five tarballs, 24 definitions, isolated install, stale selection NOT_FOUND, conflict and crash. M1/24/preview.
