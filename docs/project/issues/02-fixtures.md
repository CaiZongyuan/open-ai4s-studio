# 02: 交付可离线复核的样例包

**What to build:** 验收人员可以从清单重取同一份合法公开数据，从而让两个实现共享可独立核对的基线。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** fixtures

**Integrated commit:** 99f54a8a6cafede2091d22c384d5f11fc960172c

**阶段** M0 · DATA-01 · US-02  
**验收依据** 计划 v0.5 §5.3、§13.1，Spec D03 · T3  
**负责范围** 数据与许可

## 入口与交付边界

选定可分发的场景 A 输入、已有结果与边界样例，1HHO 可作 UI 参照。记录来源、版本、下载日、原作者、许可、分发范围、格式、规模、原始摘要和已知缺项。

相应的计划完成条件为“可重取、哈希、来源、对象边界明确”。

## Acceptance criteria

- [x] 换一台干净机器用清单校验原始字节，断网可读取样例。
- [x] 用独立来源建立对象集合与单位对照，保留隔离的评估答案。
- [x] 替换一份输入必须报摘要不符。
- [x] 权利不明的第三方材料单列获取说明并从分发物排除，缺测显式列出。
- [x] 在隔离环境从清单独立复核来源、原始字节和允许分发的范围。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

清单、摘要复核记录、独立预期与覆盖表。展示同一输入的通过和篡改拒绝结果。

主责边界为数据与许可。拥有只读样例清单与许可说明，消费方使用自身副本。

直接下游为 04 让同一对象在重载后仍能被准确指出。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed from main 852c0a6b9c42372f5b5d2b6186e3da7535025ed0. dev/02-fixtures in .worktrees/02-fixtures. Evidence M0/02/ under the external evidence root.

2026-12-15 PM in-review 3f9b5c81ef3b6248394c67d6b38d415cafd453c9 Independent offline and replacement checks in progress.

2026-12-15 PM integrated 3f9b5c81ef3b6248394c67d6b38d415cafd453c9 Reviewer baseline, Standards and Spec passed. GitHub Actions 49554754919 isolated Ubuntu offline verification and deliberate mismatch. PM replayed node examples/fixtures/verify.mjs and Gemmi 0.7.5 offline on 99f54a8. See examples/fixtures/README.md for #8 and coverage limits.
