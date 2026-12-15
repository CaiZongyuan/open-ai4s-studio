# 50: 从普通文件回读外部结果、字段和局限

**What to build:** 外部工具开发者可以把已有结果与固定输入一起导入，从而保持计算来源和字段含义可追溯。

**Blocked by:** 20 在两个干净环境交替接管同一工作区、46 复查两个已有结构间的对照记录

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** results

**Integrated commit:** b7122fd677df7d5b1d9da4e2138833712d895bc0

**阶段** M4 · RES-01 · US-50  
**验收依据** 计划 v0.5 §5.6、§8、§10.1，Spec D05、D09 · T1、T3  
**负责范围** 结果导入

## 入口与交付边界

通过公开接口提交标准文件与 ResultManifest，声明生产者、版本、来源类型、输入、文件摘要、指标定义、方向、单位、不确定性和局限。

本票主责的公开操作为 `result.import`、`result.inspect`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 原始文件与清单可按固定引用读取。
- [x] 缺乏明确语义的字段保留原值与 unknown，计算、实验、数据库、文献和人工解释分别展示。
- [x] 损坏文件或格式非法整次拒绝。
- [x] 可解析但目标缺失或映射不唯一时保留未关联行、报告原因，禁止自动生成三维定位。
- [x] 同一原始文件从另一客户端读回，核对固定引用、来源类别及未知值。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

原始文件和回读结果对照、未关联条目的说明及失败回执。演示无模型环境完成导入。

主责边界为结果导入。隔离外部工具环境和工作区。使用已有结果，不在 Core 安装外部计算环境。

直接下游为 51 将有来源的证据关联到精确结果行。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 9e0960b64d4d592d808bc6cd634d8525ebf41db6 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 13667d60b4ee9949802fb802ccdba24b090044ad ResultManifest and file readback.

2026-12-15 PM integrated 13667d60b4ee9949802fb802ccdba24b090044ad PM checked raw bytes, unknown fields, stale mapping and grant handling. CI 49644259660. Combined 42 tests and 7 focused replay cases on b7122fd.
