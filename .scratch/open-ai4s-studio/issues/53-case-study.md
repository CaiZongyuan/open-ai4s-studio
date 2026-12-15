# 53: 在 A 版工作台完成三类科研场景

**What to build:** 研究人员可以复查结构与配体、跨结构比较和外部候选证据，从而用相同产物与引用组织三种工作。

**Blocked by:** 31 用搜索、固定引用和历史找回旧内容、49 在两个视图中核对已有对照并恢复布局、48 在只读二维图和三维视图间核对同一对象、51 将有来源的证据关联到精确结果行

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** case-study

**Integrated commit:** f9111e24dd9fdf5c520948e29be1a5e7b56a9a6a

**阶段** M4 · CASE-01 · US-53  
**验收依据** 计划 v0.5 §10.2、§14、§15 M4，Spec D06、D09、D11 · T2、T4  
**负责范围** 专业组合验收

## 入口与交付边界

组合现有面板。场景一核对三维与二维选区，场景二联动对照与序列，场景三过滤证据表定位结果行。分别看来源、保存标注、保存场景并冷启动。

相应的计划完成条件为“复现、来源、标注、场景恢复”。

## Acceptance criteria

- [x] 每条路线记录固定输入、映射、产物和恢复结果。
- [x] 过滤或改变排序后行锚点仍指向原行。
- [x] 按 §14.2 补测序列与表格联动延迟。
- [x] 在每个场景插入一处缺失或歧义，保留并列查看、来源与局限。
- [x] 禁止自动补全或跨尺度排序，无法联动项有清楚提示。
- [x] 三份案例各重做成功、缺项、关闭再开，记录统一的可核对字段。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M4 Ship 票 54。

## 复验与交接

三条路线各交付前后截图、引用清单、字段与联动核对、缺项记录。场景 A/B/C 均沿用选定的 A 版界面。

主责边界为专业组合验收。负责各面板组装和证据表交互，联动协议变更需回归每一来源面板。

直接下游为 54 实录三类案例、Python 往返与证据解释、59 验证完整场景在压力条件下仍可继续检查和保存、60 比较 GUI、普通文件脚本和语义交接、64 从发布包运行 A 版完整工作台与 iframe。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 4d446406cea1b4c5b2c3a938b93beb95ccee3b7b Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 59c9471b1c1bc4e0dbd2233fd9250cfe43586539 Independent real browser review of three display journeys and save/reopen.

2026-12-15 PM integrated 59c9471b1c1bc4e0dbd2233fd9250cfe43586539 PM candidate and integrated three-case replay, independent cold contexts. B/C 20 UI samples each p95 27.6 and 20.8ms at f9111e2; A one sample. CI 49653742642. M4/53/pm-integrated.
