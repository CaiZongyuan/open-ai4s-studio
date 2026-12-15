# 61: 从正式候选独立安装并迁移 Core

**What to build:** 集成开发者可以仅用 Core 发布物恢复历史项目，从而验证服务和库的独立交付承诺。

**Blocked by:** 56 在另一台离线机器恢复项目及历史

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** release-core

**Integrated commit:** 3e1f4df2fcbd7ad99ebc50b4ab084f4551993ee4

**阶段** M5 · REL-01 · US-61  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** Core 正式发布

## 入口与交付边界

组装契约、Library、Service、操作与 schema 说明、迁移工具和样本清单。干净环境通过公开协议验证协作、双向接管、恢复与权限。

相应的计划完成条件为“两种发布物独立安装，按 §15 和附录 A 核对一致性”。

## Acceptance criteria

- [x] 候选版本、依赖、许可证、SBOM、摘要及兼容范围齐全。
- [x] 用独立调用端回放旧版样本、幂等和两种包，关闭再打开读取原内容。
- [x] 移除 Web、外部宿主、Python SDK 和 CLI 后仍能完成本票。
- [x] 未知版本、篡改包、越权写入按契约失败。
- [x] 任一关键失败不得声明通过。
- [x] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

可安装候选清单、环境、升级回读、失败恢复和协议对照。展示纯库与独立服务分发。

主责边界为Core 正式发布。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 2316ead97acfa758799dfb4b5f3194999259b2b8 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 49321579d977362ee7116a336e7ded684dc0da18 Review independent RC pack, SBOM, versions and migration.

2026-12-15 PM integrated 1bf2cbc16d65149ed943d1a063e9c4bf3c469ea2 Reviewer baseline, repaired embedded component edge 1bf2cbc. CI 49672602848. PM RC replay 3e1f4df passed migrations, isolation and both scopes. Public distribution license pending; local release only.
