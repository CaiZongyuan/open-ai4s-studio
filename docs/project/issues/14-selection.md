# 14: 按固定引用保存选区并在重启后恢复

**What to build:** 研究人员可以跨会话复用已保存选区，从而省去手工重组对象编号的步骤。

**Blocked by:** 13 导入并核对一个真实结构的身份与来源

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** selection

**Integrated commit:** c748bf72ff74adfbec09a49ee9d735b197467f28

**阶段** M1 · DOM-02 · US-14  
**验收依据** 计划 v0.5 §5.1–5.4、§7、§14.1，Spec D03、D04 · T1、T3  
**负责范围** 语义选区

## 入口与交付边界

在本地调用端选取一个明确实例的多个对象，包含重复项。解析、保存、改选并重开原选区，比较集合与来源修订。

本票主责的公开操作为 `selection.resolve`、`selection.save`、`selection.get`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 选区去重并保持粒度、作用域、来源、实例与版本。
- [x] 不同顺序的同一集合得到等价定位，改选不改变原选区。
- [x] 未知对象、越界、过期引用与跨项目混入分别返回可处理错误。
- [x] 缺项逐项说明，禁止自动改用最新修订。
- [x] 用固定样例和独立预期比较输入修订、对象集合、结果与单位。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

集合差异、固定引用和重启回读记录。演示两个同名对象在不同实例中独立选中。

主责边界为语义选区。消费已冻结的领域身份。集成前从本地公开消费示例验证，统一注册由 API 主责完成。

直接下游为 15 保存可独立核对的距离记录。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 305f20ef8035f97d19cfe8e78460647f9131cbfa Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 5ee96a28c34bd86388b89beac4b64a51f282908c Canonical pinned selection and restart.

2026-12-15 PM integrated 94107c68f6e20527a299ebda5deffd7a02215a20 Reviewer fixtures confirmed source read and write required after repair 94107c6. CI 49582857178. 17 tests passed on c748bf7.
