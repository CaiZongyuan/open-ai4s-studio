# 46: 复查两个已有结构间的对照记录

**What to build:** 研究人员可以按已给出的对应关系读回比较结果，从而区分原始坐标和视图叠合。

**Blocked by:** 45 把外部已有的明确对应关系带入 Core

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** comparison

**Integrated commit:** 2341f96dafd9b0fed0883f4438da6ec8d3c68722

**阶段** M4 · MAP-01 · US-46  
**验收依据** 计划 v0.5 §5.3、§7.2–7.3、§14.1，Spec D03、D09 · T1、T3  
**负责范围** 定量比较

## 入口与交付边界

以两个固定输入、已提供的明确对应和声明的参考系创建比较。记录方法、方向、单位、变换、有效范围和版本，独立核对约定样例。

本票主责的公开操作为 `comparison.create`、`comparison.inspect`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 在原始文件摘要保持一致时重开比较，方向和输入可追溯，结果与冻结对照在既定容差内一致，缺项数与覆盖率可读。
- [x] 交付完整 MAP-01 的映射、单位与缺项对照样例，供三个面板统一消费。
- [x] 缺映射、方向不明或坐标系不一致时只允许独立并列查看。
- [x] 禁止用残基同号或视图重叠推断对应。
- [x] 双入口对照明确映射与歧义样例，重载后重新核对来源。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

输入摘要、独立验证、重开记录与降级输出。展示切换叠合前后源文件保持同一摘要。

主责边界为定量比较。负责版本化的对应关系和拒绝例，面板只消费已发布语义。

直接下游为 47 让序列轨道与结构双向定位、48 在只读二维图和三维视图间核对同一对象、50 从普通文件回读外部结果、字段和局限。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 7daa1d08a341754650f5a65bef178890ea5ba63b Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 3c2fb6061b3a2320f85e6bed90e0851117884c25 Comparison and fixed mapping review.

2026-12-15 PM integrated 5e154f5c68d94ea1206044e17148ec959780dbcb Reviewer fixtures confirmed grants on both endpoints across inspect, get, and composite. CI 49637760500. PM combined proposal and mapping checks at 2341f96.
