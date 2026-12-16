# 64: 从发布包运行 A 版完整工作台与 iframe

**What to build:** 研究人员可以断网重开真实项目并在宿主中继续编辑，从而用同一产品完成工作与交换。

**Blocked by:** 53 在 A 版工作台完成三类科研场景、57 在受限宿主里打开并保存完整编辑器、56 在另一台离线机器恢复项目及历史

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** release-studio

**Integrated commit:** ebac042a94088508aba05e6094c00312e5cd5352

**阶段** M5 · REL-04 · US-64  
**验收依据** 计划 v0.5 §15 M5、附录 A.2，Spec D11 · T1–T4  
**负责范围** Studio 发布

## 入口与交付边界

使用静态工作台、随附资源、三类案例和完整 iframe 示例安装，核对发布版本、依赖、许可证、兼容声明及 SBOM。

相应的计划完成条件为“真实案例与 iframe 在隔离环境通过”。

## Acceptance criteria

- [x] 重做 A 版关键交互、联动、评论回看、两种包恢复、独立宿主编辑和提交回执，保存桌面及窄屏截图。
- [x] 清空缓存和外网后打开案例，检查无 CDN 依赖。
- [x] 撤权、错误来源、迟到事件及缺失映射均有恢复路径，原型控件和模拟会话不可冒充实际功能。
- [x] 从已封装候选复验兼容矩阵和失败路径，针对实测范围给出独立结论。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M5 Ship 票 67。

## 复验与交接

工作台与嵌入两组重放、桌面截图和迁入副本审阅核验。展示旧项目在正式界面重开。

主责边界为Studio 发布。锁定待测产物哈希。单元负责人交包，联合验收人复查组合与集成分支。

直接下游为 66 把各独立发布物组合成可复现的 v1.0。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 77394a23cf6d7617dc876faef06f54d01a24e1e1 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 038d50a3031a2850c5d4bcf60176dddb199ecf3e Review standalone Studio asset, iframe and offline replay.

2026-12-16 PM integrated 038d50a3031a2850c5d4bcf60176dddb199ecf3e Reviewer fixtures and CI 49679100032. Studio candidate built at ebac042. Isolated reload, three cases, two scopes, iframe and 0 external HTTP requests.
