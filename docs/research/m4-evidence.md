# M4 · #51 固定结果行的证据

用 Node 24 在仓库根执行 pnpm test:packages、pnpm --filter @open-ai4s/contracts test 和 node --test packages/core/test/results.mjs。#54 可录制原件摘要、同名字段的不同单位、未知字段和映射缺口。Python 与 Studio 调用相同的 evidence.attach 和 evidence.list 1.0.0。

~~~js
const input = {
  projectId, result: saved.output.ref, rowId: 'entry', fieldKey: 'resolution',
  sourceKind: 'database', source: 'wwPDB 1HHO', sourceVersion: '2.3',
  interpretation: 'Resolution from the original entry', limitations: ['Entry-wide value'],
};
const { ref } = core.evidence.attach(input, { idempotencyKey: 'cite-1' });
const { entries } = core.evidence.list({ projectId, result: input.result, rowId: input.rowId });
const document = core.artifacts.get({ projectId, ref });
~~~

result 必须包含 id 和 revision。行按 rowId 精确选择。省略 rowId 的列表请求返回该固定结果的所有可见证据。每条记录包含证据修订、解释者、创建时间、来源、局限、原文件描述和对应状态。来源版本 sourceVersion 和检索日期 retrievedAt 至少提供一项。原结果类别 resultSourceKind 和证据类型 sourceKind 独立保留。字段值、单位与适用范围从该行所在的固定结果读取，未知字段按原始值与 unknown 返回。可选 anchor 必须与该行唯一对应的对象 ID 一致。

Windows x64 重启后，Library 和 HTTP 读回相同证据与原始文件。两次导入使用相同显示名 Resolution，一份为归档原始 Å 单位，另一份为人工测试的 scaled 单位。新增外部版本获得独立结果引用，旧证据仍指向首次导入的原件。未声明的字符串 002.10 原样保留。缺口和歧义行仍可挂接文献等证据，显式三维定位只开放唯一对应。收窄结构、映射或结果读取权后，各读取入口重新校验权限。
