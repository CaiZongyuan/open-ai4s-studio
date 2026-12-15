# 65: 交付可重放的 Skill 和真实兼容声明

**What to build:** 宿主维护者可以从发布物发现可用操作并按例接入，从而知道每个宿主已实际通过哪些能力。

**Blocked by:** 58 让两个独立真实 Harness 各跑同一任务

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** release-agent

**Integrated commit:** ab7bf5a83ad82f392826947f45a7f0262cc3ad42

**阶段** M5 · REL-05 · US-65  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** Agent 集成发布

## 入口与交付边界

核对 Skill、使用说明、契约版本、已验证能力、权限要求和两个真实宿主的证据，附发行摘要、许可与依赖清单。

相应的计划完成条件为“真实接入证据、能力与限制可复核”。

## Acceptance criteria

- [x] 对每个宿主从安装入口执行固定引用、受限提案和恢复。
- [x] 明确区分原生能力、CLI 保底和未覆盖项，失败路径提供恢复动作。
- [x] 只读账号不可发出候选，未获授权的画面不可读。
- [x] 缺证据的宿主功能不得进入兼容承诺。
- [x] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

实际版本的兼容清单、操作回执和独立复核结果。录制从 Skill 到相同固定对象。

主责边界为Agent 集成发布。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 60653fc3602f954f44d66d895d50c9d921970ca8 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review e69b6f4198562c084f7b6a29d4835f0a690b32f9 Packaged skill transport and archived real-host evidence.

2026-12-15 PM integrated e69b6f4198562c084f7b6a29d4835f0a690b32f9 PM independently installed and replayed candidate and repacked ab7bf5a. CI 49676942283. Local replay, real host scope limited to #43 and #58, automated review.
