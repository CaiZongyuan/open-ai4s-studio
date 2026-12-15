# 04: 让同一对象在重载后仍能被准确指出

**What to build:** 研究人员可以按固定来源和实例重新找到原对象，从而避免同名链、重复编号或多个复制体被混淆。

**Blocked by:** 02 交付可离线复核的样例包、03 让空白 Node 工程和独立服务分别启动

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** identity

**Integrated commit:** d1212d78d7cb739f77d1233199eac199dd338842

**阶段** M0 · DOM-01 · US-04  
**验收依据** 计划 v0.5 §5.1–5.3、§14.1，Spec D03 · T1、T3  
**负责范围** 领域身份

## 入口与交付边界

通过无界面最小验证端加载 02 的原始样本，声明受支持的 mmCIF 和 PDB 子集、解析版本、来源标识、实例和坐标系。

相应的计划完成条件为“样本经独立对照，列出支持范围及错误样例”。

## Acceptance criteria

- [x] 两次独立加载后对象集合与独立对照一致。
- [x] 保留 label 与 auth 两套标识、插入码、构象、模型号、非聚合物来源和实例，给出可移植语义锚点。
- [x] 用同名异实例、无序号对象和不支持装配逐一复查。
- [x] 歧义或缺项返回原因，不替换成另一实例。
- [x] 旧引用保持原解析语义。
- [x] 独立验证端对照原文件身份，复查两个同名对象的归属。
- [ ] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M0 Ship 票 08。

## 复验与交接

带版本的支持矩阵、正负样本和字段对照。展示同一显示名对应两个独立对象。

主责边界为领域身份。负责冻结身份样例、支持子集和错误期望，通知所有引用消费方。

直接下游为 05 验证网页选中与领域定位的双向一致性、09 从独立安装包读取首批 24 项操作、10 将一次导入完整保存并在中断后恢复、13 导入并核对一个真实结构的身份与来源。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 4efbed9f5208f26b4417fde19cfd9a4924068d54 dev/04-identity, isolated worktree, evidence M0/04.

2026-12-15 PM in-review 3f200014edbf559c512eabe2a1a451ba75c445b8 Reviewer fixtures verified all 8608 records, missing fields and ambiguous operator.

2026-12-15 PM integrated 3f200014edbf559c512eabe2a1a451ba75c445b8 Reviewer fixtures passed Standards and Spec. CI 49557544076 and PM replay on d1212d7: 4 tests, 6 Gemmi comparisons. Scope and #8 replay in packages/identity/README.md.
