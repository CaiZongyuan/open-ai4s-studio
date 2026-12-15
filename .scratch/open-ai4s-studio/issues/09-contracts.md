# 09: 从独立安装包读取首批 24 项操作

**What to build:** 集成开发者可以通过公共契约包取得操作目录和 schema，从而在接入前验证输入和版本。

**Blocked by:** 04 让同一对象在重载后仍能被准确指出

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** contracts

**Integrated commit:** 51b08545100fbbd954a603b2f0d1737475277f84

**阶段** M1 · CONTRACT-01 · US-09  
**验收依据** 计划 v0.5 §5.1、§8.1–8.2、§12，Spec D01、D03、D05 · T1  
**负责范围** 公共契约

## 入口与交付边界

用 04 的引用样例导入独立契约包。为第一方类型描述 schema 版本、引用、操作 ID 和迁移规则，以操作定义生成 M1 目录、类型和 JSON Schema。

相应的计划完成条件为“生成 §8.2 M1 目录与 JSON Schema，旧版样例可读，拒绝重复或悬空注册”。

## Acceptance criteria

- [x] 逐项核对 24 个 ID、版本、输入输出、权限、读写效果、任务模式和错误。
- [x] 空白工程能导入并校验冻结样例，目录与发布物有可比对的摘要。
- [x] 重复 kind、重复 ID 与版本、引用未注册操作均应阻止构建。
- [x] 未知输入报告具体不支持项，旧修订样例通过回读。
- [x] 空白消费工程导入实际发布物，比较生成目录和操作成功、失败样例。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

发布物清单、旧版回读结果和一个故意损坏的内置清单。展示同一字段在目录与类型中的含义。

主责边界为公共契约。负责公开契约清单及生成入口，业务处理器和客户端声明由下游消费。

直接下游为 12 按当前身份发现并调用项目操作。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 445af8fa22b44390b64190451b9812290a8fe7ed Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 567e011e3ee1116c7df77b7f98c3af42c286bf09 Packed catalog consumer and schema review.

2026-12-15 PM integrated 567e011e3ee1116c7df77b7f98c3af42c286bf09 Reviewer fixtures, CI 49559937871, PM replay pnpm --filter @open-ai4s/contracts test on 51b0854. 24 samples and invalid registrations. Preview versions pending service integration.
