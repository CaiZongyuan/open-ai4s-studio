# 17: 用预制场景比较版本并恢复旧内容

**What to build:** 项目负责人可以查看历史差异并恢复指定版本，从而同时保留恢复之前的研究记录。

**Blocked by:** 16 两位编辑者并发修改同一条标注

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** history

**Integrated commit:** cea52a57b955820a66d6051f8a9497927894fb03

**阶段** M1 · REV-01 · US-17  
**验收依据** 计划 v0.5 §5.4、§8.2–8.3、§14.1，Spec D04、D05 · T1、T3  
**负责范围** 场景与历史

## 入口与交付边界

以预制、引用完整的场景内容创建首版，改变选区和显示配置后保存第二版，调用历史对照再恢复第一版。

本票主责的公开操作为 `scene.create`、`scene.save`、`history.diff`、`history.restore`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 差异明确指向输入版本。
- [x] 恢复产生第三版并记录 restoredFrom，三版固定引用均可读。
- [x] 改变视图未提交时版本不动。
- [x] 错误项目、越权、缺引用和过期预期版本均不得写入。
- [x] 重复恢复请求复用原回执，旧标注及场景仍可定位。
- [x] 两名调用者重放成功、冲突与重启后的同一请求，比较外部可见状态。
- [ ] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

三次保存的引用链、差异与恢复回执。仅用无界面端展示预制内容，完整 MVS 互换由 M2 验收。

主责边界为场景与历史。协调用到的事务版本和回执约定。共同注册文件交由集成人一次更新。

直接下游为 19 让独立服务和库宿主暴露同一组操作、28 从 MVS 和 Studio 往返同一场景。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed c7f8e90c6a409cb2549826649f0e6ed49b7493e3 Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 96a2562978b1857a7e1185bf58bd42ff34cabfd9 Scene revisions, diff and restoration.

2026-12-15 PM integrated 96a2562978b1857a7e1185bf58bd42ff34cabfd9 Reviewer fixtures. Candidate CI 49595230252. Combined #18 and #17 registry test now uses test.status. PM replayed 27 tests and verified 24 registered definitions at cea52a5.
