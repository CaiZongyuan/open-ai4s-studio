# 59: 验证完整场景在压力条件下仍可继续检查和保存

**What to build:** 部署管理员可以从真实负载报告判断可运行范围，从而理解内存、速度和降级代价。

**Blocked by:** 32 复测切换、后台导入和资源回收、58 让两个独立真实 Harness 各跑同一任务、53 在 A 版工作台完成三类科研场景

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** performance

**Integrated commit:** 6cd4b53c3260dfb106c435633547725beca24578

**阶段** M5 · BENCH-01 · US-59  
**验收依据** 计划 v0.5 §14.2–14.4、§15 M5，Spec D11 · T4  
**负责范围** 压力评测

## 入口与交付边界

复用 32 的轨迹和 53 的完整面板，记录整机峰值、序列与表格联动、冷/热启动、切换、取消、重连以及实际宿主运行时的成本。

相应的计划完成条件为“固定任务，公布失败、缺测和局限”。

## Acceptance criteria

- [x] 按相同硬件和表示汇总各档 p95、失败率、末五轮相对首五轮增幅和降级记录，交付原始观察与重放方法。
- [x] 压力下可取消、可继续检查并无损保存。
- [x] 区分人工与真实负载，崩溃、遗漏对象、虚报完整性均明确失败。
- [x] 预注册输入和预算，保留原始分布、失败样本与复算依据。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

基础、常规与压力档原始分布、对比图和最差失败样例。实录一次压力下取消与继续保存。

主责边界为压力评测。硬件、账号与模型预算串行占用，分析和报告可并行。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed a0958150f4ec2da0eb754574c29df00668f2eaeb Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 29ba52b1c856e0d7c23a0ef40b2992a4b14fb4d7 Review preregistered raw timing and resource samples against 840ab63.

2026-12-15 PM integrated 29ba52b1c856e0d7c23a0ef40b2992a4b14fb4d7 Independent PM raw replay and Gemmi 120/120. CI 49670908611. 20 annotations recovered, +7.05% JS heap, click targets missed on basic and stress, pressure cancellation and saving passed.
