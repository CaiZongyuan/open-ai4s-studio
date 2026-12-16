# 66: 把各独立发布物组合成可复现的 v1.0

**What to build:** 交付负责人可以按确切版本重跑整套产品，从而确认用户会收到同一套经过验证的能力。

**Blocked by:** 61 从正式候选独立安装并迁移 Core、62 分别验收 TS、Python 和 CLI 的安装与兼容性、63 让空白前端项目离线使用浏览器包、64 从发布包运行 A 版完整工作台与 iframe、65 交付可重放的 Skill 和真实兼容声明、59 验证完整场景在压力条件下仍可继续检查和保存、60 比较 GUI、普通文件脚本和语义交接

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** suite

**Integrated commit:** 8628a476e42e458b37d8b73b89af9e19cfb04d8b

**阶段** M5 · SUITE-01 · US-66  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** 联合验收

## 入口与交付边界

锁定五个发行单元的可组合版本与哈希，汇总性能和 Agent 报告。由研究人员从新环境重跑核心工作流、三个案例、两个真实宿主和跨机恢复。

相应的计划完成条件为“各单元版本可组合，汇总案例、研究人员走查及测试报告”。

## Acceptance criteria

- [ ] 每条路线绑定集成提交、发布物、测试与走查人，逐项签核计划 §15 M5 和附录 A.2。
- [x] Core 独立验收和整体验收分别给结论。
- [x] 版本冲突、许可缺口、身份错误、未验证的实际集成均逐项回退到责任票。候选改变后重跑受影响的消费方。
- [x] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

联合清单、各版本摘要、独立复核与缺口记录。演示从外部工程到 Studio 再到另一机器的同一固定引用。

主责边界为联合验收。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 67 交付 v1.0 全流程实录和六阶段证据目录。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-16 PM claimed d5415f64765bd00d5f0e09032c87b384c24a565e Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-16 PM in-review 8506af038c76647fb5ee5d06ad59f7d0835fa94c RC bundle and compatibility tests under verification. Researcher walkthrough pending.

2026-12-16 PM integrated 8628a476e42e458b37d8b73b89af9e19cfb04d8b Engineering RC integrated. Reviewer fixtures, CI 49683347887. PM final six routes and 67 evidence hashes passed, including Studio early expiration fix 26711fa. Ten researcher checks pending. No formal release. First-party UNLICENSED.
