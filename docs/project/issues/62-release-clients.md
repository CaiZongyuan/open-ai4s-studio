# 62: 分别验收 TS、Python 和 CLI 的安装与兼容性

**What to build:** 客户端使用者可以按自己的语言接入声明兼容的服务，从而确认不同入口不会解释成不同对象。

**Blocked by:** 21 从第三方工程用 TS SDK 读取固定版本、22 让人在终端和 Agent 在脚本中安全接手工作区、52 从干净的 Python 环境完成同一结果往返

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** release-clients

**Integrated commit:** ccc30557c2a2d3afccdb4d86a84144eaacab8c2e

**阶段** M5 · REL-02 · US-62  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** 客户端发布

## 入口与交付边界

从三份干净环境安装已打包客户端，给定同一授权与兼容 Core 候选，完成发现、固定引用、错误、事件与回执检查。

相应的计划完成条件为“每个客户端各自安装并验证兼容范围”。

## Acceptance criteria

- [x] 每个单元有版本、依赖、许可证、SBOM、摘要和兼容范围。
- [x] 声明文件无需工作区源码，Python 不要求额外科学运行栈，CLI 可被脚本解析。
- [x] 加入一个不兼容组合，应在写入前拒绝并说明范围。
- [x] 缺少可选能力有明确提示，任一单元失败单独列明。
- [x] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

三份安装与兼容矩阵、对照回执与版本证据。展示一项兼容和一项不兼容组合。

主责边界为客户端发布。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed bf7f9c2fea70b958e3292e426f3c2f491bce498d Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 15d8605e5b0db5e8a6367fad38d65dfe0b5e5018 Verify client RC metadata and independent wheel, SDK, CLI.

2026-12-15 PM integrated 15d8605e5b0db5e8a6367fad38d65dfe0b5e5018 PM isolated three-client replay and integrated build at ccc3055. Same revision and events. Incompatible protocol zero writes. CI 49675186463. UNLICENSED local candidate.
