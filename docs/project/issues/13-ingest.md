# 13: 导入并核对一个真实结构的身份与来源

**What to build:** 数据提供者可以在原始文件和规范化索引间追溯，从而让后续跨工具访问保留同一来源。

**Blocked by:** 04 让同一对象在重载后仍能被准确指出、10 将一次导入完整保存并在中断后恢复

**Status:** ready-for-agent

**Progress:** integrated

**Owner:** ingest

**Integrated commit:** 3a47a3fcbbd27313d541a5b76ecac7b240e9bd5e

**阶段** M1 · DOM-02 · US-13  
**验收依据** 计划 v0.5 §5.1–5.4、§7、§14.1，Spec D03、D04 · T1、T3  
**负责范围** 资源导入

## 入口与交付边界

用本地导入调用端读取支持矩阵中的合法原始输入。提交结构后读回资产、结构摘要、模型、实例和解析版本。

本票主责的公开操作为 `artifact.list`、`artifact.get`、`asset.read`、`structure.import`、`structure.inspect`。按身份核对发现、描述和实际调用，确保同一版本、输入和错误可以跨入口复查。

## Acceptance criteria

- [x] 原始字节可解引用，统计与 04 的独立样例一致。
- [x] 再次打开仍返回相同来源字段与实例，显示编号和对象 ID 可区分。
- [x] 空输入、损坏文件、不支持的格式或装配分别报告原因与缺项。
- [x] 失败导入不留可见的半成品，其他项目仍可读。
- [x] 用固定样例和独立预期比较输入修订、对象集合、结果与单位。
- [x] 在代表性入口留下预期、实测、失败或限制及复核记录。将可复现材料交给 M1 Ship 票 24。

## 复验与交接

正负例输入清单、独立对照和回执。拍下从文件到固定结构引用再读回原始摘要。

主责边界为资源导入。消费已冻结的领域身份。集成前从本地公开消费示例验证，统一注册由 API 主责完成。

直接下游为 14 按固定引用保存选区并在重启后恢复。交接时附集成提交、实际可用入口与已知限制。

## PM 复核

领取时由 PM 分配独立分支、工作树和资源编号。复核人从集成候选复跑可见行为，对照上列每个条件登记证据。未合入集成基线的上游结果只供准备。

## Comments

2026-12-15 PM claimed 177ab30004959e47ddf8c20a8e4701ce7b126edf Isolated branch and worktree per dispatch.json. Evidence outside repository.

2026-12-15 PM in-review 5d2758784c872036af65d5e00b3219ee628c724f Independent ingest review.

2026-12-15 PM integrated b239accec5ce468dd4f71dc99a514410aaa901c8 Reviewer bootstrap reproduced incorrect caller metadata on 5d27587, confirmed rejection on b239acc. CI 49576326408. PM replayed 16 tests on 3a47a3f. Staging is in memory. Job lifecycle follows in #18.
