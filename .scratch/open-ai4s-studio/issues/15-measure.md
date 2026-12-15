# 15: 保存可独立核对的距离记录

**What to build:** 研究人员可以查看带输入、单位和定义的测量结果，从而在另一入口复算并判断是否可比较。

**Blocked by:** 14 按固定引用保存选区并在重启后恢复

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** measure

**Integrated commit:** f575963acb291ec05e080ade858483573e43275d

**阶段** M1 · DOM-02 · US-15  
**验收依据** 计划 v0.5 §5.1–5.4、§7、§14.1，Spec D03、D04 · T1、T3  
**负责范围** 确定性测量

## 入口与交付边界

在已声明的相同坐标系使用既有选区和手算小样例创建测量记录，读回输入修订与软件版本。

本票主责的公开操作为 `measurement.create`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 结果明确标出 Å、坐标系、输入对象、算法版本和数值。
- [x] 数学样例按预声明容差比对，真实案例按输入精度复核，切换视角后数值相同。
- [x] 缺失坐标、歧义或坐标系不一致均有明确原因。
- [x] 显示叠合后依然不能直接跨系给数值。
- [x] 用固定样例和独立预期比较输入修订、对象集合、结果与单位。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

手算与独立读回报告，使用的精度和输入均可重建。录制一例成功和一例 FRAME_MISMATCH。

主责边界为确定性测量。消费已冻结的领域身份。集成前从本地公开消费示例验证，统一注册由 API 主责完成。

直接下游为 16 两位编辑者并发修改同一条标注、18 取消耗时导入并从游标继续观察、26 把点击结果准确投射到 A 版检查器。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed e6fa259d021fc4807820784993f3169136eac725 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review c4c77774d326a13dd75eb62a0f923f0d6b76aa8e Distance checks with saved references and raw anchors.

2026-12-15 PM integrated c4c77774d326a13dd75eb62a0f923f0d6b76aa8e Reviewer baseline. CI 49585739594. 19 tests. 13 angstrom synthetic and independent PDB matches 34.72525544902442 angstrom. Browser rotation to verify in #26 and #27.
