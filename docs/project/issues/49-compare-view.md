# 49: 在两个视图中核对已有对照并恢复布局

**What to build:** 研究人员可以在并排和已声明叠合之间切换，从而保存可复查的比较视角。

**Blocked by:** 47 让序列轨道与结构双向定位

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** compare-view

**Integrated commit:** 082dc3258da1d4a9e05e6e218ff08a976b9fd05e

**阶段** M4 · COMP-01 · US-49  
**验收依据** 计划 v0.5 §7.2、§10.2、§11，Spec D06、D09 · T2、T4  
**负责范围** A 版结构对比

## 入口与交付边界

从两个不同的固定资源和 46 的结果打开并排视图，核对方向和对应，联动序列，保存布局后关页重开。

相应的计划完成条件为“视图与 Core 比较结果一致”。

## Acceptance criteria

- [x] 切换视角只写场景，输入及原始文件摘要保持一致。
- [x] 重开后两侧引用、显示变换和缺项标志与保存时对应。
- [x] 撤去映射或改变其中一端后退回并列展示并说明原版本，禁止伪定量。
- [x] 明确区分 M2 同一结构的双视角与此处跨资源比较。
- [x] 桌面键盘与鼠标双向往返，再核对失败或缺口状态和切换后的回收。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

并列和叠合双截图、场景引用与 46 结果对照。录制缺映射降级及冷启动。

主责边界为A 版结构对比。各面板独立提供消费样例。共享联动和事件去重由 PM 指定整合人。

直接下游为 53 在 A 版工作台完成三类科研场景。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed b7ccefa2ec456c1698d1316aa10c72905f1d0ff0 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review a1b3dab8a986857b0260b0bf8dd949c7e6e6db06 Paired resource comparison and layout restoration.

2026-12-15 PM integrated a1b3dab8a986857b0260b0bf8dd949c7e6e6db06 PM Chromium comparison replay and restored layouts at 082dc32. CI 49647493330. Two formats and supplied identity matrix, no correspondence falls back to side-by-side.
