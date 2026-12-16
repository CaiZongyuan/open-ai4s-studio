# 56: 在另一台离线机器恢复项目及历史

**What to build:** 项目接收方可以核对导入副本与原始项目的对应关系，从而继续研究并保留旧版证据。

**Blocked by:** 55 从同一项目生成完整包和成果分享包

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** import

**Integrated commit:** 602a19daf0de691dce748894242a01f2de161ff7

**阶段** M5 · PROJ-01 · US-56  
**验收依据** 计划 v0.5 §5.5、§13.2、§15 M5，Spec D10 · T1、T3  
**负责范围** 迁移恢复

## 入口与交付边界

从 55 的两种包在干净工作区断网导入，校验版本、许可、大小、路径、摘要与全部引用。记录原身份到本地身份的映射，验证旧版迁移。

本票主责的公开操作为 `project.import`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 按原场景、评论、快照、结果行和修订回读。
- [x] 重复导入返回原副本，显式创建新副本时身份隔离。
- [x] 迁入的待投递记录仅留历史，重新发送要重新指定和授权。
- [x] 损坏包、异常路径、超限、缺资产和未知 schema 均可解释拒绝，失败后没有半项目或意外外联。
- [x] 本地审批身份不随包迁移。
- [x] 在隔离工作区检查完整和分享两种范围，独立遍历固定引用并逐一解析。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

源与副本逐项对照、断网记录、重复导入结果及失效授权复核。录制跨机冷启动与历史定位。

主责边界为迁移恢复。隔离输入、输出、暂存与副本身份，迁移旧版使用只读样例副本。

直接下游为 61 从正式候选独立安装并迁移 Core、64 从发布包运行 A 版完整工作台与 iframe。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 232e8d755aee89749d9eb88bbc9bcc033a7c012b Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review dda5d28b4c5c22ae16d1666d45bff7af27fdca92 Review clean imported copies, migration and offline Linux transfer.

2026-12-15 PM integrated dda5d28b4c5c22ae16d1666d45bff7af27fdca92 PM 7 package checks on 602a19d. Candidate CI 49659825014 verified export transfer between two Linux runners and offline namespace recovery. Original authority not transferred.
