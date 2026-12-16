# 01: 量出现有交接的重复劳动

**What to build:** 研究负责人可以复核研究人员当前如何把一个对象交给另一个工具，从而在 Alpha 走查时用同一任务衡量改进。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** baseline

**Integrated commit:** 212edf469384da3e5ead42db4b713d4895614556

**阶段** M0 · USER-01 · US-01  
**验收依据** 计划 v0.5 §1.2、§14.4，Spec D11 · T4  
**负责范围** 用户研究

## 入口与交付边界

以场景 A 已有成果为输入，征集可用于观察的真实任务，建议至少三项。固定起终点、接收方及预期对象，记录同意范围。

相应的计划完成条件为“按 §14.4 记录当前操作、耗时和样本覆盖情况”。

## Acceptance criteria

- [x] 每项记录工具切换、重选、抄号、格式转换、交接总时长和人工活跃时长。
- [x] 提供能由另一研究员按原步骤执行的匿名脚本。
- [x] 找不到真实参与者时列出缺测任务、影响和补测责任人，脚本演练单列。
- [x] 出现失败和中断也保留耗时，不算成功。
- [x] 按同一匿名任务卡重复观察，分母包括中断与人工补录。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

交接前后对照表、原始分母和匿名任务卡。现场复述一个最费时的动作及其判断依据。

主责边界为用户研究。用户研究记录和验证答案由研究负责人保管，向开发者只给必要的使用情形。

直接下游为 08 实录可核验的范围和第一条失败路径、33 改选并关闭浏览器后仍能通过 CLI 读回选区 A。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed from main 852c0a6b9c42372f5b5d2b6186e3da7535025ed0. dev/01-baseline in .worktrees/01-baseline. Evidence M0/01/ under the external evidence root.

2026-12-15 PM in-review 4b62bee2e47ac3a4268fb694d6ae3dd902090296 PM replay of node docs/research/rehearsal.mjs. Missing participant path per #1.

2026-12-15 PM integrated 4b62bee2e47ac3a4268fb694d6ae3dd902090296 Standards and Spec reviewed by PM. node docs/research/rehearsal.mjs replayed on 212edf4. Synthetic only: 2/4 correct, 1/4 without manual reconstruction, interruption 9s. Research lead to collect A1-A3 before #33. Actual observations 0. #8 may show the missing-data path.
