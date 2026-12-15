# 51: 将有来源的证据关联到精确结果行

**What to build:** 研究负责人可以从证据表回溯到原文件、对象和解释者，从而区分证据性质和候选修改的采纳。

**Blocked by:** 50 从普通文件回读外部结果、字段和局限

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** evidence

**Integrated commit:** 8e3e6336f467d32129f58f6ed19b6171175ba465

**阶段** M4 · RES-01 · US-51  
**验收依据** 计划 v0.5 §5.6、§8、§10.1，Spec D05、D09 · T1、T3  
**负责范围** 证据记录

## 入口与交付边界

对固定结果行附加已有证据及检索日期、来源版本、局限和可选对象引用，分别用两个入口查询。

本票主责的公开操作为 `evidence.attach`、`evidence.list`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 同名字段保留来源维度，异尺度评分不自动合并。
- [x] 读回条目可枚举来源和对应缺口，证据关联的目标修订固定。
- [x] 未授权目标拒绝。
- [x] 未知指标保持未知，不能把计算置信度、实验字段或人工采纳相互替代。
- [x] 新版本不重定向旧引用。
- [x] 同一原始文件从另一客户端读回，核对固定引用、来源类别及未知值。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

各来源类型、行 ID、旧版与新版读回对照。展示两列同名指标的独立解释。

主责边界为证据记录。隔离外部工具环境和工作区。使用已有结果，不在 Core 安装外部计算环境。

直接下游为 52 从干净的 Python 环境完成同一结果往返、53 在 A 版工作台完成三类科研场景、55 从同一项目生成完整包和成果分享包。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed da76fabe91bd05ba51d1e5f477f2c8c83c5ea53a Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review d42992eb3287cbc5bcd4b2550c9bdcdc1d2ab3bb Independent fixed evidence and provenance checks.

2026-12-15 PM integrated d42992eb3287cbc5bcd4b2550c9bdcdc1d2ab3bb Reviewer baseline. CI 49648647957. Fixed result row, unknown field and revocation checks. 42 tests on 8e3e633.
