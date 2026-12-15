# M3 · #38 宿主收件与会话确认

从仓库根运行 pnpm test:packages 和 node --test packages/core/test/delivery.mjs。#44 可录制离线适配器的事件序列、收件计数和受限条件。真实宿主与模型交接由 #43 单独复验。

## 连接原目标

宿主通过 currentIdentity 提供已认证的 actorId、hostId、sessionId 和即时权限查询。调用 core.deliveries.connect(adapter) 时，项目、宿主与会话必须匹配。函数返回断开回调。连接时对账已有请求，连接期间新消息在提交后通知。恢复连接时再次调用 connect。

适配器提供 projectId、targetHostId、targetSessionId、state()、lookupIdentity(actorId)、hasReceived(deliveryId) 与 receive({comment, delivery})。state 返回 online、offline 或 deleted。lookupIdentity 从受信任宿主读取发送者和接收者当前权限。收件端以 deliveryId 为唯一键持久保存通知。hasReceived 用于重连后核对收件记录，receive 同步接纳原始快照，后续异步处理由宿主负责。

| 状态 | 复验依据 |
| --- | --- |
| pending | 原目标暂时离线，保留相同请求和快照。可由发送者取消 |
| delivered | 目标宿主的持久收件记录已经领取。丢失通知时按原 ID 对账 |
| acknowledged | 目标会话通过 delivery.acknowledge 确认。随后可独立调用 comment.reply |
| cancelled | delivery.cancel 抢先提交。后续重连不会触发接收 |
| expired | 领取或确认时核对有效期，过期后停止自动发送 |
| failed | 原会话删除或发送者、接收者失去授权。保留失败原因 |

~~~js
const input = { projectId, deliveryId };
const { delivery } = core.deliveries.get(input);
const ack = core.operations.invoke('delivery.acknowledge', input, { idempotencyKey: deliveryId });
const reply = core.operations.invoke('comment.reply', { ...input, message }, { idempotencyKey: replyId });
~~~

发件人和指定收件人可以读取进度。取消仅限具备相应权限的原发件人。确认与回复需要匹配已领取的接收者、宿主和会话。comment.send 的原始回执独立保留，当前进度通过 delivery.get 查询。

## 迁移

工作区 v5 为新请求保存原工作区规范位置摘要。其他位置的副本只保留历史，不自动重投。v4 的旧请求缺少位置记录，须由原宿主在已授权的原会话调用 core.deliveries.connect(adapter, { legacyDeliveryIds: [deliveryId] }) 显式指定，经当前授权复核后才会重放。新请求的位置摘要不匹配时，旧版重放选项也无法触发补投。

Windows x64 上，离线测试在宿主收件后模拟确认丢失，重开两次、重复调用确认和回复，收件计数保持 1。事件顺序为 comment.send、delivery.delivered、delivery.acknowledge、comment.reply。
