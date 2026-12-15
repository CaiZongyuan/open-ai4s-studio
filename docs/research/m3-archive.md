# M3 · #41 已审阅的交接记录

仓库根执行 pnpm test:packages 和 node --test packages/core/test/decision.mjs。#44 可展示同一次交接中采纳与拒绝的两份候选、观察缺项、原始标注及重启后的 HTTP 回读。录制时按测试输出核对本次生成的记录 ID。

~~~js
const observed = await core.observations.bundle({ projectId, refs: [target, annotation], visual: true });
const input = { projectId, candidateId, observationId: observed.observationId, name: 'Review', externalRunId: 'run-1' };
const { ref } = core.records.archive(input, { idempotencyKey: 'archive-1' });
const record = core.artifacts.get({ projectId, ref });
console.log(record.payload.review, record.payload.observation, record.payload.unavailable);
~~~

归档需要同一身份、同一项目和当前实例中已读取的观察。观察必须包含原始结构或候选基线。Core 保留最近 128 次观察的摘要和证据引用。首次归档应在实例关闭前进行。分页未读完时保留 MORE_PAGES 提示。显式归档后可跨重启读取，同一请求重试复用归档回执。

研究记录保留固定输入、观察结果摘要、缺项原因、交接与快照 ID、候选摘要、审阅人、决定、提交和决定的操作回执。外部运行号仅接受字母、数字、句点、冒号、下划线与连字符。原始图片、评论正文和外部会话内容留在原处。可用 review.deliveryId 定位获授权的交接记录，按 record.sources 中的原修订核验输入。

回放使用 artifact.get 并逐项复核读取范围。缺失与撤权分别标注 NOT_FOUND 和 PERMISSION_DENIED。引用不可用时显示仍可核验的范围，隐藏受限的关联记录。Windows x64 上，正式标注更新后回放仍读取旧版。两份归档分别通过进程内调用和 HTTP 创建，重启后返回原决定，投递收件计数保持 1，回放前后事件列表相同。
