# M3 · #37 固定评论交接

从仓库根执行 pnpm test:packages、pnpm --filter @open-ai4s/contracts test 和 node --test packages/core/test/comments.mjs。#44 可录制本地留言、显式发送、改选、关闭和回读。测试使用离线目标 offline-host / original-session，实际唤醒和确认由 #38 接入。

~~~js
const comment = { target: anchor.instance.structure, anchor, scene, message: '请检查选中的位置。' };
const input = { projectId, comment, intent: 'ask', targetHostId, targetSessionId };
const { output, receipt } = core.operations.invoke('comment.send', input, { idempotencyKey: 'ask-1' });
const { deliveryId } = output.delivery;
const { deliveries } = core.comments.list({ projectId, deliveryId });
const snapshot = deliveries[0].selectionSnapshot;
console.log(receipt.receiptId, snapshot.snapshotId, core.selections.resolve({ projectId, anchor: snapshot.anchor }));
~~~

comment.create 接收 projectId 与平铺的评论字段，仅在项目内留言。发送旧评论时将示例的 comment 换为 commentId，沿用已保存的锚点。正文作为文本保存，作者来自调用者身份。分子目标必须是锚点的固定结构修订，场景须引用相同结构。发送前核对原项目、目标、场景和宿主会话授权。

工作区 v4 在独立讨论表中保留评论，在投递表中保存原始请求与不可变选区快照。待投递记录、评论关联、事件和回执位于同一次事务中。宿主在提交后处理 pending 状态，按 deliveryId 去重。ask 只允许受限问答。edit 必须显式提供 editScope.kinds 和 editScope.refs，并具备对应的 comment:edit 授权。当前可指定标注、场景或证据提议，引用范围限定在已核验的结构和场景修订。

Windows x64 上，发送时选中的原始记录为 2240，随后改选 2285。重开工作区后两种查询均返回 2240。留言、发送新评论、发送旧评论各产生一个事件，重试沿用原快照及回执。保存选区的数量保持为零。
