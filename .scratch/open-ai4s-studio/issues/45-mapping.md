# 45: 把外部已有的明确对应关系带入 Core

**What to build:** 数据提供者可以将结构、序列和化学资源按固定版本关联，从而让每次联动都能解释依据。

**Blocked by:** 20 在两个干净环境交替接管同一工作区

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** mapping

**Integrated commit:** 2beb7a0b5e84271c260837bd70a6d189c5df9773

**阶段** M4 · MAP-01 · US-45  
**验收依据** 计划 v0.5 §5.3、§7.2–7.3、§14.1，Spec D03、D09 · T1、T3  
**负责范围** 资源对应

## 入口与交付边界

导入已有序列与化学资源，提供已知对应关系，按两端的固定引用查询映射摘要。保留原文件、编号体系、来源、方法、覆盖和缺口。

本票主责的公开操作为 `sequence.import`、`chemical.import`、`mapping.inspect`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 相同输入从双入口返回一致的可定位集合。
- [x] 映射与两端版本绑定，编号变化仍可解释。化学对象保留原始身份与映射可用性。
- [x] 输入缺口、重复值、反向不唯一或一端版本改变时显式报告。
- [x] 存在歧义的项不能用于自动联动，原始内容可单独检查。
- [x] 双入口对照明确映射与歧义样例，重载后重新核对来源。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

含唯一、缺失和歧义三类条目的双入口结果、权限检查与覆盖对照。展示编号相同而无映射时的返回。

主责边界为资源对应。负责版本化的对应关系和拒绝例，面板只消费已发布语义。

直接下游为 46 复查两个已有结构间的对照记录。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 32bdc4aa2c1647c4096bd026da46b3754e10cd53 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 648c3e81e3f93cc07cfb2fef9f67b61eae4d5d62 Scoping display-only records, mapping and reference checks.

2026-12-15 PM integrated 648c3e81e3f93cc07cfb2fef9f67b61eae4d5d62 PM replayed mappings in Library and HTTP with ambiguous records, retry and permissions. 9 combined tests at 2beb7a0. CI 49633235700. UTF8 JSON display data only.
